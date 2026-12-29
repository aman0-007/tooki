-- name: CreateUser :one
INSERT INTO users (email, workspace_slug, password_hash)
VALUES ($1, $2, $3)
RETURNING *;

-- name: GetUserByEmail :one
SELECT * FROM users WHERE email = $1;

-- name: GetUserByID :one
SELECT * FROM users WHERE id = $1;

-- name: UsersExist :one
SELECT EXISTS (SELECT 1 FROM users);

-- name: LockSignups :exec
-- One signup at a time, until the transaction ends. The number is arbitrary.
SELECT pg_advisory_xact_lock(7316201);

-- name: GetSessionEpoch :one
SELECT session_epoch FROM users WHERE id = $1;

-- name: ChangePassword :one
-- Matching the old hash makes two changes at once safe: the second finds no row.
UPDATE users SET password_hash = sqlc.arg(new_hash), session_epoch = session_epoch + 1
WHERE id = sqlc.arg(id) AND password_hash = sqlc.arg(old_hash)
RETURNING *;
