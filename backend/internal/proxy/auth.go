package proxy

import (
	"context"
	"math"
	"net/http"
	"strconv"
	"time"

	"tooki/internal/httpx"
	"tooki/internal/keycache"
	"tooki/internal/logger"
	"tooki/internal/middleware"
	"tooki/internal/ratelimit"
	"tooki/internal/routecache"
	"tooki/internal/shield"
)

// KeySource resolves a key hash (Redis, then PostgreSQL).
type KeySource interface {
	Get(ctx context.Context, hash string) (keycache.Entry, error)
}

// Limiter is the sliding-window rate limiter.
type Limiter interface {
	Allow(ctx context.Context, routeID, keyHash string, limit int) ratelimit.Result
}

// authorize checks the API key and the rate limit for a matched route. It
// writes the response and returns false when the request must not proceed.
func (h *Handler) authorize(w http.ResponseWriter, r *http.Request, route routecache.Route, meta *logger.Meta) bool {
	meta.UserID, meta.RouteID, meta.PathPrefix = route.UserID, route.ID, route.PathPrefix
	raw := r.Header.Get("X-API-Key")
	if raw == "" {
		// Browsers send CORS preflights without the key. They are still refused,
		// but they are not somebody guessing keys, so they must not lead to a ban.
		if r.Method != http.MethodOptions || r.Header.Get("Access-Control-Request-Method") == "" {
			h.authFailed(r)
		}
		httpx.Error(w, http.StatusUnauthorized, "invalid or missing API key")
		return false
	}
	if !keycache.WellFormed(raw) {
		h.authFailed(r)
		httpx.Error(w, http.StatusUnauthorized, "invalid or missing API key")
		return false
	}
	hash := keycache.Hash(raw)
	scope := route.ID + "@" + strconv.Itoa(int(route.RateLimitRPM))
	// A key that was rate limited stays blocked in memory until its
	// Retry-After time, without asking Redis again.
	if wait, limit, blocked := h.opts.Shield.KeyBlocked(scope, hash); blocked {
		w.Header().Set("X-RateLimit-Limit", strconv.Itoa(limit))
		w.Header().Set("X-RateLimit-Remaining", "0")
		w.Header().Set("Retry-After", shield.RetrySecs(wait))
		httpx.Error(w, http.StatusTooManyRequests, "rate limit exceeded")
		return false
	}
	e, err := h.opts.Keys.Get(r.Context(), hash)
	if err != nil {
		if gone(w, r) {
			return false
		}
		// Redis had no answer and PostgreSQL failed: fail closed.
		h.opts.Log.Error("key lookup failed", "request_id", middleware.GetRequestID(r.Context()))
		httpx.Error(w, http.StatusServiceUnavailable, "service unavailable")
		return false
	}
	if !e.Found || e.Revoked {
		h.authFailed(r)
		httpx.Error(w, http.StatusUnauthorized, "invalid or missing API key")
		return false
	}
	if e.Expired(time.Now()) {
		// Whoever sends this once held the key, so it doesn't count as guessing
		// and can be told what is wrong.
		httpx.Error(w, http.StatusUnauthorized, "API key has expired")
		return false
	}
	meta.APIKeyID = e.ID
	if e.RouteID != route.ID {
		httpx.Error(w, http.StatusForbidden, "API key is not valid for this route")
		return false
	}
	limit := int(route.RateLimitRPM)
	if e.RateLimitRPM > 0 {
		limit = int(e.RateLimitRPM)
	}
	res := h.opts.Limiter.Allow(r.Context(), route.ID, hash, limit)
	if res.Canceled {
		w.WriteHeader(statusClientClosed)
		return false
	}
	w.Header().Set("X-RateLimit-Limit", strconv.Itoa(res.Limit))
	w.Header().Set("X-RateLimit-Remaining", strconv.Itoa(res.Remaining))
	if !res.Allowed {
		secs := int(math.Ceil(res.RetryAfter.Seconds()))
		if secs < 1 {
			secs = 1
		}
		w.Header().Set("Retry-After", strconv.Itoa(secs))
		h.opts.Shield.BlockKey(scope, hash, limit, res.RetryAfter)
		httpx.Error(w, http.StatusTooManyRequests, "rate limit exceeded")
		return false
	}
	return true
}

// authFailed feeds the per-IP failed-auth limit.
func (h *Handler) authFailed(r *http.Request) {
	if ip, ok := shield.IPFrom(r.Context()); ok {
		h.opts.Shield.AuthFailed(ip)
	}
}
