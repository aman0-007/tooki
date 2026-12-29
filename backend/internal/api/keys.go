package api

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"tooki/internal/database/db"
	"tooki/internal/httpx"
	"tooki/internal/keycache"
)

const (
	keyPrefixLen = 12 // the prefix + 3 random chars, shown in the dashboard
	maxKeyName   = 100
	maxKeys      = 100 // active keys per route
)

type keyResp struct {
	ID           string     `json:"id"`
	RouteID      string     `json:"route_id"`
	Name         string     `json:"name"`
	KeyPrefix    string     `json:"key_prefix"`
	RateLimitRPM *int32     `json:"rate_limit_rpm"`
	IsRevoked    bool       `json:"is_revoked"`
	LastUsedAt   *time.Time `json:"last_used_at"`
	CreatedAt    time.Time  `json:"created_at"`
	ExpiresAt    *time.Time `json:"expires_at"`    // null = never
	Key          string     `json:"key,omitempty"` // raw key, only on create
}

func toKeyResp(k db.ApiKey) keyResp {
	r := keyResp{
		ID: uuid.UUID(k.ID.Bytes).String(), RouteID: uuid.UUID(k.RouteID.Bytes).String(), Name: k.Name,
		KeyPrefix: k.KeyPrefix, IsRevoked: k.IsRevoked, CreatedAt: k.CreatedAt.Time,
	}
	if k.RateLimitRpm.Valid {
		v := k.RateLimitRpm.Int32
		r.RateLimitRPM = &v
	}
	if k.LastUsedAt.Valid {
		t := k.LastUsedAt.Time
		r.LastUsedAt = &t
	}
	if k.ExpiresAt.Valid {
		t := k.ExpiresAt.Time
		r.ExpiresAt = &t
	}
	return r
}

type keyIn struct {
	Name         string     `json:"name"`
	RateLimitRPM *int32     `json:"rate_limit_rpm"`
	ExpiresAt    *time.Time `json:"expires_at"`
}

// expiry checks an end date. nil means the key never expires.
func expiry(w http.ResponseWriter, t *time.Time) (pgtype.Timestamptz, bool) {
	if t == nil {
		return pgtype.Timestamptz{}, true
	}
	if now := time.Now(); !t.After(now) || t.After(now.AddDate(10, 0, 1)) {
		httpx.Error(w, http.StatusBadRequest, "expires_at must be in the future, at most 10 years from now")
		return pgtype.Timestamptz{}, false
	}
	return pgtype.Timestamptz{Time: *t, Valid: true}, true
}

// newRawKey returns tki_live_<256 random bits, base64url>.
func newRawKey() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return keycache.Prefix + base64.RawURLEncoding.EncodeToString(b), nil
}

func (s *Server) createKey(w http.ResponseWriter, r *http.Request) {
	route, ok := s.ownedRoute(w, r)
	if !ok {
		return
	}
	var in keyIn
	if !decode(w, r, &in) {
		return
	}
	name := strings.TrimSpace(in.Name)
	if name == "" || utf8.RuneCountInString(name) > maxKeyName {
		httpx.Error(w, http.StatusBadRequest, "name is required (max 100 characters)")
		return
	}
	p := db.CreateAPIKeyParams{UserID: route.UserID, RouteID: route.ID, Name: name}
	if in.RateLimitRPM != nil {
		if *in.RateLimitRPM < 1 || *in.RateLimitRPM > 1000000 {
			httpx.Error(w, http.StatusBadRequest, "rate_limit_rpm must be between 1 and 1000000")
			return
		}
		p.RateLimitRpm = pgtype.Int4{Int32: *in.RateLimitRPM, Valid: true}
	}
	if p.ExpiresAt, ok = expiry(w, in.ExpiresAt); !ok {
		return
	}
	if n, err := s.q.CountActiveKeysByRoute(r.Context(), route.ID); err != nil {
		s.dbError(w, r, err)
		return
	} else if n >= maxKeys {
		httpx.Error(w, http.StatusConflict, "this route already has 100 active keys; revoke one first")
		return
	}
	raw, err := newRawKey()
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "internal error")
		return
	}
	p.KeyPrefix, p.KeyHash = raw[:keyPrefixLen], keycache.Hash(raw)
	row, err := s.q.CreateAPIKey(r.Context(), p)
	if err != nil {
		s.dbError(w, r, err)
		return
	}
	resp := toKeyResp(row)
	resp.Key = raw // shown once; only the hash and prefix are stored
	httpx.JSON(w, http.StatusCreated, resp)
}

func (s *Server) listKeys(w http.ResponseWriter, r *http.Request) {
	route, ok := s.ownedRoute(w, r)
	if !ok {
		return
	}
	rows, err := s.q.ListAPIKeysByRoute(r.Context(), db.ListAPIKeysByRouteParams{RouteID: route.ID, UserID: route.UserID})
	if err != nil {
		httpx.Error(w, http.StatusServiceUnavailable, "service unavailable")
		return
	}
	out := make([]keyResp, 0, len(rows))
	for _, k := range rows {
		out = append(out, toKeyResp(k))
	}
	httpx.JSON(w, http.StatusOK, out)
}

// updateKey changes when a key stops working. Give an old key an end date while
// callers move to a new one, and nobody is locked out in between.
func (s *Server) updateKey(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chiParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusNotFound, "key not found")
		return
	}
	var in struct {
		ExpiresAt json.RawMessage `json:"expires_at"` // tells null (never) from missing
	}
	if !decode(w, r, &in) {
		return
	}
	if in.ExpiresAt == nil {
		httpx.Error(w, http.StatusBadRequest, "expires_at is required (a time, or null for never)")
		return
	}
	var at *time.Time
	if json.Unmarshal(in.ExpiresAt, &at) != nil {
		httpx.Error(w, http.StatusBadRequest, "expires_at must be a time such as 2027-01-31T00:00:00Z, or null")
		return
	}
	ts, ok := expiry(w, at)
	if !ok {
		return
	}
	row, err := s.q.SetAPIKeyExpiry(r.Context(), db.SetAPIKeyExpiryParams{
		ID: pgtype.UUID{Bytes: id, Valid: true}, UserID: userUUID(sessionFrom(r)), ExpiresAt: ts,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.Error(w, http.StatusNotFound, "key not found, or it is already revoked or expired")
		return
	}
	if err != nil {
		s.dbError(w, r, err)
		return
	}
	ctx := detach(r)
	defer ctx.cancel()
	if err := s.Keys.PutChanged(ctx.Context, row); err != nil {
		s.Log.Warn("key cache update failed; TTL will bound staleness", "request_id", reqID(r))
	}
	httpx.JSON(w, http.StatusOK, toKeyResp(row))
}

// revokeKey commits the revocation to PostgreSQL first, then overwrites the
// Redis entry with the revoked state.
func (s *Server) revokeKey(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chiParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusNotFound, "key not found")
		return
	}
	row, err := s.q.RevokeAPIKey(r.Context(), db.RevokeAPIKeyParams{
		ID: pgtype.UUID{Bytes: id, Valid: true}, UserID: userUUID(sessionFrom(r)),
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.Error(w, http.StatusNotFound, "key not found") // same answer for "not yours" and "missing"
		return
	}
	if err != nil {
		s.dbError(w, r, err)
		return
	}
	// Detached from the request so a client disconnect doesn't skip the update.
	ctx := detach(r)
	defer ctx.cancel()
	if err := s.Keys.Put(ctx.Context, row.KeyHash, keycache.FromDB(row)); err != nil {
		s.Log.Warn("key cache update failed; TTL will bound staleness", "request_id", reqID(r))
	}
	httpx.JSON(w, http.StatusOK, toKeyResp(row))
}
