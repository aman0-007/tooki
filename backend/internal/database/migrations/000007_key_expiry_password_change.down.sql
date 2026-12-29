ALTER TABLE users DROP COLUMN session_epoch;
-- Without the column an expired key would work again.
UPDATE api_keys SET is_revoked = TRUE WHERE expires_at <= NOW();
ALTER TABLE api_keys DROP COLUMN expires_at;
