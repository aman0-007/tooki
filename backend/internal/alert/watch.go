package alert

import (
	"context"
	"io"
	"io/fs"
	"net/http"
	"os"
	"strings"
	"time"
)

// Watch checks the gateway from outside its own process, so it can still speak
// up when the gateway can't.
type Watch struct {
	N         *Notifier
	HealthURL string
	Every     time.Duration
	Fails     int           // failed checks in a row before it counts as down
	BackupDir string        // empty = don't check
	BackupAge time.Duration // newest backup must be younger
	Grace     time.Duration // for the very first backup

	fails   int
	started time.Time
	hc      http.Client
}

func say(s string) Text { return func(context.Context) string { return s } }

// Run checks until ctx ends.
func (w *Watch) Run(ctx context.Context) {
	w.started = time.Now()
	w.hc.Timeout = 5 * time.Second
	go w.N.Run(ctx)
	t := time.NewTicker(w.Every)
	defer t.Stop()
	for {
		w.check(ctx, time.Now())
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

func (w *Watch) check(ctx context.Context, now time.Time) {
	if problem := w.health(ctx); problem == "" {
		w.fails = 0
		w.N.Set("health", false, say("The gateway is healthy again."))
	} else if w.fails++; w.fails >= w.Fails {
		w.N.Set("health", true, say(problem))
	}
	if w.BackupDir == "" {
		return
	}
	newest, found := newestBackup(w.BackupDir)
	switch {
	case found && now.Sub(newest) <= w.BackupAge:
		w.N.Set("backup", false, say("Backups are being made again."))
	case found:
		w.N.Set("backup", true, say("No new backup since "+newest.UTC().Format("2 Jan 15:04")+" UTC. See: docker compose logs backup"))
	case now.Sub(w.started) > w.Grace:
		w.N.Set("backup", true, say("There is no backup yet. See: docker compose logs backup"))
	}
}

// health returns what is wrong, or "".
func (w *Watch) health(ctx context.Context) string {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, w.HealthURL, nil)
	if err != nil {
		return "The watcher has a bad health address."
	}
	resp, err := w.hc.Do(req)
	if err != nil {
		return "The gateway is not answering."
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusOK {
		return ""
	}
	b, _ := io.ReadAll(io.LimitReader(resp.Body, 100))
	switch {
	case strings.HasPrefix(string(b), "postgres"):
		return "PostgreSQL is down. Nobody can log in, and callers are only let in while their key is cached."
	case strings.HasPrefix(string(b), "redis"):
		return "Redis is down. Calls still go through, but nobody can log in and answers are not cached."
	}
	return "The gateway says it is unhealthy."
}

func newestBackup(dir string) (newest time.Time, found bool) {
	es, _ := os.ReadDir(dir)
	for _, e := range es {
		if !strings.HasSuffix(e.Name(), ".dump") {
			continue
		}
		var i fs.FileInfo
		var err error
		if i, err = e.Info(); err == nil && i.Size() > 0 && i.ModTime().After(newest) {
			newest, found = i.ModTime(), true
		}
	}
	return newest, found
}
