// Package keycache resolves API key hashes: Redis first, PostgreSQL on a miss
// or Redis error. Fills use SET NX; the control plane overwrites after commit.
package keycache

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/redis/go-redis/v9"
	"golang.org/x/sync/singleflight"

	"tooki/internal/backoff"
	"tooki/internal/database/db"
)

const (
	TTL         = 60 * time.Second
	negativeTTL = 10 * time.Second
	dbTimeout   = 2 * time.Second
)

// Entry is the cached form of an api_keys row. Found=false is a negative entry.
type Entry struct {
	Found        bool   `json:"found"`
	ID           string `json:"id,omitempty"`
	UserID       string `json:"user_id,omitempty"`
	RouteID      string `json:"route_id,omitempty"`
	RateLimitRPM int32  `json:"rate_limit_rpm,omitempty"` // 0 = use the route default
	Revoked      bool   `json:"revoked,omitempty"`
	ExpiresAt    int64  `json:"expires_at,omitempty"` // unix ms, 0 = never
}

// Expired reports whether the key has passed its end date. It is checked on every
// request, so a cached entry stops working on time.
func (e Entry) Expired(now time.Time) bool { return e.ExpiresAt != 0 && now.UnixMilli() >= e.ExpiresAt }

// Prefix starts every API key this gateway issues; LegacyPrefix is the one used
// before the rename. Both stay valid.
const (
	Prefix       = "tki_live_"
	LegacyPrefix = "gwx_live_"
	secretLen    = 43 // 32 random bytes, base64url without padding
)

// WellFormed is a cheap shape check, so junk never reaches Redis or PostgreSQL.
func WellFormed(raw string) bool {
	s, ok := strings.CutPrefix(raw, Prefix)
	if !ok {
		if s, ok = strings.CutPrefix(raw, LegacyPrefix); !ok {
			return false
		}
	}
	if len(s) != secretLen {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '-' || c == '_') {
			return false
		}
	}
	return true
}

// Hash returns the hex SHA-256 of a raw key. Raw keys are never stored or logged.
func Hash(raw string) string {
	h := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(h[:])
}

func FromDB(k db.ApiKey) Entry {
	e := Entry{
		Found: true, ID: uuid.UUID(k.ID.Bytes).String(), UserID: uuid.UUID(k.UserID.Bytes).String(),
		RouteID: uuid.UUID(k.RouteID.Bytes).String(), Revoked: k.IsRevoked,
	}
	if k.RateLimitRpm.Valid {
		e.RateLimitRPM = k.RateLimitRpm.Int32
	}
	if k.ExpiresAt.Valid {
		e.ExpiresAt = k.ExpiresAt.Time.UnixMilli()
	}
	return e
}

type Cache struct {
	rdb     *redis.Client
	q       *db.Queries
	timeout time.Duration
	gate    backoff.Gate
	sf      singleflight.Group
}

func New(rdb *redis.Client, q *db.Queries, redisTimeout time.Duration) *Cache {
	return &Cache{rdb: rdb, q: q, timeout: redisTimeout}
}

func key(hash string) string { return "gw:key:" + hash }

// Get returns the entry for a key hash. An error means PostgreSQL failed too
// (and Redis had no answer): callers must fail closed.
func (c *Cache) Get(ctx context.Context, hash string) (Entry, error) {
	if !c.gate.Down() {
		rctx, cancel := context.WithTimeout(ctx, c.timeout)
		b, err := c.rdb.Get(rctx, key(hash)).Bytes()
		cancel()
		if err == nil {
			var e Entry
			if json.Unmarshal(b, &e) == nil {
				return e, nil
			}
		} else if !errors.Is(err, redis.Nil) && ctx.Err() == nil {
			c.gate.Trip()
		}
	}
	if err := ctx.Err(); err != nil {
		return Entry{}, err // the caller is gone: don't spend a database query on it
	}
	// Shared and detached: see routecache.
	v, err, _ := c.sf.Do(hash, func() (any, error) { return c.load(context.WithoutCancel(ctx), hash) })
	if err != nil {
		return Entry{}, err
	}
	return v.(Entry), nil
}

// load reads the key from PostgreSQL and fills Redis.
func (c *Cache) load(ctx context.Context, hash string) (Entry, error) {
	dctx, dcancel := context.WithTimeout(ctx, dbTimeout) // a stalled PostgreSQL must not hang requests
	row, err := c.q.GetAPIKeyByHash(dctx, hash)
	dcancel()
	var e Entry
	ttl := TTL
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		e, ttl = Entry{}, negativeTTL
	case err != nil:
		return Entry{}, err
	default:
		e = FromDB(row)
	}
	if b, err := json.Marshal(e); err == nil && !c.gate.Down() {
		rctx, cancel := context.WithTimeout(ctx, c.timeout)
		_ = c.rdb.SetNX(rctx, key(hash), b, ttl).Err() // NX: never clobber a fresher control-plane write
		cancel()
	}
	return e, nil
}

// Put overwrites the Redis entry (call after the DB commit). Retries briefly;
// the TTL bounds staleness if Redis stays down.
func (c *Cache) Put(ctx context.Context, hash string, e Entry) error {
	b, err := json.Marshal(e)
	if err != nil {
		return err
	}
	var last error
	for i := 0; i < 3; i++ {
		rctx, cancel := context.WithTimeout(ctx, time.Second)
		last = c.rdb.Set(rctx, key(hash), b, TTL).Err()
		cancel()
		if last == nil {
			return nil
		}
		time.Sleep(50 * time.Millisecond)
	}
	return errors.Join(errors.New("redis key cache update failed"), last)
}

// PutChanged is Put for a change that can be overtaken by a revocation. It reads
// the row again afterwards, so an older write can't leave a revoked key working.
func (c *Cache) PutChanged(ctx context.Context, row db.ApiKey) error {
	for i := 0; i < 5; i++ {
		if err := c.Put(ctx, row.KeyHash, FromDB(row)); err != nil {
			return err
		}
		latest, err := c.q.GetAPIKeyByHash(ctx, row.KeyHash)
		if errors.Is(err, pgx.ErrNoRows) { // deleted with its route
			return c.Put(ctx, row.KeyHash, Entry{})
		}
		if err != nil {
			return err
		}
		if FromDB(latest) == FromDB(row) {
			return nil
		}
		row = latest
	}
	return errors.New("key keeps changing")
}
