package middleware

import (
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestRecover(t *testing.T) {
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	run := func(h http.HandlerFunc) (rec *httptest.ResponseRecorder, aborted bool) {
		rec = httptest.NewRecorder()
		defer func() { aborted = recover() == http.ErrAbortHandler }()
		Recover(log)(h).ServeHTTP(rec, httptest.NewRequest("GET", "/", nil))
		return rec, false
	}
	if rec, _ := run(func(http.ResponseWriter, *http.Request) { panic("x") }); rec.Code != 500 {
		t.Errorf("before the header: %d", rec.Code)
	}
	rec, aborted := run(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("half")); panic("x") })
	if !aborted || rec.Body.String() != "half" {
		t.Errorf("after the header: aborted=%v body=%q", aborted, rec.Body)
	}
}
