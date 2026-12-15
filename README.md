# Revora — Enterprise Semantic Intelligence

Revora is an ontology and semantic-intelligence workspace for enterprise IT operations. It links a
formal **RDF/OWL/SHACL** knowledge model to governed **Snowflake Semantic Views** through portable
**Apache Ossie 0.1.1** semantic definitions. Every answer it gives carries its evidence: graph
edges, Snowflake query IDs, and the SHA-256 of the model that defined the metric.

> **Status (2026-12-15).** The product is complete and tested locally. `SERVICE_HEALTH_V2` is
> promoted and verified in Snowflake. The read-only service identities and the free-tier
> deployment (Render + Vercel + Supabase) are prepared, but wait on one-time account steps
> ([docs/USER_ACTIONS.md](docs/USER_ACTIONS.md)). **Nothing is deployed yet**, and the backend
> has not yet served live Snowflake data. Evidence for every claim:
> [PROJECT_STATE.md](PROJECT_STATE.md).

![Overview](docs/screenshots/after/1440-overview-light.jpg)

## Architecture

```
                 ┌──────────────── Vercel (Next.js 16, root `web`) ────────────────┐
browser ──https──▶ Overview · Explorer · Intelligence · Semantic views · Studio ·   │
                 │ System · Account          /api/revora/* proxy (path allow-list)  │
                 │ Supabase session in httpOnly cookies; the token never reaches JS │
                 └───────────────┬─────────────────────────────────────────────────┘
                                 │ Bearer <Supabase JWT>, shared-secret proxy headers
                 ┌───────────────▼──────────── Render (FastAPI) ───────────────────┐
                 │ JWT verified (iss, aud, ES256 signature, JWKS cache ≤ 600 s);   │
                 │ roles from a server-controlled claim; anonymous = read-only     │
                 │ ontology engine (rdflib, pySHACL, bounded reasoner) · Ossie     │
                 │ validate/compare/propose/review · fixed, parameterless queries  │
                 └──────┬──────────────────────────────────────┬───────────────────┘
          key pair, read-only role                     caller's token, RLS
                 ┌──────▼──────────────────────┐   ┌──────────────▼──────────────────┐
                 │ Snowflake: CORE views,       │   │ Supabase Postgres: proposals,  │
                 │ Semantic View                │   │ reviews, preferences, roles    │
                 │ SERVICE_HEALTH_V2            │   │ (append-only, RLS on every     │
                 │ REVORA_API_READER, no writes │   │ table)                         │
                 └──────────────────────────────┘   └────────────────────────────────┘
```

## Features

- **Ontology engineering.**
  - An OWL 2 model of IT operations, with SHACL constraints and W3C R2RML mappings onto the
    Snowflake CORE views.
  - A bounded reasoner whose every inferred fact cites its rule and premises.
  - The RDF/OWL model runs in Revora, not in Snowflake: Snowflake's Business Ontology (preview)
    is a glossary, not an OWL reasoner ([docs](docs/SNOWFLAKE_AI_AND_ONTOLOGY.md)).
- **Explorer.** Entity graph search, neighbourhoods, shortest relationship paths with
  edge-level evidence, and an incident-impact analysis across applications and departments.
- **Apache Ossie Studio.** Draft → Validate (official 0.1.1 schema plus 40+ Revora checks) →
  Compare (semantic diff) → Propose → Review, with durable proposal storage in Supabase.
  - Proposals are append-only, and administrators review them.
  - Authors cannot review their own proposals.
  - The browser can never modify Snowflake.
- **Native Semantic View metrics.**
  - The eight `SERVICE_HEALTH_V2` metrics are read through
    `SELECT … FROM SEMANTIC_VIEW(… METRICS …)`.
  - They are reconciled against the CORE calculation, and the Snowflake query ID is shown for
    each.
  - Each value is labelled with how it was computed: CORE SQL, or native Semantic View.
- **V2 migration evidence.**
  - Round trip Git → Snowflake → export → Git: 8/8 metrics are equal.
  - The table-scoped-metric interoperability issue is documented in
    [SERVICE_HEALTH_V2_MIGRATION](docs/SERVICE_HEALTH_V2_MIGRATION.md).
  - Revora does not claim universal lossless conversion.
- **Deterministic AI layer.**
  - Bounded, role-checked tools, also served over Revora's own MCP server, return evidence and
    no generated prose.
  - Snowflake Cortex is not enabled, because it is billable, and the UI never fakes Cortex
    output.
- **Security.**
  - Supabase sign-in on the server side, with a public read-only demo.
  - Roles come from a server-controlled token claim, never from user metadata.
  - Rate limits keyed by a trusted-proxy client address, CSP and strict headers, no
    `/docs` in production.
  - Production refuses unsafe configuration, including ACCOUNTADMIN or SYSADMIN as the
    Snowflake role.
- **Cost control.**
  - All Snowflake queries run on one X-Small warehouse capped by a resource monitor: 5 credits a
    month, notify at 50 %, suspend immediately at 100 %.
  - Results are cached for 60 s.
  - Every hosting service is on a free tier.

## Verified results

| What | Result | Evidence |
|---|---|---|
| Backend tests | 742 passed, 8 skipped (the skips are live-Snowflake tests that run only with credentials) | `make check`, CI |
| Web tests | 101 unit/component tests, plus Playwright end-to-end journeys in CI | CI `web`, `e2e` |
| Ossie round trip (fixture) | 11/11 PASS in Snowflake | `docs/OSSIE_ROUNDTRIP.md` |
| `SERVICE_HEALTH_V2` promotion | 13/13 PASS in Snowflake, run once; values 5/4/1/2/1/1/1/2 equal the CORE SQL; export equal to Git | `docs/SNOWFLAKE_RECONCILIATION.md` §7 |
| Live API against Snowflake | **Pending**: needs the service identity (user action A) | `docs/USER_ACTIONS.md` |
| Production deployment | **Pending**: Render, Vercel, Supabase (user actions B–D) | `docs/DEPLOYMENT.md` |

## Repository layout

```
ontology/                revora.ttl (OWL), shapes.ttl (SHACL), mappings.r2rml.ttl (R2RML)
semantic/                Apache Ossie 0.1.1 models and fixtures
snowflake/               discovery, batches, admin worksheets (run in Snowsight), captures
backend/                 FastAPI: auth, read-only repositories, ontology engine, Ossie studio API
web/                     Next.js 16 workspace
supabase/migrations/     tables, RLS policies, access-token hook
tools/ossie_check.py     Ossie lint, SQL safety, round-trip and export comparison
render.yaml              Render Blueprint (free web service)
docs/                    design notes, research with sources, runbooks
```

## Local development

Requires uv and Node.js 24.

```bash
make setup             # uv sync + npm ci
make backend-fixture   # API on 127.0.0.1:8000, labelled synthetic fixture, no Snowflake
make web               # UI on http://127.0.0.1:3000 (proxies /api/revora/* to the API)
make check             # lint, typecheck, tests, Ossie checks, OpenAPI drift, web build
```

Fixture data is always labelled as such in the UI and refused in production. With Snowflake
configured, an unavailable warehouse returns the real error, never fixture data. Live tests are
opt-in: `REVORA_SNOWFLAKE_IT=1 uv run pytest -m snowflake tests/test_snowflake_live.py`.

## Documentation

- [Demo guide](docs/DEMO_GUIDE.md): a ten-minute walkthrough.
- [Deployment](docs/DEPLOYMENT.md) and the [one-time account steps](docs/USER_ACTIONS.md).
- [Supabase auth and persistence](docs/SUPABASE_AUTH.md) and the
  [security notes](docs/security/).
- [Snowflake live integration](docs/SNOWFLAKE_LIVE_INTEGRATION.md),
  [reconciliation](docs/SNOWFLAKE_RECONCILIATION.md) and
  [cost](docs/COST.md).
- [Snowflake AI and native ontology](docs/SNOWFLAKE_AI_AND_ONTOLOGY.md).

## Limitations

- Nothing is deployed yet. The live Snowflake path is tested against mocks and the contract, but
  is not yet exercised end to end.
- Render's free plan sleeps after 15 minutes. The first request afterwards waits about a minute.
- Rate limits are per process, which is enough for one free instance.
- The Snowflake account is a trial; trial credits and the trial period limit how long the live
  demo can run.
- No AI model is connected (deliberately). Natural-language questions are out of scope until a
  costed Cortex decision is made.

## Data

All data is **synthetic**: small hand-authored IT-operations datasets. Revora contains no data,
schemas, code, prompts or architecture from any employer.

## License

No license has been chosen yet, so all rights are reserved.
