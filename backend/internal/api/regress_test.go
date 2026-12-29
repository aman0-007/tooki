package api_test

import (
	"context"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"gatewayx/internal/database/db"
	"gatewayx/internal/keycache"
	"gatewayx/internal/logger"
	"gatewayx/internal/proxy"
	"gatewayx/internal/ratelimit"
	"gatewayx/internal/redisx"
	"gatewayx/internal/routecache"
	"gatewayx/internal/shield"
)

func TestGatewayHeadersAreNotDuplicated(t *testing.T) {
	e := setup(t, true)
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		for _, k := range []string{"X-Request-ID", "X-RateLimit-Limit", "X-RateLimit-Remaining", "X-Cache"} {
			w.Header().Set(k, "upstream")
		}
	}))
	defer up.Close()
	c := e.newClient(t)
	slug := "h" + rnd()
	c.signup(slug)
	for i, ttl := range []int{0, 60} {
		prefix := "/r" + strconv.Itoa(i)
		id := c.mkRouteWith(prefix, up.URL, map[string]any{"cache_ttl_sec": ttl})
		srv := e.newFull(t, fullOpts{})
		_, h, _ := get(t, "GET", srv.URL+"/"+slug+prefix+"/x", c.mkKey(id, nil), nil)
		for _, k := range []string{"X-Request-Id", "X-Ratelimit-Limit", "X-Ratelimit-Remaining", "X-Cache"} {
			if v := h.Values(k); len(v) > 1 || strings.Contains(strings.Join(v, ""), "upstream") {
				t.Errorf("ttl %d: %s = %q", ttl, k, v)
			}
		}
	}
}

func TestEncodedPathReachesUpstreamUnchanged(t *testing.T) {
	e := setup(t, true)
	got := make(chan string, 1)
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { got <- r.RequestURI }))
	defer up.Close()
	c := e.newClient(t)
	slug := "p" + rnd()
	c.signup(slug)
	id := c.mkRouteWith("/files", up.URL+"/base", nil)
	key := c.mkKey(id, nil)
	for in, want := range map[string]string{
		"/files/a%2Fb/c%20d":  "/base/a%2Fb/c%20d",
		"/files/plain?q=1%2F": "/base/plain?q=1%2F",
		"/files":              "/base/",
	} {
		if st, _, b := get(t, "GET", e.data.URL+"/"+slug+in, key, nil); st != 200 {
			t.Fatalf("%s: %d %s", in, st, b)
		}
		if g := <-got; g != want {
			t.Errorf("%s reached the upstream as %s, want %s", in, g, want)
		}
	}
	for _, bad := range []string{"/files%2Fsecret", "/files/%2e%2e/x", "/files/a%2F..%2Fb"} {
		if st, _, _ := get(t, "GET", e.data.URL+"/"+slug+bad, key, nil); st != 400 {
			t.Errorf("%s: %d, want 400", bad, st)
		}
	}
}

func TestClientDisconnectIsLoggedAs499(t *testing.T) {
	e := setup(t, true)
	started := make(chan struct{}, 1)
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		started <- struct{}{}
		<-r.Context().Done()
	}))
	defer up.Close()
	c := e.newClient(t)
	slug := "g" + rnd()
	c.signup(slug)
	id := c.mkRouteWith("/slow", up.URL, nil)
	key := c.mkKey(id, nil)
	ctx, cancel := context.WithCancel(context.Background())
	req, _ := http.NewRequestWithContext(ctx, "GET", e.data.URL+"/"+slug+"/slow", nil)
	req.Header.Set("X-API-Key", key)
	go func() { <-started; cancel() }()
	if _, err := http.DefaultClient.Do(req); err == nil {
		t.Fatal("request was not cancelled")
	}
	waitFor(t, "a 499 row", func() bool {
		_, m, _ := c.do("GET", "/api/logs/recent?route_id="+id, nil, "")
		l, _ := m["logs"].([]any)
		return len(l) == 1 && num(l[0].(map[string]any), "status") == 499
	})
	if s := e.guards.State(id); s != "closed" {
		t.Errorf("breaker %s", s)
	}
}

func TestRaisingTheLimitLiftsTheLocalBlock(t *testing.T) {
	e := setup(t, true)
	sh := shield.New(shield.Config{}, e.log)
	srv := e.newFull(t, fullOpts{sh: sh})
	c := e.newClient(t)
	slug := "q" + rnd()
	c.signup(slug)
	id := c.mkRoute("/lim", e.upstream.URL, 1)
	key := c.mkKey(id, nil)
	url := srv.URL + "/" + slug + "/lim"
	for i, want := range []int{200, 429, 429} {
		st, h, _ := get(t, "GET", url, key, nil)
		if st != want {
			t.Fatalf("request %d: %d want %d", i, st, want)
		}
		if h.Get("X-RateLimit-Limit") != "1" {
			t.Errorf("request %d: limit header %q", i, h.Get("X-RateLimit-Limit"))
		}
	}
	if st, _, raw := c.do("PATCH", "/api/routes/"+id, map[string]any{"rate_limit_rpm": 100}, "same"); st != 200 {
		t.Fatalf("patch: %d %s", st, raw)
	}
	if st, _, _ := get(t, "GET", url, key, nil); st != 200 {
		t.Errorf("after raising the limit: %d", st)
	}
}

func TestPreflightsDoNotBanTheClient(t *testing.T) {
	e := setup(t, true)
	sh := shield.New(shield.Config{AuthFailLimit: 2, AuthFailWindow: time.Minute, BanDuration: time.Minute}, e.log)
	srv := e.newFull(t, fullOpts{sh: sh})
	a := e.newTenant(t, "pf", 100)
	url := srv.URL + "/" + a.slug + "/funds/x"
	for i := 0; i < 5; i++ {
		if st, _, _ := get(t, "OPTIONS", url, "", map[string]string{"Origin": "http://x.test", "Access-Control-Request-Method": "GET"}); st != 401 {
			t.Fatalf("preflight: %d", st)
		}
	}
	if st, _, _ := get(t, "GET", url, a.key, nil); st != 200 {
		t.Fatalf("after preflights: %d", st)
	}
}

func TestBrokenTargetCanStillBePaused(t *testing.T) {
	e := setup(t, false) // private targets are refused
	c := e.newClient(t)
	slug := "b" + rnd()
	c.signup(slug)
	id := c.mkRouteWith("/x", "https://8.8.8.8", nil)
	// As if DNS had since moved to a private address.
	if _, err := e.pool.Exec(context.Background(), "UPDATE routes SET target_url='http://127.0.0.1:9' WHERE id=$1", id); err != nil {
		t.Fatal(err)
	}
	if st, m, raw := c.do("PATCH", "/api/routes/"+id, map[string]any{"is_active": false}, "same"); st != 200 || m["is_active"] != false {
		t.Fatalf("pause: %d %s", st, raw)
	}
	if st, _, _ := c.do("PATCH", "/api/routes/"+id, map[string]any{"target_url": "http://127.0.0.1:10"}, "same"); st != 400 {
		t.Fatalf("a new blocked target must still be refused: %d", st)
	}
}

// Keys issued before the rename keep working.
func TestLegacyKeyPrefixStillValid(t *testing.T) {
	e := setup(t, true)
	a := e.newTenant(t, "lg", 100)
	old := keycache.LegacyPrefix + strings.TrimPrefix(a.key, keycache.Prefix)
	if _, err := e.pool.Exec(context.Background(), "UPDATE api_keys SET key_hash=$1 WHERE key_hash=$2", keycache.Hash(old), keycache.Hash(a.key)); err != nil {
		t.Fatal(err)
	}
	if st := e.hit(t, a.slug, "/funds/x", old); st != 200 {
		t.Fatalf("legacy key: %d", st)
	}
}

func TestLogBatchSurvivesDeletedRoute(t *testing.T) {
	e := setup(t, true)
	a, b := e.newTenant(t, "la", 100), e.newTenant(t, "lb", 100)
	uidA, uidB := userIDOf(t, a), userIDOf(t, b)
	if st, _, _ := a.c.do("DELETE", "/api/routes/"+a.routeID, nil, "same"); st != 204 {
		t.Fatal("delete")
	}
	rec := logger.New(logger.PGStore{Q: db.New(e.pool)}, e.log, logger.Options{})
	mk := func(uid, route, id string) logger.Entry {
		return logger.Entry{UserID: uid, RouteID: route, RequestID: id, Method: "GET", Path: "/p", Status: 200, At: time.Now()}
	}
	rec.Record(mk(uidB, b.routeID, "one"))
	rec.Record(mk(uidA, a.routeID, "gone")) // its route no longer exists
	rec.Record(mk(uidB, b.routeID, "two"))
	rec.Start()
	rec.Close()
	if rec.Written() != 3 || rec.Dropped() != 0 {
		t.Fatalf("written %d, dropped %d", rec.Written(), rec.Dropped())
	}
}

func TestRetentionDeletesInBatches(t *testing.T) {
	e := setup(t, true)
	ctx := context.Background()
	id := "old-" + rnd()
	if _, err := e.pool.Exec(ctx, `INSERT INTO request_logs (request_id, method, path, status_code, latency_ms, created_at)
		SELECT $1, 'GET', '/', 200, 1, NOW() - INTERVAL '40 days' FROM generate_series(1, $2::int)`, id, logger.DeleteBatch+10); err != nil {
		t.Fatal(err)
	}
	rec := logger.New(logger.PGStore{Q: db.New(e.pool)}, e.log, logger.Options{})
	rec.Start()
	defer rec.Close()
	waitFor(t, "old rows to go", func() bool {
		var n int
		_ = e.pool.QueryRow(ctx, "SELECT count(*) FROM request_logs WHERE request_id=$1", id).Scan(&n)
		return n == 0
	})
}

func TestTrafficCountsOtherStatuses(t *testing.T) {
	e := setup(t, true)
	up := newUpstream(t)
	c := e.newClient(t)
	slug := "o" + rnd()
	c.signup(slug)
	id := c.mkRouteWith("/o", up.URL, nil)
	key := c.mkKey(id, nil)
	get(t, "GET", e.data.URL+"/"+slug+"/o/notfound", key, nil)
	get(t, "GET", e.data.URL+"/"+slug+"/o/ok", key, nil)
	e.flushStats()
	_, m, raw := c.do("GET", "/api/stats/traffic?route_id="+id, nil, "")
	var ok2, other float64
	for _, p := range m["points"].([]any) {
		ok2 += num(p.(map[string]any), "ok_2xx")
		other += num(p.(map[string]any), "other")
	}
	if ok2 != 1 || other != 1 || m["since"] == nil {
		t.Fatalf("%s", raw)
	}
}

func TestRecentLogsByRoute(t *testing.T) {
	e := setup(t, true)
	a, b := e.newTenant(t, "ra", 100), e.newTenant(t, "rb", 100)
	other := a.c.mkRoute("/second", e.upstream.URL, 100)
	e.hit(t, a.slug, "/funds/x", a.key)
	e.hit(t, a.slug, "/second/y", a.c.mkKey(other, nil))
	waitFor(t, "both rows", func() bool {
		_, m, _ := a.c.do("GET", "/api/logs/recent", nil, "")
		return len(m["logs"].([]any)) == 2
	})
	_, m, raw := a.c.do("GET", "/api/logs/recent?route_id="+other, nil, "")
	l := m["logs"].([]any)
	if len(l) != 1 || l[0].(map[string]any)["route_id"] != other {
		t.Fatalf("%s", raw)
	}
	if st, _, _ := b.c.do("GET", "/api/logs/recent?route_id="+other, nil, ""); st != 404 {
		t.Fatalf("another tenant's route: %d", st)
	}
}

func TestUnknownAPIPathIsJSON(t *testing.T) {
	e := setup(t, true)
	c := e.newClient(t)
	if st, m, raw := c.do("GET", "/api/nope", nil, ""); st != 404 || m["error"] == nil {
		t.Errorf("404: %d %s", st, raw)
	}
	if st, m, raw := c.do("PUT", "/api/auth/login", nil, "same"); st != 405 || m["error"] == nil {
		t.Errorf("405: %d %s", st, raw)
	}
}

func TestCacheAgeAndExpires(t *testing.T) {
	e := setup(t, true)
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/expired":
			w.Header().Set("Expires", "0")
		case "/past":
			w.Header().Set("Expires", time.Now().Add(-time.Hour).UTC().Format(http.TimeFormat))
		case "/aged":
			w.Header().Set("Age", "7")
		}
		_, _ = io.WriteString(w, "x")
	}))
	defer up.Close()
	c := e.newClient(t)
	slug := "a" + rnd()
	c.signup(slug)
	key := c.mkKey(c.mkRouteWith("/c", up.URL, map[string]any{"cache_ttl_sec": 60}), nil)
	srv := e.newFull(t, fullOpts{})
	second := func(p string) http.Header {
		get(t, "GET", srv.URL+"/"+slug+"/c"+p, key, nil)
		_, h, _ := get(t, "GET", srv.URL+"/"+slug+"/c"+p, key, nil)
		return h
	}
	for _, p := range []string{"/expired", "/past"} {
		if h := second(p); h.Get("X-Cache") != "MISS" {
			t.Errorf("%s was cached", p)
		}
	}
	if h := second("/aged"); h.Get("X-Cache") != "HIT" || h.Get("Age") < "7" {
		t.Errorf("aged: %v", h)
	}
}

// With a Redis that accepts connections but never answers, requests still work
// and stay quick: the outage costs a few short timeouts, not seconds each.
func TestHungRedisStaysFast(t *testing.T) {
	e := setup(t, true)
	a := e.newTenant(t, "hr", 1000)
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	go func() {
		for {
			c, err := ln.Accept()
			if err != nil {
				return
			}
			defer c.Close()
		}
	}()
	rd, err := redisx.Open("redis://"+ln.Addr().String(), time.Second)
	if err != nil {
		t.Fatal(err)
	}
	defer rd.Close()
	q := db.New(e.pool)
	e.routes = routecache.New(rd, q, 50*time.Millisecond)
	srv := e.newFull(t, fullOpts{cacheRedis: rd, keys: keycache.New(rd, q, 50*time.Millisecond), lim: ratelimit.New(rd, 50*time.Millisecond)})
	start := time.Now()
	const n = 20
	for i := 0; i < n; i++ {
		if st, _, b := get(t, "GET", srv.URL+"/"+a.slug+"/funds/x", a.key, nil); st != 200 {
			t.Fatalf("%d %s", st, b)
		}
	}
	if d := time.Since(start); d > 3*time.Second {
		t.Errorf("%d requests took %v", n, d)
	}
}

func TestForwardedProtoOnlyFromTrustedProxy(t *testing.T) {
	e := setup(t, true)
	a := e.newTenant(t, "fp", 100)
	e.hitWith(t, a, map[string]string{"X-Forwarded-Proto": "https"})
	if got := e.lastHeaders.Get("X-Forwarded-Proto"); got != "http" {
		t.Errorf("untrusted peer set the scheme to %q", got)
	}
	srv := httptest.NewServer(proxy.New(proxy.Options{
		Routes: e.routes, Keys: keycache.New(e.rdb, db.New(e.pool), 50*time.Millisecond), Limiter: ratelimit.New(e.rdb, 50*time.Millisecond),
		Box: e.box, AllowCIDRs: prefixes(e.allow), TrustedProxies: prefixes([]string{"127.0.0.1/32"}), MaxBodyBytes: 1024, Log: e.log,
	}))
	defer srv.Close()
	if st, _, b := get(t, "GET", srv.URL+"/"+a.slug+"/funds/x", a.key, map[string]string{"X-Forwarded-Proto": "https"}); st != 200 {
		t.Fatalf("%d %s", st, b)
	}
	if got := e.lastHeaders.Get("X-Forwarded-Proto"); got != "https" {
		t.Errorf("trusted proxy's scheme became %q", got)
	}
}

func (e *env) hitWith(t *testing.T, a tenant, h map[string]string) {
	t.Helper()
	if st, _, b := get(t, "GET", e.data.URL+"/"+a.slug+"/funds/x", a.key, h); st != 200 {
		t.Fatalf("%d %s", st, b)
	}
}
