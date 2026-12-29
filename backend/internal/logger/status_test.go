package logger

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestInformationalStatusIsNotTheResult(t *testing.T) {
	w := &statusWriter{ResponseWriter: httptest.NewRecorder()}
	w.WriteHeader(http.StatusEarlyHints)
	w.WriteHeader(http.StatusNotFound)
	if w.status != http.StatusNotFound {
		t.Fatalf("status %d", w.status)
	}
}
