-- name: CreateAPIKey :one
INSERT INTO api_keys (user_id, route_id, name, key_prefix, key_hash, rate_limit_rpm, expires_at)
VALUES ($1, $2, $3, $4, $5, $6, $7)
RETURNING *;

-- name: ListAPIKeysByRoute :many
SELECT * FROM api_keys WHERE route_id = $1 AND user_id = $2 ORDER BY created_at, id;

-- name: CountActiveKeysByRoute :one
SELECT COUNT(*)::bigint FROM api_keys WHERE route_id = $1 AND NOT is_revoked AND (expires_at IS NULL OR expires_at > NOW());

-- name: RevokeAPIKey :one
UPDATE api_keys SET is_revoked = TRUE WHERE id = $1 AND user_id = $2 RETURNING *;

-- name: SetAPIKeyExpiry :one
-- Only for keys that still work: a revoked or expired key can't be brought back.
UPDATE api_keys SET expires_at = $3
WHERE id = $1 AND user_id = $2 AND NOT is_revoked AND (expires_at IS NULL OR expires_at > NOW())
RETURNING *;

-- name: GetAPIKeyByHash :one
SELECT * FROM api_keys WHERE key_hash = $1;

-- name: TouchAPIKeys :exec
UPDATE api_keys k SET last_used_at = t.ts
FROM (SELECT unnest(@ids::uuid[]) AS id, unnest(@times::timestamptz[]) AS ts) t
WHERE k.id = t.id AND (k.last_used_at IS NULL OR k.last_used_at < t.ts);
