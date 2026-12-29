-include .env
export

MIGRATIONS_DIR := $(CURDIR)/backend/internal/database/migrations
MIGRATE_IMAGE  := migrate/migrate:v4.18.1
MIGRATE        := docker run --rm --network tooki -v $(MIGRATIONS_DIR):/migrations $(MIGRATE_IMAGE) -path=/migrations -database "$(DATABASE_URL)"

.PHONY: setup up demo down migrate-up migrate-down migrate-version migrate-create test lint dev

# Creates .env with a fresh encryption key. Never overwrites an existing one.
setup:
	@test ! -e .env || (echo ".env already exists, leaving it alone"; exit 1)
	@sed "s|^ENCRYPTION_KEY=.*|ENCRYPTION_KEY=$$(openssl rand -base64 32)|" .env.example > .env
	@echo "Wrote .env. Next: make up"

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
test:
	cd backend && go vet ./... && go test ./...
	cd frontend && npm test

lint:
	cd frontend && npm run lint && npx tsc -b

# Dashboard with live reload on http://localhost:5173, against the running gateway.
dev:
	cd frontend && npm install && npm run dev
