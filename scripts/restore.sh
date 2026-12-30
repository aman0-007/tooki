#!/bin/sh
# Puts a backup back. Usage: scripts/restore.sh backups/tooki-....dump
set -eu
cd "$(dirname "$0")/.."
file=${1:-}
[ -n "$file" ] && [ -f "backups/$(basename "$file")" ] || { echo "usage: make restore file=backups/<name>.dump"; ls -1 backups/*.dump 2>/dev/null || echo "(no backups yet)"; exit 1; }
if [ "${YES:-}" != 1 ]; then
  printf 'Replace the current data with %s? Tooki stops for a moment and everybody is logged out. [y/N] ' "$(basename "$file")"
  read -r answer
  [ "$answer" = y ] || { echo "Nothing changed."; exit 1; }
fi
docker compose stop gateway
trap 'docker compose up -d --no-build' EXIT # also after a failure, with the old data
docker compose run --rm -T backup restore "$(basename "$file")"
docker compose run --rm -T migrate # the backup may be older than this version
# Cached keys and sessions belong to the old data.
docker compose exec -T redis redis-cli FLUSHALL >/dev/null
