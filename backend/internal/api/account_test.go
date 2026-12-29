package api_test

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"tooki/internal/api"
	"tooki/internal/database/db"
	"tooki/internal/keycache"
)

// signupServer is a control plane with its own empty tables.
func signupServer(t *testing.T, e *env, mode string) *client {
	t.Helper()
	ctx := context.Background()
	schema := "signup_" + rnd()
	if _, err := e.pool.Exec(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = e.pool.Exec(ctx, "DROP SCHEMA "+schema+" CASCADE") })
	cfg, err := pgxpool.ParseConfig(os.Getenv("TEST_DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	files, _ := filepath.Glob("../database/migrations/*.up.sql")
	sort.Strings(files)
	for _, f := range files {
		b, _ := os.ReadFile(f)
		if _, err := pool.Exec(ctx, string(b)); err != nil {
			t.Fatalf("%s: %v", f, err)
		}
	}
	srv := httptest.NewServer(api.New(api.Deps{
		Pool: pool, Redis: e.rdb, Box: e.box, Routes: e.routes, Signups: mode, DepTimeout: time.Second, SessionTTL: time.Hour,
		Keys: keycache.New(e.rdb, db.New(pool), 50*time.Millisecond), Log: slog.New(slog.NewTextHandler(io.Discard, nil)),
	}))
	t.Cleanup(srv.Close)
	c := e.newClient(t)
	c.base = srv.URL
	return c
}

func signupBody(slug string) map[string]string {
	return map[string]string{"email": slug + "@example.com", "password": "correct-horse-battery", "workspace_slug": slug}
}

func (c *client) signupOpen() any {
	_, m, _ := c.do("GET", "/api/auth/config", nil, "")
	return m["signup_open"]
}

func TestSignupsClosed(t *testing.T) {
	c := signupServer(t, setup(t, false), api.SignupsClosed)
	if c.signupOpen() != false {
		t.Error("config says signups are open")
	}
	if st, m, _ := c.do("POST", "/api/auth/signup", signupBody("s"+rnd()), "same"); st != 403 || m["error"] != "signups are closed on this gateway" {
		t.Errorf("signup: %d %v", st, m)
	}
}

func TestSignupsFirstLetsExactlyOneIn(t *testing.T) {
	c := signupServer(t, setup(t, false), api.SignupsFirst)
	if c.signupOpen() != true {
		t.Fatal("a new gateway must accept its first signup")
	}
	var wg sync.WaitGroup
	var mu sync.Mutex
	got := map[int]int{}
	for range 4 { // at the same moment
		wg.Add(1)
		go func() {
			defer wg.Done()
			cc := &client{t: t, base: c.base, hc: &http.Client{}}
			st, _, _ := cc.do("POST", "/api/auth/signup", signupBody("s"+rnd()), "same")
			mu.Lock()
			got[st]++
			mu.Unlock()
		}()
	}
	wg.Wait()
	if got[201] != 1 || got[403] != 3 {
		t.Errorf("want one 201 and three 403, got %v", got)
	}
	if c.signupOpen() != false {
		t.Error("signups must close after the first")
	}
}

func TestChangePassword(t *testing.T) {
	e := setup(t, false)
	c, other := e.newClient(t), e.newClient(t)
	slug := "p" + rnd()
	email := c.signup(slug)
	login := func(c *client, pw string) int {
		st, _, _ := c.do("POST", "/api/auth/login", map[string]string{"email": email, "password": pw}, "same")
		return st
	}
	if login(other, "correct-horse-battery") != 200 {
		t.Fatal("second login")
	}
	change := func(cur, next string) int {
		st, _, _ := c.do("POST", "/api/auth/password", map[string]string{"current_password": cur, "new_password": next}, "same")
		return st
	}
	for _, x := range []struct {
		cur, next string
		want      int
	}{
		{"wrong-password-1", "a-brand-new-password", 422},
		{"correct-horse-battery", "short", 400},
		{"correct-horse-battery", strings.Repeat("x", 129), 400},
		{"correct-horse-battery", "correct-horse-battery", 400},
		{"correct-horse-battery", "a-brand-new-password", 204},
	} {
		if st := change(x.cur, x.next); st != x.want {
			t.Errorf("%q -> %q: %d, want %d", x.cur, x.next, st, x.want)
		}
	}
	if st, _, _ := c.do("GET", "/api/auth/me", nil, ""); st != 200 {
		t.Errorf("the browser that changed it was logged out: %d", st)
	}
	if st, _, _ := other.do("GET", "/api/auth/me", nil, ""); st != 401 {
		t.Errorf("another session survived the change: %d", st)
	}
	fresh := e.newClient(t)
	if login(fresh, "correct-horse-battery") != 401 || login(fresh, "a-brand-new-password") != 200 {
		t.Error("old password works, or the new one doesn't")
	}
	if st, _, _ := e.newClient(t).do("POST", "/api/auth/password", map[string]string{"current_password": "a", "new_password": "a-brand-new-password"}, "same"); st != 401 {
		t.Errorf("without a session: %d", st)
	}
}

func TestChangePasswordLimitsGuesses(t *testing.T) {
	e := setup(t, false)
	c := e.newClient(t)
	c.signup("g" + rnd())
	last := 0
	for range 11 {
		last, _, _ = c.do("POST", "/api/auth/password", map[string]string{"current_password": "wrong-password-1", "new_password": "a-brand-new-password"}, "same")
	}
	if last != 429 {
		t.Errorf("11th wrong guess: %d, want 429", last)
	}
}

func TestKeyExpiry(t *testing.T) {
	e := setup(t, true)
	c := e.newClient(t)
	slug := "x" + rnd()
	c.signup(slug)
	route := c.mkRoute("/one", e.upstream.URL, 1000)
	url := "/" + slug + "/one/x"
	in := func(d time.Duration) string { return time.Now().Add(d).UTC().Format(time.RFC3339Nano) }

	for _, bad := range []any{in(-time.Minute), in(11 * 366 * 24 * time.Hour), "tomorrow"} {
		if st, _, _ := c.do("POST", "/api/routes/"+route+"/keys", map[string]any{"name": "k", "expires_at": bad}, "same"); st != 400 {
			t.Errorf("expires_at %v: %d", bad, st)
		}
	}
	mk := func(exp any) (id, key string) {
		st, m, raw := c.do("POST", "/api/routes/"+route+"/keys", map[string]any{"name": "k", "expires_at": exp}, "same")
		if st != 201 {
			t.Fatalf("create: %d %s", st, raw)
		}
		return m["id"].(string), m["key"].(string)
	}
	activeKeys := func() any {
		_, m, _ := c.do("GET", "/api/stats/overview?range=1h", nil, "")
		return m["active_keys"]
	}
	patch := func(id string, body any) (int, map[string]any) {
		st, m, _ := c.do("PATCH", "/api/keys/"+id, body, "same")
		return st, m
	}

	// Works, is cached, then stops on time although the cache entry lives longer.
	short, shortKey := mk(in(1500 * time.Millisecond))
	long, longKey := mk(nil)
	for _, k := range []string{shortKey, longKey} {
		if st, _ := hit(t, e.data.URL, url, k); st != 200 {
			t.Fatalf("new key: %d", st)
		}
	}
	if n := activeKeys(); n != 2.0 {
		t.Errorf("active keys: %v", n)
	}
	time.Sleep(1600 * time.Millisecond)
	req, _ := http.NewRequest("GET", e.data.URL+url, nil)
	req.Header.Set("X-API-Key", shortKey)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	b, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != 401 || !strings.Contains(string(b), "expired") {
		t.Errorf("expired key: %d %s", resp.StatusCode, b)
	}
	if n := activeKeys(); n != 1.0 {
		t.Errorf("active keys after expiry: %v", n)
	}
	if st, _ := patch(short, map[string]any{"expires_at": nil}); st != 404 {
		t.Errorf("an expired key was revived: %d", st)
	}

	// An end date can be set on a working key, and takes effect at once.
	if st, m := patch(long, map[string]any{"expires_at": in(400 * time.Millisecond)}); st != 200 || m["expires_at"] == nil {
		t.Fatalf("set expiry: %d %v", st, m)
	}
	if st, _ := hit(t, e.data.URL, url, longKey); st != 200 {
		t.Errorf("before the end date: %d", st)
	}
	time.Sleep(500 * time.Millisecond)
	if st, _ := hit(t, e.data.URL, url, longKey); st != 401 {
		t.Errorf("after the end date: %d", st)
	}

	// It can be removed again; null is not the same as leaving it out.
	third, _ := mk(in(time.Hour))
	if st, _ := patch(third, map[string]any{}); st != 400 {
		t.Errorf("empty change: %d", st)
	}
	if st, m := patch(third, map[string]any{"expires_at": nil}); st != 200 || m["expires_at"] != nil {
		t.Errorf("clear expiry: %d %v", st, m)
	}
	// Not somebody else's, and not a revoked one.
	o := e.newClient(t)
	o.signup("y" + rnd())
	if st, _, _ := o.do("PATCH", "/api/keys/"+third, map[string]any{"expires_at": nil}, "same"); st != 404 {
		t.Errorf("another workspace changed the key: %d", st)
	}
	c.do("DELETE", "/api/keys/"+third, nil, "same")
	if st, _ := patch(third, map[string]any{"expires_at": nil}); st != 404 {
		t.Errorf("a revoked key was changed: %d", st)
	}
}

// A change that commits first but reaches Redis last must not undo a revocation.
func TestOvertakenKeyChangeKeepsRevocation(t *testing.T) {
	e := setup(t, true)
	c := e.newClient(t)
	slug := "z" + rnd()
	c.signup(slug)
	key := c.mkKey(c.mkRoute("/one", e.upstream.URL, 1000), nil)
	ctx, q := context.Background(), db.New(e.pool)
	old, err := q.GetAPIKeyByHash(ctx, keycache.Hash(key))
	if err != nil {
		t.Fatal(err)
	}
	id := uuid.UUID(old.ID.Bytes).String()
	if st, _, _ := c.do("DELETE", "/api/keys/"+id, nil, "same"); st != 200 {
		t.Fatalf("revoke: %d", st)
	}
	old.ExpiresAt = pgtype.Timestamptz{Time: time.Now().Add(time.Hour), Valid: true}
	if err := keycache.New(e.rdb, q, time.Second).PutChanged(ctx, old); err != nil {
		t.Fatal(err)
	}
	if st, _ := hit(t, e.data.URL, "/"+slug+"/one/x", key); st != 401 {
		t.Errorf("revoked key works again: %d", st)
	}
}
