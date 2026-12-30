#!/usr/bin/env bash
# Starts the production setup on this machine under https://localhost and tries it out:
# HTTPS, refusing an unsafe password, alerts, backup and restore. CI runs it.
# It writes its own .env and deletes the data it made, so it wants a fresh checkout.
set -euo pipefail
cd "$(dirname "$0")/.."
[ ! -e .env ] && [ ! -e backups ] || { echo "Run this in a fresh checkout: .env or backups/ already exists."; exit 1; }
build=${BUILD---build}
tmp=$(mktemp -d)
cleanup() {
  s=$?
  [ $s = 0 ] || { docker compose ps -a; docker compose logs --tail 40; echo "--- alerts"; cat "$tmp/alerts" || true; }
  kill "$hook" 2>/dev/null || true
  docker compose --profile demo down -v >/dev/null 2>&1 || true
  docker run --rm -v "$PWD:/w" --entrypoint rm postgres:16-alpine -rf /w/backups # its files belong to root
  rm -rf .env "$tmp"
  exit $s
}
ok() { echo "ok   $*"; }
fail() { echo "FAIL $*"; exit 1; }
until_ok() { # seconds, name, command...
  local end=$((SECONDS + $1)) name=$2; shift 2
  until "$@" >/dev/null 2>&1; do [ $SECONDS -lt $end ] || fail "$name"; sleep 1; done
  ok "$name"
}
status() { curl -sk -o /dev/null -w '%{http_code}' "$@"; }
api() { # method path [json] -> body
  curl -sk --fail-with-body -b "$tmp/jar" -c "$tmp/jar" -X "$1" -H 'Content-Type: application/json' -H 'Origin: https://localhost' ${3:+-d "$3"} "https://localhost$2"
}
field() { python3 -c "import json,sys; print(json.load(sys.stdin)['$1'])"; }
told() { grep -q "$1" "$tmp/alerts"; }
call() { status --resolve api.localhost:443:127.0.0.1 -H "X-API-Key: $key" "https://api.localhost/acme/test/$1"; }
is() { [ "$(call "$1")" = "$2" ]; }

# Stands in for Slack.
touch "$tmp/alerts"
python3 - "$tmp/alerts" <<'P' &
import http.server, json, sys
class H(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        b = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        with open(sys.argv[1], "a") as f: f.write(b["text"] + "\n")
        self.send_response(200); self.end_headers()
    def log_message(self, *a): pass
http.server.HTTPServer(("0.0.0.0", 9099), H).serve_forever()
P
hook=$!
trap cleanup EXIT

make -s setup-prod domain=localhost api=api.localhost >/dev/null
sed -i -e 's|^UPSTREAM_ALLOW_CIDRS=.*|UPSTREAM_ALLOW_CIDRS=172.28.0.10/32|' -e 's|^BREAKER_OPEN_DURATION=.*|BREAKER_OPEN_DURATION=2s|' .env

cp .env "$tmp/env"
sed -i 's|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=tooki_dev_password|' .env
if docker compose up $build -d >"$tmp/out" 2>&1; then fail "started with the example password"; fi
[ -z "$(docker compose ps -q postgres)" ] || fail "PostgreSQL ran with the example password"
docker compose logs preflight | grep -q "example password" || { cat "$tmp/out"; fail "no explanation"; }
ok "refuses the example password"
cp "$tmp/env" .env
host=$(docker network inspect tooki -f '{{(index .IPAM.Config 0).Gateway}}') # this machine, seen from a container
sed -i "s|^ALERT_WEBHOOK_URL=.*|ALERT_WEBHOOK_URL=http://$host:9099/hook|" .env

docker compose --profile demo up $build -d --wait --wait-timeout 180 >"$tmp/out" 2>&1 || { cat "$tmp/out"; fail "start"; }
until_ok 60 "HTTPS dashboard" curl -fsk https://localhost/
[ "$(status http://localhost/)" = 308 ] || fail "http goes to https"
curl -skI https://localhost/ | grep -qi strict-transport || fail "HSTS"
[ "$(curl -sk https://localhost/healthz)" = ok ] || fail healthz
for p in 3000 5432 6379 8080 8081; do ! curl -s -m 2 "telnet://localhost:$p" </dev/null >/dev/null 2>&1 || fail "port $p is open"; done
ok "only ports 80 and 443 are open"

api POST /api/auth/signup '{"email":"a@example.com","password":"a parrot at the door","workspace_slug":"acme"}' >/dev/null
[ "$(status -X POST -H 'Origin: https://localhost' -H 'Content-Type: application/json' -d '{}' https://localhost/api/auth/signup)" = 403 ] || fail "second signup"
ok "signup, then closed"
door=$(api POST /api/routes '{"path_prefix":"/test","target_url":"http://demo:8080"}' | field id)
key=$(api POST "/api/routes/$door/keys" '{"name":"k"}' | field key)
is get 200 || fail "call through the API address"
api GET /api/logs/recent?limit=1 >/dev/null
ok "call with a key"

make -s alert-test >/dev/null
told "Alerts work" || fail "test alert"
ok "test alert"
for _ in 1 2 3 4 5 6; do call status/500 >/dev/null; done
until_ok 10 "alert: door tripped" told "/acme/test tripped"

until_ok 10 "first daily backup" sh -c 'ls backups/*.dump'
make -s backup >/dev/null
file=$(ls -t backups/*.dump | head -1)
api DELETE "/api/routes/$door" >/dev/null
until_ok 10 "door deleted" is get 404
YES=1 make -s restore "file=$file" >"$tmp/out" 2>&1 || { cat "$tmp/out"; fail restore; }
until_ok 60 "restore brings the door and its key back" is get 200
head -c 2000 /dev/urandom | docker compose run --rm -T --entrypoint sh backup -c 'cat > /backups/tooki-broken.dump'
if YES=1 make -s restore file=backups/tooki-broken.dump >"$tmp/out" 2>&1; then fail "a broken file was restored"; fi
until_ok 60 "a broken backup changes nothing" is get 200

docker compose stop redis >/dev/null 2>&1
is get 200 || fail "call while Redis is down"
until_ok 60 "alert: Redis down, while calls still work" told "Redis is down"
is get 200 || fail "call while Redis is down"
docker compose start redis >/dev/null 2>&1
until_ok 90 "alert: healthy again" told "healthy again"
docker compose stop gateway >/dev/null 2>&1
until_ok 90 "alert: gateway not answering" told "not answering"
echo "All fine."
