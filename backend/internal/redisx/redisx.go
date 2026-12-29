// Package redisx opens the Redis client with the timeouts the gateway relies on.
package redisx

import (
	"time"

	"github.com/redis/go-redis/v9"
)

// Open parses url. timeout is the upper bound for any call; callers on the data
// plane pass much shorter context deadlines, which go-redis only honours on the
// socket when ContextTimeoutEnabled is set. Without it, a Redis that accepts
// connections but never answers holds every request for the full timeout.
func Open(url string, timeout time.Duration) (*redis.Client, error) {
	o, err := redis.ParseURL(url)
	if err != nil {
		return nil, err
	}
	o.DialTimeout, o.ReadTimeout, o.WriteTimeout = timeout, timeout, timeout
	o.ContextTimeoutEnabled = true
	return redis.NewClient(o), nil
}
