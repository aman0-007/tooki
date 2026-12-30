<p align="center">
  <a href="https://aman0-007.github.io/tooki/"><img src="docs/brand/icon.svg" alt="Tooki logo: a white cockatoo whose beak is a keyhole" width="128"></a>
</p>

<h1 align="center">Tooki</h1>

<p align="center">
  <strong>The API gateway with a bird on the door.</strong><br>
  Put it in front of your API. It checks every key, slows down the pushy ones and tells you who came.
</p>

<p align="center">
  <a href="https://github.com/aman0-007/tooki/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/aman0-007/tooki/ci.yml?branch=main&style=flat-square&label=tests" alt="Test status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/aman0-007/tooki?style=flat-square&color=8edac9" alt="MIT license"></a>
  <a href="https://github.com/aman0-007/tooki/stargazers"><img src="https://img.shields.io/github/stars/aman0-007/tooki?style=flat-square&color=ffd034" alt="GitHub stars"></a>
  <a href="https://github.com/aman0-007/tooki/issues"><img src="https://img.shields.io/github/issues/aman0-007/tooki?style=flat-square&color=e23d2e" alt="Open issues"></a>
  <a href="https://github.com/aman0-007/tooki/commits/main"><img src="https://img.shields.io/github/last-commit/aman0-007/tooki?style=flat-square&color=3b0f1e" alt="Last commit"></a>
</p>

<p align="center">
  <a href="https://go.dev"><img src="https://img.shields.io/badge/Go-1.26-00add8?style=flat-square&logo=go&logoColor=white" alt="Go 1.26"></a>
  <a href="https://www.postgresql.org"><img src="https://img.shields.io/badge/PostgreSQL-16-4169e1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL 16"></a>
  <a href="https://redis.io"><img src="https://img.shields.io/badge/Redis-7-e23d2e?style=flat-square&logo=redis&logoColor=white" alt="Redis 7"></a>
  <a href="https://react.dev"><img src="https://img.shields.io/badge/React-19-3b0f1e?style=flat-square&logo=react&logoColor=61dafb" alt="React 19"></a>
  <a href="https://www.typescriptlang.org"><img src="https://img.shields.io/badge/TypeScript-5.9-3178c6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.9"></a>
  <a href="https://docs.docker.com/compose/"><img src="https://img.shields.io/badge/Docker-Compose-2496ed?style=flat-square&logo=docker&logoColor=white" alt="Docker Compose"></a>
</p>

<p align="center">
  <a href="https://aman0-007.github.io/tooki/"><strong>🐦 Knock on the demo</strong></a>
  &nbsp;·&nbsp;
  <a href="#open-your-first-door"><strong>🚪 Open your first door</strong></a>
  &nbsp;·&nbsp;
  <a href="docs/openapi.yaml"><strong>📖 API reference</strong></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/aman0-007/tooki/issues/new"><strong>🐞 Report a bug</strong></a>
</p>

<p align="center">
  <img src="docs/images/banner.png" alt="Six coloured doors, each with a cockatoo behind it. One has its crest up." width="100%">
</p>

Tooki is the name of the cockatoo in the logo. Cockatoos are the parrots that are famously good with
latches, and they put their crest up when something is wrong. So does this one.

## Who's knocking?

<p align="center">
  <img src="docs/images/knock.gif" alt="On the landing page, callers knock with no key, a good key and too often, and the bird lets them in or turns them away" width="100%">
</p>

<table>
  <tr>
    <td width="74%"><img src="docs/images/lookout.png" alt="Lookout: requests let in and turned away over the last day, with a chart"></td>
    <td width="26%"><img src="docs/images/phone-lookout.png" alt="Lookout on a phone"></td>
  </tr>
  <tr>
    <td align="center"><strong>Lookout: who came, who got in</strong></td>
    <td align="center"><strong>On your phone</strong></td>
  </tr>
</table>

<details>
<summary><strong>See more screens</strong></summary>
<br>
<p align="center">
  <img src="docs/images/doors.png" alt="Doors: one arch per route, the tripped one has its crest up" width="49%">
  <img src="docs/images/log.png" alt="Live log of requests" width="49%">
</p>
<p align="center">
  <img src="docs/images/try.png" alt="Try it: send a request and read the answer" width="49%">
  <img src="docs/images/lookout-dark.png" alt="Lookout in the dark theme" width="49%">
</p>
</details>

## Contents

[Open your first door](#open-your-first-door) · [Features](#features) · [How it works](#how-it-works) · [Go public](#go-public) · [Good to know](#good-to-know) · [Settings](#settings) · [Commands](#commands) · [Work on it](#work-on-it) · [When something goes wrong](#when-something-goes-wrong) · [Project layout](#project-layout) · [Upgrading](#upgrading-from-gateway-x) · [Contributing](#contributing) · [License](#license)

## Open your first door

You need Docker with Compose, and `make` and `openssl`.

```bash
git clone https://github.com/aman0-007/tooki.git
cd tooki
make setup   # writes .env with a fresh encryption key
make demo    # starts everything, plus a small backend to practise on
```

1. Open <http://localhost:3000> and create a workspace. Its name becomes the first part of every address.
2. Make a **door**: path `/test`, backend `http://demo:8080/anything`.
3. Make a **key** for it. You see it once, so copy it.
4. Knock:

```bash
curl http://localhost:8080/your-workspace/test -H "X-API-Key: tki_live_..."
```

The request shows up in **Live log** right away. Use `make up` when you don't need the practice backend, and `make down` to stop. Your data stays.

**To use a backend on your own machine**, Tooki has to reach out of its container, and you have to allow that one address:

| | Backend URL of the door | In `.env`, then `make up` |
| --- | --- | --- |
| Linux | `http://172.17.0.1:3001` | `UPSTREAM_ALLOW_CIDRS=172.28.0.10/32,172.17.0.1/32` |
| Docker Desktop | `http://host.docker.internal:3001` | `UPSTREAM_ALLOW_CIDRS=172.28.0.10/32,192.168.65.254/32` |

Your backend must listen on `0.0.0.0`, not only on `localhost`. If your Docker uses another address, this prints it:
`docker run --rm --add-host=h:host-gateway alpine getent hosts h`

To put Tooki on the internet, see [Go public](#go-public).

A few words you will meet: a **door** is a route, a **knock** is a request, and a door is **tripped** when its backend keeps failing.

## Features

- **Keys** per route. Only a hash is stored, and a revoked key stops working straight away
- **Key expiry**: give a key a last day. To replace one calmly, make a new key and let the old one run out
- **Rate limits** over a sliding minute, per route or per key, counted in Redis so instances share them
- **Cache** for `GET` answers, and one request to the backend when many ask for the same thing at once
- **Circuit breaker** that stops calling a failing backend, then lets a few requests test it
- **Shield** against floods, key guessing and too many connections from one address
- **Live log** and charts: status, time taken, address, cached or not. Query strings are never stored.
  Requests are kept for 30 days (`LOG_RETENTION_DAYS`) and counts for 90
- **Alerts** in Slack, Discord or ntfy when a backend, a database or the gateway fails, and when it works again
- **Try it** page to send a request, or twenty, and copy it as `curl`
- **Backend secret**: each route adds its own `X-Gateway-Secret`, so your backend can refuse everyone else
- Light and dark, on a desktop or a phone, with a keyboard or a screen reader

## How it works

Every request passes the same latches, in this order. The first one that says no ends it.

```mermaid
flowchart LR
    C[Caller] --> S{Shield}
    S -->|flooding| X1[429]
    S --> K{Key}
    K -->|missing or wrong| X2[401 / 403]
    K --> R{Rate limit}
    R -->|too fast| X3[429]
    R --> M{Cache}
    M -->|known answer| C2[Answer]
    M --> B{Breaker}
    B -->|tripped| X4[503]
    B --> U[Your backend] --> C2
```

One Go program listens on two ports:

| Port | What it is | Who should reach it |
| --- | --- | --- |
| `8080` | **Data plane**: your API, behind the latches | Your callers |
| `8081` | **Control plane**: the REST API behind the dashboard, `/docs` and `/healthz` | You |
| `3000` | **Dashboard**: nginx with the web app, passing `/api` on to the control plane | You |

PostgreSQL keeps workspaces, doors, hashed keys, logs and per-minute counts. Redis keeps what is
short-lived: rate limits, cached answers and sessions.

**If Redis goes down**, keys are checked against PostgreSQL, limits are counted in memory and the
cache is skipped. **If both go down**, requests get a `503`. Nobody is let in unchecked.

## Go public

You need:

- a server with `git`, `make`, `openssl`, and Docker with Compose 2.24 or newer
- ports 80 and 443 open to the internet
- two names whose DNS points at the server: one for the dashboard, one for your callers

```bash
git clone https://github.com/aman0-007/tooki.git
cd tooki
make setup-prod domain=tooki.example.com api=api.example.com
make up
```

Then open `https://tooki.example.com` and sign up right away: the first person gets the workspace.

- **HTTPS** comes from [Caddy](https://caddyserver.com), which gets and renews the certificates. Only ports 80 and 443 are open.
- **Safe settings:** the setup makes its own database password and encryption key. Tooki won't start with the example password.
- **Backups** are made once a day into `backups/` and kept for 14 days. Copy them to another machine, along with `.env`:
  a backup has no encryption key in it, and it can't help if the whole server is gone. The log of single requests is left out.
- **Disk space:** a million requests take about 350 MB of log. If you get many, lower `LOG_RETENTION_DAYS`.
- **Settings** are in `.env`. Run `make up` after a change. Everything starts again by itself after a reboot.
- **Updates:** `make backup`, `git pull`, `make up`. The database is brought up to date by itself.
- **A backend on a private address**, such as another machine in your network, has to be listed in `UPSTREAM_ALLOW_CIDRS`.

### Alerts

Put a webhook address from Slack, Discord, Mattermost or [ntfy.sh](https://ntfy.sh) in `ALERT_WEBHOOK_URL`, run `make up`, and try it with `make alert-test`.
You hear when a door trips, the gateway or a database is down, or a day passes without a backup, and when things work again.

If the whole server is down it can't tell you. For that, let an outside uptime checker look at `https://tooki.example.com/healthz`.

### Restore

```bash
make restore file=backups/tooki-20270131-030000.dump
```

A broken file changes nothing, and the data from before stays in the database under another name. Everybody is logged out.
Keys you revoked after that backup work again, so revoke them once more. On a new server, put your old `.env` and `backups/` there first, then run `make up` before the restore.

### From your own machine to a server

1. On your machine: `make backup`.
2. On the server: `make setup-prod`, then replace `ENCRYPTION_KEY` in its `.env` with the one from your machine.
3. Copy the backup into `backups/` on the server, run `make up`, then `make restore`.

### How much it handles

`make loadtest` measures a throwaway copy on your own machine. [These are the results from ours](docs/LOADTEST.md).

## Good to know

- `make setup` is for your own machine: every port is open on `127.0.0.1` only. If you put your own proxy in front instead of
  using the setup above, add its address to `TRUSTED_PROXIES`, or every caller will seem to come from the same place.
- The session cookie needs HTTPS or `localhost`. Safari refuses it on plain `http://localhost`; set `COOKIE_SECURE=false` while trying it there.
- Doors can't point at private addresses unless you list them in `UPSTREAM_ALLOW_CIDRS`.
- Keep `ENCRYPTION_KEY` safe. Without it the stored backend secrets can't be read.
- The live log and the breaker belong to one instance. With several, each shows and trips its own.
- Latency percentiles are estimates from buckets, and the dashboard says so.
- The first person to sign up gets in, then signups close. Set `SIGNUPS=open` to let others make a workspace of their own;
  they can't see each other's. An older `.env` without this setting stays open.
- Changing your password logs out every other browser. There is no "forgot password" page; see [below](#when-something-goes-wrong).

## Settings

Everything is in [`.env.example`](.env.example), with a comment on each. The ones you may want to change:

| Setting | Default | What it does |
| --- | --- | --- |
| `VITE_GATEWAY_URL` | `http://localhost:8080` | Address the dashboard shows for your API. Run `make up` again after changing it |
| `SIGNUPS` | `first` | Who may create a workspace: `first`, `open` or `closed` |
| `ALERT_WEBHOOK_URL` | empty | Where to send alerts. Empty means off |
| `LOG_RETENTION_DAYS` | `30` | How long single requests stay in the log |
| `BACKUP_KEEP_DAYS` | `14` | How long daily backups are kept |
| `TRUSTED_PROXIES` | empty | Proxies whose `X-Forwarded-For` is believed |
| `UPSTREAM_ALLOW_CIDRS` | the practice backend | Private addresses a door may point at |
| `BREAKER_FAILURE_RATIO` | `0.5` | Share of failures that trips a door |
| `BREAKER_OPEN_DURATION` | `30s` | How long a tripped door waits before testing |
| `SHIELD_BURST_LIMIT` | `500` in 10 s | Requests from one address before it is blocked for a minute |
| `MAX_BODY_BYTES` | `2097152` | Largest request body |
| `HOST_*_PORT` | `8080`, `8081`, `3000`… | Ports on your machine |

## Commands

| Command | What it does |
| --- | --- |
| `make setup` | Writes `.env` for your own machine |
| `make setup-prod domain=… api=…` | Writes `.env` for a public server |
| `make up` | Builds and starts everything. Also after changing `.env` or updating |
| `make demo` | The same, plus a practice backend |
| `make down` | Stops everything and keeps your data |
| `make backup` | Makes a backup in `backups/` now |
| `make restore file=…` | Puts a backup back |
| `make alert-test` | Sends a test alert |
| `make loadtest` | Measures a throwaway copy |
| `make dev` | Dashboard with live reload |
| `make lint`, `make test`, `make test-all` | Checks; see [Work on it](#work-on-it) |
| `make migrate-create name=…` | New files for a database change |
| `make migrate-up`, `make migrate-version` | Apply database changes by hand, or show where you are |
| `make migrate-down` | **Deletes all data.** Takes every database change back |

## Work on it

You need Go 1.26.12 or newer and Node.js 22 as well as Docker.

```bash
make setup   # once
make up      # gateway, database, Redis and dashboard
make dev     # dashboard with live reload on http://localhost:5173
```

- **Dashboard:** changes show up on port 5173 as you save.
- **Gateway:** run `make up` again after changing Go code. It rebuilds what changed.
- **Database:** `make migrate-create name=add_something` makes two empty files to fill in. `make up` applies them.
  After changing a query in `backend/internal/database/queries`, run [`sqlc generate`](https://sqlc.dev) in `backend/`.
- **API:** it is described in [`docs/openapi.yaml`](docs/openapi.yaml). After changing it, run `npm run gen:api` in `frontend/`.
  You can read it at <http://localhost:3000/docs>.

### Tests

| | What it checks |
| --- | --- |
| `make lint` | Code style and types of the dashboard |
| `make test` | Everything that needs no database. The rest is skipped |
| `make test-all` | Everything, in a throwaway database next to your own. Needs `make up` |
| `bash scripts/test-prod.sh` | The production setup on `https://localhost`: alerts, backup, restore. Only in a fresh clone, with nothing else on ports 80 and 443 |


Every push and pull request runs all of them ([`ci.yml`](.github/workflows/ci.yml)).

The [website](https://aman0-007.github.io/tooki/) is the landing page on its own, published by [`pages.yml`](.github/workflows/pages.yml).
Build it with `npm run build:site`. There is no server behind it, so it links here instead of to a login.

## When something goes wrong

First look at `docker compose ps` and `docker compose logs gateway`.

| What you see | What to do |
| --- | --- |
| `Not starting: the database still has the example password` | Set your own in `POSTGRES_PASSWORD` and in `DATABASE_URL`. `make setup-prod` does it for you |
| `password authentication failed` | The database keeps the password from its first start. Put the old one back in `.env` |
| `port is already allocated` | Change the matching `HOST_*_PORT` in `.env`. In production, stop what uses port 80 or 443 |
| The public page has no valid certificate | Both names must point at the server, with ports 80 and 443 open. See `docker compose logs caddy` |
| You can't create a door to a private address | List it in `UPSTREAM_ALLOW_CIDRS` |
| Callers get `401` | The key is missing, wrong, revoked or expired |
| Callers get `429` | They are over the limit of the door or key, or the shield stopped them. `Retry-After` says how long |
| Callers get `503` and the door is tripped | Your backend keeps failing. Fix it, and the door opens again by itself |
| You log in and land on the login page again | The cookie needs HTTPS or `localhost` |

<details>
<summary>You forgot your password</summary>

Whoever runs the server can set a new one, by borrowing it from a second workspace:

1. Set `SIGNUPS=open` in `.env` and run `make up`.
2. Sign up again with another email, such as `new@example.com`, and the password you want.
3. Copy that password to your account and delete the second one:

   ```bash
   docker compose exec postgres sh -c 'psql -U "$POSTGRES_USER" "$POSTGRES_DB"'
   ```
   ```sql
   UPDATE users SET session_epoch = session_epoch + 1,
     password_hash = (SELECT password_hash FROM users WHERE email = 'new@example.com')
   WHERE email = 'you@example.com';
   DELETE FROM users WHERE email = 'new@example.com';
   ```
4. Set `SIGNUPS=first` again and run `make up`.

</details>

## Project layout

| Path | What is there |
| --- | --- |
| `backend/cmd/gateway` | The program that starts both ports |
| `backend/internal` | One package per job: `keycache`, `ratelimit`, `cache`, `resilience`, `shield`, `proxy`, `api`… |
| `backend/internal/database` | Migrations and SQL queries |
| `frontend/src` | The dashboard: `pages`, `components`, `lib` |
| `deploy` | nginx, Caddy, backup and load test setup |
| `backend/cmd/loadtest` | The load test |
| `scripts` | Production setup, restore and the production test |
| `docs` | [Specification](docs/SPEC.md), [design rules](docs/DESIGN.md), [security review](docs/REVIEW.md), [load test](docs/LOADTEST.md), brand files |

## Upgrading from Gateway X

Tooki used to be called Gateway X. Stop the old version **before** you pull, with `docker compose down`.
If you already pulled, run `docker compose down --remove-orphans` and `docker network rm gwx`. The old network
uses the same addresses, so the new one can't start next to it. Your data is not touched.

- Old `gwx_live_` keys keep working. New ones start with `tki_live_`.
- Everyone has to log in once more, because the cookie has a new name.
- Your `.env` stays as it is. Keep your old `POSTGRES_USER`, `POSTGRES_DB` and `ENCRYPTION_KEY`.
- Compose names its volumes after the folder. If you rename the folder, set `COMPOSE_PROJECT_NAME` to the old name to keep your data.

## Contributing

Found a bug or have an idea? [Open an issue](https://github.com/aman0-007/tooki/issues/new). For a pull request,
please run `make lint` and `make test` first, and read the [design rules](docs/DESIGN.md) before changing the look.

## License

[MIT](LICENSE). The bird and logo are original to this project. The fonts, Dela Gothic One, Hanken Grotesk and
Spline Sans Mono, are under the [SIL Open Font License](https://openfontlicense.org).
