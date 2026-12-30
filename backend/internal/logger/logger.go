// Package logger records data plane traffic without ever blocking a request:
// a bounded channel feeds a batch writer (rows are dropped and counted when it
// is full), while per-route counters and batched last_used_at updates are
// aggregated in memory and flushed periodically.
package logger

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"net/netip"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/jackc/pgx/v5/pgconn"

	"tooki/internal/clientip"
	"tooki/internal/logstream"
	"tooki/internal/middleware"
)

// LatencyBoundsMs are the fixed histogram bucket upper bounds; one extra
// overflow bucket follows them.
var LatencyBoundsMs = [...]int{5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000}

const NumBuckets = len(LatencyBoundsMs) + 1

const (
	Retention      = 30 * 24 * time.Hour // request logs, unless Options says otherwise
	StatsRetention = 90 * 24 * time.Hour // per-minute counters
	// DeleteBatch bounds one retention DELETE, so it never holds a long lock.
	DeleteBatch   = 5000
	maxPathLen    = 2048
	maxMethodLen  = 32
	insertTimeout = 5 * time.Second
)

// Entry is one request_logs row. Empty IDs are stored as NULL.
type Entry struct {
	UserID, RouteID, APIKeyID string
	RequestID, Method, Path   string
	PathPrefix                string // live stream only; not persisted
	Status, LatencyMs         int
	CacheHit                  bool
	ClientIP                  netip.Addr // zero = NULL
	At                        time.Time
}

// StatRow is one route_stats_minute delta.
type StatRow struct {
	RouteID   string
	Minute    time.Time
	Status    int
	Requests  int64
	CacheHits int64
	Buckets   [NumBuckets]int64
}

// Store is the persistence the recorder needs (implemented over sqlc).
type Store interface {
	InsertLogs(ctx context.Context, e []Entry) error
	UpsertStats(ctx context.Context, s StatRow) error
	TouchKeys(ctx context.Context, ids []string, at []time.Time) error
	// Both delete at most DeleteBatch rows and return how many went.
	DeleteLogsBefore(ctx context.Context, t time.Time) (int64, error)
	DeleteStatsBefore(ctx context.Context, t time.Time) (int64, error)
}

type Options struct {
	Buffer     int            // channel capacity (default 10000)
	BatchSize  int            // max rows per insert (default 200)
	BatchEvery time.Duration  // max wait before a partial batch is written (default 500ms)
	StatsEvery time.Duration  // counter / last_used_at flush period (default 10s)
	Hub        *logstream.Hub // optional live-log fan-out (non-blocking)
	Retention  time.Duration  // how long request logs are kept (default Retention)
}

type statKey struct {
	route  string
	minute int64 // unix seconds, truncated to the minute
	status int
}

type stat struct {
	requests, cacheHits int64
	buckets             [NumBuckets]int64
}

type Recorder struct {
	st  Store
	log *slog.Logger
	o   Options
	ch  chan Entry

	dropped atomic.Int64
	written atomic.Int64

	mu      sync.Mutex
	stats   map[statKey]*stat
	touched map[string]time.Time

	stop chan struct{}
	done sync.WaitGroup
	once sync.Once
}

func New(st Store, log *slog.Logger, o Options) *Recorder {
	if o.Buffer <= 0 {
		o.Buffer = 10000
	}
	if o.BatchSize <= 0 {
		o.BatchSize = 200
	}
	if o.BatchEvery <= 0 {
		o.BatchEvery = 500 * time.Millisecond
	}
	if o.StatsEvery <= 0 {
		o.StatsEvery = 10 * time.Second
	}
	if o.Retention <= 0 {
		o.Retention = Retention
	}
	return &Recorder{
		st: st, log: log, o: o, ch: make(chan Entry, o.Buffer),
		stats: map[statKey]*stat{}, touched: map[string]time.Time{}, stop: make(chan struct{}),
	}
}

// Dropped is the number of log rows discarded (channel full or insert failed).
func (r *Recorder) Dropped() int64 { return r.dropped.Load() }

// Written is the number of log rows persisted.
func (r *Recorder) Written() int64 { return r.written.Load() }

// Start launches the writer, stats flusher and retention job.
func (r *Recorder) Start() {
	r.done.Add(2)
	go r.writer()
	go r.flusher()
	go r.retention() // not waited for on Close
}

// Close stops the background work, drains queued rows and flushes counters.
func (r *Recorder) Close() {
	r.once.Do(func() { close(r.stop) })
	r.done.Wait()
}

// Record never blocks: if the channel is full the row is dropped and counted.
// Live-log subscribers get it straight away, even while the writer is busy.
func (r *Recorder) Record(e Entry) {
	r.publish(e)
	select {
	case r.ch <- e:
	default:
		r.dropped.Add(1)
	}
}

// Count adds a request to the in-memory counters (every routed request,
// independent of whether its log row is dropped).
func (r *Recorder) Count(routeID string, status, latencyMs int, cacheHit bool, at time.Time) {
	k := statKey{routeID, at.Truncate(time.Minute).Unix(), status}
	r.mu.Lock()
	s := r.stats[k]
	if s == nil {
		s = &stat{}
		r.stats[k] = s
	}
	s.requests++
	if cacheHit {
		s.cacheHits++
	}
	s.buckets[bucketFor(latencyMs)]++
	r.mu.Unlock()
}

// Touch notes that a key was used (flushed in batches to api_keys.last_used_at).
func (r *Recorder) Touch(keyID string, at time.Time) {
	r.mu.Lock()
	r.touched[keyID] = at
	r.mu.Unlock()
}

func bucketFor(ms int) int {
	for i, b := range LatencyBoundsMs {
		if ms <= b {
			return i
		}
	}
	return len(LatencyBoundsMs)
}

// publish hands the entry to live-log subscribers; it never blocks.
func (r *Recorder) publish(e Entry) {
	if r.o.Hub == nil || e.UserID == "" {
		return
	}
	ip := ""
	if e.ClientIP.IsValid() {
		ip = e.ClientIP.String()
	}
	r.o.Hub.Publish(e.UserID, logstream.Event{
		Time: e.At, Method: e.Method, Path: e.Path, Status: e.Status, LatencyMs: e.LatencyMs,
		CacheHit: e.CacheHit, ClientIP: ip, RouteID: e.RouteID, PathPrefix: e.PathPrefix, RequestID: e.RequestID,
	})
}

func (r *Recorder) writer() {
	defer r.done.Done()
	batch := make([]Entry, 0, r.o.BatchSize)
	t := time.NewTicker(r.o.BatchEvery)
	defer t.Stop()
	flush := func() {
		if len(batch) == 0 {
			return
		}
		lost := r.insert(batch)
		r.written.Add(int64(len(batch) - lost))
		if lost > 0 {
			r.dropped.Add(int64(lost))
			r.log.Warn("request log insert failed; rows dropped", "rows", lost)
		}
		batch = batch[:0]
	}
	for {
		select {
		case e := <-r.ch:
			batch = append(batch, e)
			if len(batch) >= r.o.BatchSize {
				flush()
			}
		case <-t.C:
			flush()
		case <-r.stop:
			for {
				select {
				case e := <-r.ch:
					batch = append(batch, e)
					if len(batch) >= r.o.BatchSize {
						flush()
					}
				default:
					flush()
					return
				}
			}
		}
	}
}

// insert writes the rows and returns how many were lost. One bad row fails a
// whole insert, and a batch mixes tenants, so on a data error it splits the batch
// until only the bad rows are left. Rows whose route was deleted while they were
// queued are kept without the reference, as ON DELETE SET NULL would have done.
func (r *Recorder) insert(rows []Entry) (lost int) {
	ctx, cancel := context.WithTimeout(context.Background(), insertTimeout)
	err := r.st.InsertLogs(ctx, rows)
	cancel()
	switch {
	case err == nil:
		return 0
	case !isRowError(err):
		return len(rows) // the database is unreachable: splitting won't help
	case len(rows) > 1:
		mid := len(rows) / 2
		return r.insert(rows[:mid]) + r.insert(rows[mid:])
	case isFKViolation(err) && (rows[0].RouteID != "" || rows[0].APIKeyID != ""):
		rows[0].RouteID, rows[0].APIKeyID = "", ""
		return r.insert(rows)
	}
	return 1
}

func (r *Recorder) flusher() {
	defer r.done.Done()
	t := time.NewTicker(r.o.StatsEvery)
	defer t.Stop()
	var reported int64
	for {
		select {
		case <-t.C:
			r.Flush(context.Background())
			if d := r.dropped.Load(); d > reported { // drops must be visible, not just counted
				r.log.Warn("request log rows dropped", "since_last", d-reported, "total", d)
				reported = d
			}
		case <-r.stop:
			r.Flush(context.Background())
			return
		}
	}
}

// Flush writes the in-memory counters and last_used_at updates now.
func (r *Recorder) Flush(ctx context.Context) {
	r.mu.Lock()
	stats, touched := r.stats, r.touched
	r.stats, r.touched = map[statKey]*stat{}, map[string]time.Time{}
	r.mu.Unlock()

	ctx, cancel := context.WithTimeout(ctx, insertTimeout)
	defer cancel()
	failed := 0
	for k, s := range stats {
		err := r.st.UpsertStats(ctx, StatRow{
			RouteID: k.route, Minute: time.Unix(k.minute, 0).UTC(), Status: k.status,
			Requests: s.requests, CacheHits: s.cacheHits, Buckets: s.buckets,
		})
		if err != nil && !isFKViolation(err) { // a deleted route's counters are simply discarded
			r.remerge(k, s)
			failed++
		}
	}
	if failed > 0 {
		r.log.Warn("route stats flush failed; will retry", "rows", failed)
	}
	if len(touched) > 0 {
		ids, at := make([]string, 0, len(touched)), make([]time.Time, 0, len(touched))
		for id, t := range touched {
			ids, at = append(ids, id), append(at, t)
		}
		if err := r.st.TouchKeys(ctx, ids, at); err != nil {
			r.mu.Lock()
			for id, t := range touched {
				if cur, ok := r.touched[id]; !ok || cur.Before(t) {
					r.touched[id] = t
				}
			}
			r.mu.Unlock()
			r.log.Warn("last_used_at flush failed; will retry")
		}
	}
}

func (r *Recorder) remerge(k statKey, s *stat) {
	r.mu.Lock()
	defer r.mu.Unlock()
	cur := r.stats[k]
	if cur == nil {
		r.stats[k] = s
		return
	}
	cur.requests += s.requests
	cur.cacheHits += s.cacheHits
	for i := range cur.buckets {
		cur.buckets[i] += s.buckets[i]
	}
}

func isFKViolation(err error) bool {
	var pe *pgconn.PgError
	return errors.As(err, &pe) && pe.Code == "23503"
}

// isRowError reports whether err is about the rows themselves (PostgreSQL
// classes 22, bad data, and 23, constraint violations).
func isRowError(err error) bool {
	var pe *pgconn.PgError
	return errors.As(err, &pe) && (strings.HasPrefix(pe.Code, "22") || strings.HasPrefix(pe.Code, "23"))
}

// retention deletes request logs older than Options.Retention and counters older than
// StatsRetention, in small batches, once at start and daily.
func (r *Recorder) retention() {
	run := func() {
		r.purge("request_logs", r.o.Retention, r.st.DeleteLogsBefore)
		r.purge("route_stats_minute", StatsRetention, r.st.DeleteStatsBefore)
	}
	run()
	t := time.NewTicker(24 * time.Hour)
	defer t.Stop()
	for {
		select {
		case <-t.C:
			run()
		case <-r.stop:
			return
		}
	}
}

// purge deletes one batch after another until nothing old is left.
func (r *Recorder) purge(table string, keep time.Duration, del func(context.Context, time.Time) (int64, error)) {
	before, total := time.Now().Add(-keep), int64(0)
	for {
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		n, err := del(ctx, before)
		cancel()
		total += n
		if err != nil {
			r.log.Warn("retention job failed", "table", table, "deleted", total)
			return
		}
		if n < DeleteBatch {
			break
		}
		select {
		case <-r.stop:
			return
		case <-time.After(50 * time.Millisecond): // let normal writes through
		}
	}
	if total > 0 {
		r.log.Info("retention job", "table", table, "deleted", total)
	}
}

// Meta is filled in by inner handlers (route match, auth) so the outer logging
// wrapper can record every outcome, including requests that never matched.
type Meta struct {
	UserID, RouteID, APIKeyID string
	PathPrefix                string
	CacheHit                  bool
	ClientIP                  netip.Addr // set by the shield (honors TRUSTED_PROXIES); zero = use the connection IP
}

type metaKey struct{}

func MetaFrom(ctx context.Context) *Meta {
	m, _ := ctx.Value(metaKey{}).(*Meta)
	if m == nil {
		return &Meta{} // not wrapped (tests): writes go nowhere
	}
	return m
}

type statusWriter struct {
	http.ResponseWriter
	status int
}

func (w *statusWriter) WriteHeader(c int) {
	// 1xx (such as 103 Early Hints) is not the answer yet; 101 is.
	if w.status == 0 && (c >= 200 || c == http.StatusSwitchingProtocols) {
		w.status = c
	}
	w.ResponseWriter.WriteHeader(c)
}

func (w *statusWriter) Write(b []byte) (int, error) {
	if w.status == 0 {
		w.status = http.StatusOK
	}
	return w.ResponseWriter.Write(b)
}

func (w *statusWriter) Flush() {
	if f, ok := w.ResponseWriter.(http.Flusher); ok {
		f.Flush()
	}
}

// Unwrap lets http.ResponseController reach the real writer (deadlines, flush).
func (w *statusWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }

// Middleware wraps the whole data plane (outside auth) so every outcome is
// recorded. It must sit inside middleware.RequestID. Only the URL path is
// logged, never the query string.
func (r *Recorder) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		start := time.Now()
		m := &Meta{}
		sw := &statusWriter{ResponseWriter: w}
		defer func() {
			// Runs on panic too; Recover (inside) normally turns those into a 500 first.
			status := sw.status
			if status == 0 {
				status = http.StatusOK
			}
			ms := int(time.Since(start) / time.Millisecond)
			path := sanitizePath(req.URL.Path)
			e := Entry{
				UserID: m.UserID, RouteID: m.RouteID, APIKeyID: m.APIKeyID, PathPrefix: m.PathPrefix,
				RequestID: middleware.GetRequestID(req.Context()), Method: clip(req.Method, maxMethodLen), Path: path,
				Status: status, LatencyMs: ms, CacheHit: m.CacheHit, ClientIP: pickIP(m, req), At: start,
			}
			r.Record(e)
			if m.RouteID != "" {
				r.Count(m.RouteID, status, ms, m.CacheHit, start)
			}
			if m.APIKeyID != "" {
				r.Touch(m.APIKeyID, start)
			}
		}()
		next.ServeHTTP(sw, req.WithContext(context.WithValue(req.Context(), metaKey{}, m)))
	})
}

// sanitizePath makes a request path safe for a PostgreSQL TEXT column: no NUL
// bytes, valid UTF-8, cut at maxPathLen on a rune boundary. Without this one
// request for /%00 makes the whole batch insert fail (review finding H-2).
func sanitizePath(p string) string { return clip(p, maxPathLen) }

func clip(p string, n int) string {
	if len(p) > n {
		p = p[:n]
	}
	p = strings.ToValidUTF8(p, "\uFFFD")
	return strings.ReplaceAll(p, "\x00", "")
}

func pickIP(m *Meta, r *http.Request) netip.Addr {
	if m.ClientIP.IsValid() {
		return m.ClientIP
	}
	return clientip.Peer(r.RemoteAddr)
}
