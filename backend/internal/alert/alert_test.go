package alert

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

type hook struct {
	*httptest.Server
	got    []string
	status atomic.Int32
}

func newHook(t *testing.T) (*hook, *Notifier) {
	h := &hook{}
	h.status.Store(200)
	h.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var m map[string]string
		_ = json.NewDecoder(r.Body).Decode(&m)
		if s := int(h.status.Load()); s != 200 {
			w.WriteHeader(s)
			return
		}
		h.got = append(h.got, m["text"])
	}))
	t.Cleanup(h.Close)
	n, err := New(h.URL+"/secret", "Tooki test", slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil {
		t.Fatal(err)
	}
	return h, n
}

func TestNotifierReportsChangesOnce(t *testing.T) {
	h, n := newHook(t)
	ctx, now := context.Background(), time.Now()
	n.Set("a", false, say("never broken"))
	n.flush(ctx, now)
	n.Set("a", true, say("a broke"))
	n.Set("b", true, say("b broke"))
	n.flush(ctx, now)
	n.flush(ctx, now.Add(2*minGap)) // still broken: nothing new to say
	if len(h.got) != 1 || h.got[0] != "Tooki test\n🔴 a broke\n🔴 b broke" {
		t.Fatalf("got %q", h.got)
	}
	// Flapping within the gap says nothing.
	later := now.Add(3 * minGap)
	n.Set("a", false, say("a works"))
	n.flush(ctx, later)
	n.Set("a", true, say("a broke"))
	n.flush(ctx, later.Add(time.Second))
	n.Set("a", false, say("a works"))
	n.flush(ctx, later.Add(2*time.Second))
	if len(h.got) != 2 || !strings.Contains(h.got[1], "✅ a works") {
		t.Fatalf("got %q", h.got)
	}
	n.Forget("b")
	n.flush(ctx, later.Add(2*minGap))
	if len(h.got) != 2 || len(n.items) != 0 {
		t.Fatalf("leftovers: %q %v", h.got, n.items)
	}
}

func TestNotifierRetries(t *testing.T) {
	h, n := newHook(t)
	ctx, now := context.Background(), time.Now()
	h.status.Store(500)
	n.Set("a", true, say("a broke"))
	n.flush(ctx, now)
	h.status.Store(200)
	n.flush(ctx, now.Add(time.Second))
	if len(h.got) != 0 {
		t.Fatal("must wait before trying again")
	}
	n.flush(ctx, now.Add(retry))
	if len(h.got) != 1 {
		t.Fatal("not retried")
	}
}

func TestNotifierOffAndSecret(t *testing.T) {
	n, err := New("", "", nil)
	if n != nil || err != nil {
		t.Fatal("empty address must mean off")
	}
	n.Set("a", true, say("x")) // must not panic
	n.Forget("a")
	n.Run(context.Background())
	for _, bad := range []string{"hooks.example/secret", "ftp://x/secret", "http://"} {
		if _, err := New(bad, "", nil); err == nil || strings.Contains(err.Error(), "secret") {
			t.Errorf("%s: %v", bad, err)
		}
	}
	h, n := newHook(t)
	h.Close()
	if err := n.Send(context.Background(), "x"); err == nil || strings.Contains(err.Error(), "secret") {
		t.Errorf("the error must not show the address: %v", err)
	}
}

func TestPayloads(t *testing.T) {
	for u, want := range map[string]string{
		"https://hooks.slack.com/services/x":  `{"text":"hi"}`,
		"https://discord.com/api/webhooks/x":  `{"allowed_mentions":{"parse":[]},"content":"hi"}`,
		"https://ntfy.sh/my-topic":            "hi",
		"https://notdiscord.com/api/webhooks": `{"text":"hi"}`,
	} {
		n, _ := New(u, "", nil)
		if b, _ := n.payload("hi"); string(b) != want {
			t.Errorf("%s: %s", u, b)
		}
	}
}

func TestWatch(t *testing.T) {
	h, n := newHook(t)
	status, body := 200, "ok"
	gw := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(status)
		_, _ = io.WriteString(w, body)
	}))
	defer gw.Close()
	dir, ctx, now := t.TempDir(), context.Background(), time.Now()
	w := &Watch{N: n, HealthURL: gw.URL, Fails: 3, BackupDir: dir, BackupAge: 26 * time.Hour, Grace: time.Hour, started: now}
	step := func(d time.Duration) { now = now.Add(d); w.check(ctx, now); n.flush(ctx, now) }

	step(0)
	status, body = 503, "redis unavailable"
	step(time.Second)
	step(time.Second)
	if len(h.got) != 0 {
		t.Fatalf("two failures are not an outage: %q", h.got)
	}
	step(time.Second)
	if len(h.got) != 1 || !strings.Contains(h.got[0], "Redis is down") {
		t.Fatalf("got %q", h.got)
	}
	status = 200
	step(2 * time.Minute)
	if len(h.got) != 2 || !strings.Contains(h.got[1], "healthy again") {
		t.Fatalf("got %q", h.got)
	}

	step(2 * time.Hour)
	if len(h.got) != 3 || !strings.Contains(h.got[2], "no backup yet") {
		t.Fatalf("got %q", h.got)
	}
	f := filepath.Join(dir, "tooki.dump")
	_ = os.WriteFile(f, []byte("x"), 0o600)
	_ = os.Chtimes(f, now, now)
	step(2 * time.Minute)
	step(30 * time.Hour)
	if len(h.got) != 5 || !strings.Contains(h.got[3], "again") || !strings.Contains(h.got[4], "No new backup since") {
		t.Fatalf("got %q", h.got)
	}
}
