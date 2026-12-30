#!/bin/sh
# Runs inside the backup container.
#   once             make a backup
#   loop             make one a day
#   restore <file>   put a backup back. The current data stays, under another name.
set -eu
umask 077
dir=/backups
keep=${BACKUP_KEEP_DAYS:-14}
export PGHOST=postgres PGUSER="$POSTGRES_USER" PGPASSWORD="$POSTGRES_PASSWORD"
say() { echo "$(date -u +%FT%TZ) $*"; }

once() {
  name=tooki-$(date -u +%Y%m%d-%H%M%S).dump
  part=$dir/.$name.part
  # Written under another name first, so a half-finished file never looks like a backup.
  # The log of single requests stays out: it can be huge, and it is only kept for a while anyway.
  if pg_dump -Fc --exclude-table-data=request_logs -f "$part" "$POSTGRES_DB" && pg_restore -l "$part" >/dev/null && mv "$part" "$dir/$name"; then
    say "backup made: backups/$name ($(du -h "$dir/$name" | cut -f1))"
    find "$dir" -name 'tooki-*.dump' -mtime "+$keep" -delete
  else
    rm -f "$part"
    say "BACKUP FAILED"
    return 1
  fi
}

restore() {
  file=$dir/$(basename "$1")
  [ -f "$file" ] || { say "no such file: backups/$(basename "$1")"; exit 1; }
  new=${POSTGRES_DB}_restoring
  old=${POSTGRES_DB}_before_$(date -u +%Y%m%d%H%M%S)
  sql() { psql -q -v ON_ERROR_STOP=1 "$@"; }
  sql -d postgres -c "DROP DATABASE IF EXISTS \"$new\"" -c "CREATE DATABASE \"$new\""
  # Into a new database first: if anything is wrong with the file, the current data is untouched.
  if ! pg_restore --exit-on-error --no-owner -d "$new" "$file" || ! sql -d "$new" -c 'SELECT count(*) FROM users' >/dev/null; then
    sql -d postgres -c "DROP DATABASE IF EXISTS \"$new\""
    say "RESTORE FAILED. Nothing was changed."
    exit 1
  fi
  sql -d postgres >/dev/null <<SQL
SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$POSTGRES_DB';
BEGIN;
ALTER DATABASE "$POSTGRES_DB" RENAME TO "$old";
ALTER DATABASE "$new" RENAME TO "$POSTGRES_DB";
COMMIT;
SQL
  say "restored backups/$(basename "$file"). The data from before is still there as database $old."
}

case "${1:-}" in
  once) once ;;
  restore) restore "$2" ;;
  loop)
    trap 'exit 0' TERM INT
    chmod 755 "$dir" # the watcher may list it; the files stay private
    while :; do
      # Also right for a server that was off for a while.
      if [ -z "$(find "$dir" -name 'tooki-*.dump' -mmin -1439)" ]; then
        once || true # tried again in five minutes; the watcher reports it if that goes on
      fi
      sleep 300 & wait $!
    done ;;
  *) echo "usage: once | loop | restore <file>"; exit 2 ;;
esac
