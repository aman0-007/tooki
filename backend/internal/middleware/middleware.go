// Package middleware holds HTTP middleware shared by the data and control planes.
package middleware

import (
	"context"
	"log/slog"
	"net/http"

	"github.com/google/uuid"

	"gatewayx/internal/httpx"
)

type ctxKey struct{}

// RequestID always generates a fresh ID (client-supplied values are not trusted),
// exposes it as X-Request-ID on the response and in the request context.
func RequestID(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := uuid.NewString()
		w.Header().Set("X-Request-ID", id)
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), ctxKey{}, id)))
	})
}

func GetRequestID(ctx context.Context) string {
	s, _ := ctx.Value(ctxKey{}).(string)
	return s
}

// Recover turns panics into a 500 JSON response. Only the request ID and the
// panic type/message are logged (no headers, query strings or bodies).
func Recover(log *slog.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			tw := &headerTracker{ResponseWriter: w}
			defer func() {
				if v := recover(); v != nil {
					if v == http.ErrAbortHandler {
						panic(v)
					}
					log.Error("panic recovered", "request_id", GetRequestID(r.Context()), "panic", sanitize(v))
					if tw.sent {
						// Part of the answer is already out. Cut the connection so the
						// client can tell, instead of appending JSON to it.
						panic(http.ErrAbortHandler)
					}
					httpx.Error(w, http.StatusInternalServerError, "internal error")
				}
			}()
			next.ServeHTTP(tw, r)
		})
	}
}

// headerTracker remembers whether the final response header was written.
type headerTracker struct {
	http.ResponseWriter
	sent bool
}

func (t *headerTracker) WriteHeader(c int) {
	if c >= 200 || c == http.StatusSwitchingProtocols {
		t.sent = true
	}
	t.ResponseWriter.WriteHeader(c)
}

func (t *headerTracker) Write(b []byte) (int, error) {
	t.sent = true
	return t.ResponseWriter.Write(b)
}

func (t *headerTracker) Flush() {
	t.sent = true
	if f, ok := t.ResponseWriter.(http.Flusher); ok {
		f.Flush()
	}
}

// Unwrap lets http.ResponseController reach the real writer.
func (t *headerTracker) Unwrap() http.ResponseWriter { return t.ResponseWriter }

func sanitize(v any) string {
	if e, ok := v.(error); ok {
		return e.Error()
	}
	if s, ok := v.(string); ok {
		return s
	}
	return "non-error panic"
}
