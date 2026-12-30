-include .env
export

MIGRATIONS_DIR := $(CURDIR)/backend/internal/database/migrations
MIGRATE_IMAGE  := migrate/migrate:v4.18.1
MIGRATE        := docker run --rm --network tooki -v $(MIGRATIONS_DIR):/migrations $(MIGRATE_IMAGE) -path=/migrations -database "$(DATABASE_URL)"

.PHONY: setup setup-prod backup restore alert-test loadtest test-all up demo down migrate-up migrate-down migrate-version migrate-create test lint dev

# Creates .env with a fresh encryption key. Never overwrites an existing one.
setup:
	@test ! -e .env || (echo ".env already exists, leaving it alone"; exit 1)
	@umask 077; sed "s|^ENCRYPTION_KEY=.*|ENCRYPTION_KEY=$$(openssl rand -base64 32)|" .env.example > .env
	@echo "Wrote .env. Next: make up"

# For a public server: make setup-prod domain=tooki.example.com api=api.example.com
setup-prod:
	@sh scripts/setup-prod.sh "$(domain)" "$(api)"

# Writes backups/tooki-<time>.dump
backup:
	docker compose run --rm -T backup once

# make restore file=backups/tooki-<time>.dump
restore:
	@sh scripts/restore.sh "$(file)"

# Sends a test message to ALERT_WEBHOOK_URL.
alert-test:
	@docker compose exec -T gateway /gateway alert-test

# Measures a throwaway copy of Tooki for about a minute and a half. Run it when the machine is otherwise idle.
loadtest:
	docker compose -f deploy/loadtest.yml build -q
	docker compose -f deploy/loadtest.yml run --rm -T loadtest; s=$$?; docker compose -f deploy/loadtest.yml down -v; exit $$s

up:
	docker compose up --build -d

# Same, plus a practice backend at http://demo:8080/anything
demo:
	docker compose --profile demo up --build -d

down:
	docker compose --profile demo down

# "make up" already applies migrations. These are for working on them.
migrate-up:
	$(MIGRATE) up

# Reverts ALL migrations and deletes every workspace, route and key.
migrate-down:
	$(MIGRATE) down -all

migrate-version:
	$(MIGRATE) version

migrate-create:
	@test -n "$(name)" || (echo "usage: make migrate-create name=add_something"; exit 1)
	docker run --rm --user $$(id -u):$$(id -g) -v $(MIGRATIONS_DIR):/migrations $(MIGRATE_IMAGE) create -ext sql -dir /migrations -seq -digits 6 $(name)

# Tests that need PostgreSQL and Redis are skipped unless TEST_DATABASE_URL and TEST_REDIS_URL are set.
test: frontend/node_modules
	cd backend && go vet ./... && go test ./...
	cd frontend && npm test

# Every test, against a throwaway database next to your own. Needs "make up".
test-all: frontend/node_modules
	docker compose exec -T postgres psql -q -U $(POSTGRES_USER) -d postgres -c 'DROP DATABASE IF EXISTS tooki_test' -c 'CREATE DATABASE tooki_test'
	cat $(MIGRATIONS_DIR)/*.up.sql | docker compose exec -T postgres psql -q -v ON_ERROR_STOP=1 -U $(POSTGRES_USER) -d tooki_test
	cd backend && go vet ./... && \
	  TEST_DATABASE_URL="postgres://$(POSTGRES_USER):$(POSTGRES_PASSWORD)@localhost:$(HOST_POSTGRES_PORT)/tooki_test?sslmode=disable" \
	  TEST_REDIS_URL="redis://localhost:$(HOST_REDIS_PORT)/9" go test -race -p 1 ./...
	cd frontend && npm test

frontend/node_modules:
	cd frontend && npm ci

lint: frontend/node_modules
	cd frontend && npm run lint && npx tsc -b

# Dashboard with live reload on http://localhost:5173, against the running gateway.
dev:
	cd frontend && npm install && npm run dev
