# Revora — Enterprise Semantic Intelligence

Revora is an ontology and semantic-intelligence platform for enterprise IT operations. It connects a formal **RDF/OWL/SHACL** knowledge model to governed **Snowflake Semantic Views** through **Apache Ossie** portable semantic definitions. It answers operational questions with **evidence-backed AI**: Cortex Agents and Cortex Search, exposed over MCP.

> Status: **Phase 2–3.** The Snowflake foundation is live, and the local FastAPI backend and Next.js workspace run end to end against a labelled synthetic fixture. Live Snowflake integration is not yet verified, and nothing is deployed. See [PROJECT_STATE.md](PROJECT_STATE.md).

## What it demonstrates
- **Ontology engineering:** an OWL 2 model of IT operations, SHACL constraints, and W3C R2RML mappings onto Snowflake tables.
- **Apache Ossie:** semantic definitions written to the released 0.1.1 spec, checked with the official validator, imported into Snowflake Semantic Views, and round-trip verified.
- **Snowflake engineering:** Semantic Views, Cortex Search, Cortex Agents, a managed MCP server, least-privilege roles, and cost safeguards.
- **Full stack:** a Next.js + TypeScript frontend (Vercel) and a FastAPI orchestration backend.

## Repository layout
```
ARCHITECTURE.md          system design
PROJECT_STATE.md         verified status, decisions, open questions
docs/                    design system, roadmap, research notes (with sources)
snowflake/discovery/     read-only discovery SQL
snowflake/batches/       numbered, idempotent SQL batches you run in Snowsight
tools/ossie_check.py     Ossie lint, SQL safety, embed and round-trip diff checks
ontology/                revora.ttl (OWL classes and relationships), shapes.ttl (SHACL); R2RML planned
semantic/                Apache Ossie 0.1.1 YAML (fixtures/ + production models)
backend/                 FastAPI (read-only Snowflake repositories, ontology engine, Ossie studio API)
web/                     Next.js workspace (Explorer, Ossie Studio, intelligence, system pages)
.github/workflows/ci.yml credential-free CI
```

## Local development
Requires uv and Node.js 24.

```bash
make setup             # uv sync + npm ci
make backend-fixture   # API on 127.0.0.1:8000, labelled synthetic fixture, no Snowflake
make web               # UI on http://127.0.0.1:3000 (proxies /api/revora/* to the API)
make check             # lint, typecheck, tests, Ossie checks, OpenAPI drift, web build
```

To use Snowflake, copy `backend/.env.example` to `backend/.env`, fill in the key-pair settings for a
least-privilege role, and run `make backend`. The fixture source is refused when `REVORA_ENV=production`.
Live integration tests are opt-in: `REVORA_SNOWFLAKE_IT=1 uv run pytest tests/test_snowflake_live.py`.

## What is and isn't verified
[PROJECT_STATE.md](PROJECT_STATE.md) records every milestone with its evidence level. In short: the backend, ontology engine, web app and checks are tested locally against a labelled synthetic fixture. The backend has not yet queried Snowflake, and `SERVICE_HEALTH_V2` is not yet verified.

## Data
All data is **synthetic**: small hand-authored IT-operations datasets in Snowflake and in `backend/src/revora_api/fixtures/dev_dataset.json` (a seeded generator is planned). Revora contains no data, schemas, code, prompts or architecture from any employer.

## Security
Credentials are never committed. `.gitignore` excludes `.env*`, private keys, and Snowflake connection files. Snowflake access uses key-pair auth through a least-privilege role.

## License
No license has been chosen yet, so all rights are reserved for now. A license will be added in a later commit.
