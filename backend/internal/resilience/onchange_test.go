package resilience

import (
	"slices"
	"testing"
	"time"
)

func TestOnChange(t *testing.T) {
	var got []string
	r := New(Config{MinRequests: 2, OpenFor: 20 * time.Millisecond, HalfOpenMax: 1, OnChange: func(id string, s Change) { got = append(got, id+" "+string(s)) }})
	send := func(g *Guard, ok bool) {
		if done, allowed := g.Allow(); allowed {
			done(ok)
		}
	}
	g := r.For("r", "1", 5)
	send(g, false)
	send(g, false)
	time.Sleep(30 * time.Millisecond)
	send(g, false) // the probe fails: still the same outage
	time.Sleep(30 * time.Millisecond)
	send(g, true)
	if want := []string{"r tripped", "r tripped", "r recovered"}; !slices.Equal(got, want) {
		t.Fatalf("got %v", got)
	}

	// An edited or deleted route takes its old state with it, also when a request
	// that was already running fails afterwards.
	got = nil
	late, _ := g.Allow()
	late2, _ := g.Allow()
	r.For("r", "2", 5)
	late(false)
	late2(false)
	r.Forget("r")
	r.Forget("r")
	if want := []string{"r gone", "r gone"}; !slices.Equal(got, want) {
		t.Fatalf("got %v", got)
	}
}
