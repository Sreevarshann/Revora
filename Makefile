# Revora developer commands. Nothing here touches Snowflake unless you configure
# REVORA_SNOWFLAKE_* yourself; the fixture data source is labelled synthetic data.
.PHONY: setup backend backend-fixture web test test-backend test-web lint typecheck openapi record-fixtures openapi-drift check ossie-check build-web e2e dev demo acceptance screenshots

API_PORT ?= 8000
WEB_PORT ?= 3000

dev:                ## Whole stack (API + web) against Snowflake, one command; Ctrl-C stops both
	./scripts/dev.sh live

demo:               ## Whole stack against the labelled synthetic fixture (no Snowflake needed)
	./scripts/dev.sh demo

setup:
	cd backend && uv sync --all-extras
	cd web && npm ci

backend:            ## FastAPI against Snowflake (needs backend/.env)
	cd backend && uv run uvicorn --factory revora_api.main:app_factory --host 127.0.0.1 --port $(API_PORT) --reload

backend-fixture:    ## FastAPI against the labelled local fixture (no Snowflake)
	cd backend && REVORA_DATA_SOURCE=fixture uv run uvicorn --factory revora_api.main:app_factory --host 127.0.0.1 --port $(API_PORT) --reload

web:                ## Next.js dev server (proxies /api/revora/* to the backend)
	cd web && REVORA_API_URL=http://127.0.0.1:$(API_PORT) npx next dev --hostname 127.0.0.1 --port $(WEB_PORT)

openapi:            ## Regenerate web/openapi.json and the TypeScript API types
	cd backend && uv run python -m revora_api.export_openapi > ../web/openapi.json
	cd web && npx openapi-typescript openapi.json -o src/lib/api/schema.ts

record-fixtures:    ## Re-record web test responses from the fixture backend (no Snowflake)
	cd backend && uv run python -m revora_api.record_fixtures ../web/src/test/recorded

openapi-drift:      ## Fail if the committed OpenAPI document no longer matches the backend
	cd backend && uv run python -m revora_api.export_openapi | diff -q - ../web/openapi.json

test: test-backend test-web ossie-check

test-backend:
	cd backend && uv run pytest -q
	cd backend && uv run python -m unittest discover -s ../tests -p 'test_ossie_check.py'

test-web:
	cd web && npx vitest run

lint:
	cd backend && uv run ruff check src tests scripts && uv run ruff format --check src tests scripts
	cd web && npx eslint src

typecheck:
	cd backend && uv run mypy
	cd web && npm run typecheck

ossie-check:        ## Validate the Ossie models and SQL batch safety
	cd backend && uv run python ../tools/ossie_check.py validate ../semantic/service_health_v2.ossie.yaml
	cd backend && uv run python ../tools/ossie_check.py validate ../semantic/fixtures/ossie_rt_fixture.ossie.yaml
	cd backend && uv run python ../tools/ossie_check.py embed-check ../semantic/service_health_v2.ossie.yaml ../snowflake/batches/003_service_health_v2.sql
	cd backend && uv run python ../tools/ossie_check.py sql-safety ../snowflake/batches/002_ossie_metric_roundtrip.sql
	cd backend && uv run python ../tools/ossie_check.py sql-safety ../snowflake/batches/003_service_health_v2.sql \
	  --allow-import-target REVORA_DB.QUALITY --allow-import-target REVORA_DB.SEMANTICS \
	  --allow-model SERVICE_HEALTH_V2 --allow-model OSSIE_RT_SERVICE_HEALTH_V2
	cd backend && uv run python ../tools/ossie_check.py sql-safety ../snowflake/worksheets/mission9_service_health_v2_promotion.sql \
	  --allow-import-target REVORA_DB.SEMANTICS --allow-model SERVICE_HEALTH_V2
	# snowflake/worksheets/mission8_controlled_execution.sql is checked by test_snowflake_admin_scripts.py:
	# its rehearsal part must pass sql-safety; the whole file may trip only the approved monitor.
	cd backend && uv run pytest -q tests/test_snowflake_admin_scripts.py

build-web:
	cd web && npx next build

e2e: build-web     ## Playwright journeys on a production build against FIXTURE backends (installed Chrome)
	cd web && npx playwright test

acceptance:         ## Live acceptance suite against a running stack (make dev first)
	cd web && npx playwright test -c playwright.acceptance.config.ts

screenshots:        ## Recapture docs/screenshots/app from the running stack (make dev first)
	cd web && REVORA_SCREENSHOTS=1 npx playwright test -c playwright.acceptance.config.ts screenshots

check: lint typecheck test openapi-drift build-web
