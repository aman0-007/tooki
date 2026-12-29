// Package backoff remembers for a moment that a dependency failed, so an
// outage costs one timeout every so often instead of one per request.
package backoff

import (
	"sync/atomic"
	"time"
)

const window = 500 * time.Millisecond

// Gate is ready to use as a zero value and safe for concurrent use.
type Gate struct{ until atomic.Int64 }

// Down reports whether the dependency failed within the last half second.
func (g *Gate) Down() bool { return time.Now().UnixNano() < g.until.Load() }

// Trip notes a failure.
func (g *Gate) Trip() { g.until.Store(time.Now().Add(window).UnixNano()) }
