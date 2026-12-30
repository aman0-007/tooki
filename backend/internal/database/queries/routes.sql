-- name: CreateRoute :one
INSERT INTO routes (user_id, path_prefix, target_url, upstream_secret_enc,
                    rate_limit_rpm, cache_ttl_sec, max_concurrent, timeout_ms, is_active)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
RETURNING *;

-- name: ListRoutesByUser :many
SELECT * FROM routes WHERE user_id = $1 ORDER BY created_at, id;

-- name: GetRouteByUser :one
SELECT * FROM routes WHERE id = $1 AND user_id = $2;

-- name: UpdateRoute :one
-- NULL keeps the stored value, so two people editing different fields don't undo each other.
UPDATE routes
SET path_prefix    = COALESCE(sqlc.narg(path_prefix), path_prefix),
    target_url     = COALESCE(sqlc.narg(target_url), target_url),
    rate_limit_rpm = COALESCE(sqlc.narg(rate_limit_rpm), rate_limit_rpm),
    cache_ttl_sec  = COALESCE(sqlc.narg(cache_ttl_sec), cache_ttl_sec),
    max_concurrent = COALESCE(sqlc.narg(max_concurrent), max_concurrent),
    timeout_ms     = COALESCE(sqlc.narg(timeout_ms), timeout_ms),
    is_active      = COALESCE(sqlc.narg(is_active), is_active)
WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id)
RETURNING *;

-- name: CountRoutes :one
SELECT COUNT(*)::bigint FROM routes WHERE user_id = $1;

-- name: DeleteRoute :execrows
DELETE FROM routes WHERE id = $1 AND user_id = $2;

-- name: ListActiveRoutesBySlug :many
SELECT r.* FROM routes r
JOIN users u ON u.id = r.user_id
WHERE u.workspace_slug = $1 AND r.is_active
ORDER BY r.path_prefix;

-- name: GetRouteAddress :one
SELECT u.workspace_slug, r.path_prefix FROM routes r
JOIN users u ON u.id = r.user_id
WHERE r.id = $1;
