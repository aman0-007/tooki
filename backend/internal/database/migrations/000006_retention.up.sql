-- The retention jobs delete by age across all tenants. Without these they scan
-- the whole table. Building them locks writes briefly on a large request_logs.
CREATE INDEX request_logs_created_at_idx ON request_logs (created_at);
CREATE INDEX route_stats_minute_bucket_idx ON route_stats_minute (bucket_start);
