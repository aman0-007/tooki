#!/bin/sh
# Writes .env for a public server. Usage: scripts/setup-prod.sh dashboard.example.com api.example.com
set -eu
cd "$(dirname "$0")/.."
umask 077
[ ! -e .env ] || { echo ".env already exists, leaving it alone"; exit 1; }
[ $# -eq 2 ] && [ -n "$1" ] && [ -n "$2" ] || { echo "usage: make setup-prod domain=tooki.example.com api=api.example.com"; exit 1; }
[ "$1" != "$2" ] || { echo "The dashboard and the API need two different names."; exit 1; }
for d in "$1" "$2"; do
  case "$d" in *[!a-z0-9.-]* | .* | *. | -*) echo "$d: give just the name, in lowercase, such as tooki.example.com"; exit 1 ;; esac
done
password=$(openssl rand -hex 24)
key=$(openssl rand -base64 32)
sed -e "s|^ENCRYPTION_KEY=.*|ENCRYPTION_KEY=$key|" \
  -e "s|tooki_dev_password|$password|g" \
  -e "s|^VITE_GATEWAY_URL=.*|VITE_GATEWAY_URL=https://$2|" \
  -e "s|^ALLOWED_ORIGINS=.*|ALLOWED_ORIGINS=|" \
  -e "s|^UPSTREAM_ALLOW_CIDRS=.*|UPSTREAM_ALLOW_CIDRS=|" \
  -e "s|^DOMAIN=.*|DOMAIN=$1|" -e "s|^API_DOMAIN=.*|API_DOMAIN=$2|" \
  -e "s|^#COMPOSE_FILE=|COMPOSE_FILE=|" .env.example > .env
cat <<T
Wrote .env with a new database password and encryption key.
Keep a copy of it somewhere else: backups don't contain the encryption key.

1. Point $1 and $2 at this server, and open ports 80 and 443.
2. Optional: put a Slack, Discord or ntfy address in ALERT_WEBHOOK_URL.
3. make up
4. Open https://$1 and sign up right away. The first person gets the workspace.
T
