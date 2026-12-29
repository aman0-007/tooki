-- NULL = the key never expires.
ALTER TABLE api_keys ADD COLUMN expires_at TIMESTAMPTZ;

-- Goes up when the password changes. Sessions remember the value they started
-- with, so every older one ends.
ALTER TABLE users ADD COLUMN session_epoch INT NOT NULL DEFAULT 0;
