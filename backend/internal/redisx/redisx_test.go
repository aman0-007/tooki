package redisx

import (
	"context"
	"net"
	"testing"
	"time"
)

// A Redis that accepts connections and never answers must not hold a caller
// beyond its own deadline.
func TestHungRedisRespectsContextDeadline(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	go func() {
		var held []net.Conn
		for {
			c, err := ln.Accept()
			if err != nil {
				for _, h := range held {
					h.Close()
				}
				return
			}
			held = append(held, c)
		}
	}()
	c, err := Open("redis://"+ln.Addr().String(), 2*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	start := time.Now()
	if err := c.Get(ctx, "x").Err(); err == nil {
		t.Fatal("expected an error")
	}
	if d := time.Since(start); d > time.Second {
		t.Fatalf("took %v with a 50ms deadline", d)
	}
}
