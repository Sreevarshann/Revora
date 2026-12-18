# Revora — Enterprise Ontology & Semantic Intelligence

Revora shows how enterprise data gets one shared, governed meaning. It demonstrates three technologies
working together on one live Snowflake dataset:

- **Ontology (RDF, OWL, SHACL).** A formal model of the business, with reasoning and validation.
- **Apache Ossie 0.1.1.** Portable semantic definitions of datasets, relationships and metrics.
- **Snowflake Semantic Views.** Native, governed metrics, reconciled against the source tables.

The demonstration scenario is a small, synthetic IT-operations dataset: departments, applications,
cloud resources and incidents. Every answer shows its evidence: graph edges, SHACL reports, the
Snowflake query ID, and the SHA-256 of the model that defined the metric.

> **Status (2026-12-18).** Runs locally with one command against live Snowflake. Every page
> serves real data from the trial account through a read-only service identity. Also live at
> **https://revora-ivory-seven.vercel.app**, with the workspace redesign (sidebar navigation,
> progressive disclosure): one Vercel project with Vercel Services (public Next.js, private
> FastAPI), see [docs/VERCEL_DEPLOYMENT.md](docs/VERCEL_DEPLOYMENT.md). Render is not used.
> Evidence for every claim: [PROJECT_STATE.md](PROJECT_STATE.md).

![Overview](docs/screenshots/app/01-overview.jpg)

## The three demonstration areas

| Area | Question it answers | What you can do |
|---|---|---|
| **Ontology Lab** (`/ontology`) | How is the business modelled? | Walk through six concepts, each as a short explanation, a live demo and expandable evidence: classes and abstract classes with their real instances, object properties (relationships) and datatype properties (attributes), declared and inherited, RDF triples, OWL reasoning (asserted vs inferred, with proofs), SHACL validation (break the data on purpose and watch the exact shape catch it), and traversal and impact |
| **Ossie Studio** (`/studio`, `/studio/interop`) | How are the metrics defined? | Inspect datasets, dimensions, relationships, metrics and YAML; run schema and Revora validation; compare versions and detect drift; check the Snowflake export → import round trip; see visually why table-scoped metrics are lost on import and how model-level metrics fix it, with execution evidence |
| **Snowflake journey** (`/snowflake`) | Does Snowflake agree? | Follow one metric through eight stages: source tables → data contract → ontology mapping → Ossie definition → native Semantic View → the eight governed metrics → reconciliation against CORE → query evidence and provenance |

The Overview opens with an interactive architecture view: pick a data flow (metric, reasoning,
SHACL, proposal) to see which parts take part, and pick a part to see where it runs, what it does
and what it does not do.

Supporting pages: Explorer (entity graph and paths), Impact (incident analysis), Semantic views,
Model bridge (R2RML), Trust centre (governance checks) and System. Guided and Expert modes, an
optional tour, a glossary, and light and dark themes are available throughout.

| | |
|---|---|
| ![Ontology Lab](docs/screenshots/app/02-ontology-lab-taxonomy.jpg) | ![SHACL experiment](docs/screenshots/app/04-ontology-lab-shacl.jpg) |
| ![Ossie interoperability](docs/screenshots/app/08-ossie-interop.jpg) | ![Snowflake journey](docs/screenshots/app/09-snowflake-journey.jpg) |

More in [docs/screenshots/app](docs/screenshots/app).

## Run it locally

You need uv and Node.js 24. No hosting accounts are needed.

```bash
make dev    # API on :8000 and web on http://127.0.0.1:3000, against Snowflake; Ctrl-C stops both
make demo   # same, against the labelled synthetic fixture: no Snowflake or accounts needed
```

`make dev` needs `backend/.env` with the read-only Snowflake service identity (see
`backend/.env.example`). Without it, use `make demo`. Dependencies are installed on the first run.

Checks:

```bash
make check        # lint, typecheck, unit tests, Ossie checks, OpenAPI drift, web build
make e2e          # Playwright on a production build against fixture backends
make acceptance   # live acceptance suite against the running `make dev` stack
make screenshots  # recapture docs/screenshots/app from the running stack
```

If Snowflake is unavailable, the app shows the real error. It never substitutes fixture data
silently, and fixture data is always labelled.

## Architecture

```
browser ──▶ Next.js 16 (web/, :3000)
            Overview · Ontology Lab · Explorer · Impact · Ossie Studio · Interoperability ·
            Snowflake journey · Semantic views · Bridge · Trust centre · System · Account
            /api/revora/* proxy (path allow-list); Supabase session in httpOnly cookies
                 │
                 ▼
            FastAPI (backend/, :8000)
            Supabase JWT verification (ES256, JWKS); roles from a server-controlled claim
            ontology engine: rdflib, pySHACL, bounded OWL 2 RL reasoner, R2RML checks
            Ossie validate / compare / propose / review · fixed, parameterless queries only
                 │                                   │
     key pair, read-only role                caller's token, RLS
                 ▼                                   ▼
            Snowflake                           Supabase Postgres
            CORE tables, ONTOLOGY views,        proposals, reviews, preferences
            Semantic View SERVICE_HEALTH_V2,    (append-only, RLS on every table)
            GOVERNANCE round-trip log
```

## Verified results

| What | Result | Evidence |
|---|---|---|
| Backend tests | 822 passed, 10 skipped in CI (the live-Snowflake tests are opt-in) | `make check`, CI `backend` |
| Live Snowflake backend tests (opt-in) | 10 passed, including the R2RML mapping over live rows | `REVORA_SNOWFLAKE_IT=1 uv run pytest -m snowflake tests/test_snowflake_live.py` in `backend/` |
| Web unit and component tests | 197 passed, including axe checks | CI `web` |
| End-to-end (Playwright, production build) | 108 passed, 11 skipped by design (desktop-only or phone-only tests in the other project): journeys, keyboard, axe in both themes, hydration, responsive | `make e2e`, CI `e2e` |
| Live acceptance (against Snowflake) | 31 passed locally; against production all 31 pass after one test was corrected for production's redacted readiness (2026-12-18): every route serves live data, tour, Lab experiments, Studio, journey, phone and tablet in both themes, live incident labels, the live R2RML mapping (0 unverified columns) | `make acceptance` |
| Native metrics vs CORE | 8/8 agree: 5 / 4 / 1 / 2 / 1 / 1 / 1 / 2 | `/api/v1/incidents/summary/native`, query IDs in the UI |
| Ontology on live data | Ontology 0.3.0: 8 classes, 125 schema triples, 4 datatype properties; SHACL conforms on live data (20 focus nodes) | Ontology Lab, `/api/v1/ontology/shacl` |
| Ossie round trip (fixture) | 11/11 PASS in Snowflake | [docs/OSSIE_ROUNDTRIP.md](docs/OSSIE_ROUNDTRIP.md) |
| `SERVICE_HEALTH_V2` promotion | 13/13 PASS, run once; export equal to Git (8/8) | [docs/SNOWFLAKE_RECONCILIATION.md](docs/SNOWFLAKE_RECONCILIATION.md) §7 |

## Repository layout

```
ontology/                revora.ttl (OWL), shapes.ttl (SHACL), mappings.r2rml.ttl (live R2RML),
                         mappings.fixture.r2rml.ttl (fixture R2RML)
semantic/                Apache Ossie 0.1.1 models and fixtures
snowflake/               discovery, batches, admin worksheets (run in Snowsight), captures
backend/                 FastAPI: auth, read-only repositories, ontology engine, Ossie API
web/                     Next.js 16 app, unit tests, Playwright e2e and live acceptance suites
supabase/migrations/     tables, RLS policies, access-token hook
tools/ossie_check.py     Ossie lint, SQL safety, round-trip and export comparison
scripts/dev.sh           one-command local stack
docs/                    demo guide, design notes, research with sources, runbooks
```

## Documentation

- [Demo guide](docs/DEMO_GUIDE.md): a 60-second introduction, a 5-minute walkthrough and a
  15-minute technical demo, with likely questions.
- [Learning guide](docs/LEARNING_GUIDE.md): every concept Revora uses, how it is implemented,
  where to find it, and its limits.
- [Ossie round trip and the metric limitation](docs/OSSIE_ROUNDTRIP.md),
  [SERVICE_HEALTH_V2 migration](docs/SERVICE_HEALTH_V2_MIGRATION.md).
- [Ontology reasoning](docs/ONTOLOGY_REASONING.md),
  [Snowflake AI and native ontology](docs/SNOWFLAKE_AI_AND_ONTOLOGY.md).
- [Snowflake live integration](docs/SNOWFLAKE_LIVE_INTEGRATION.md),
  [reconciliation](docs/SNOWFLAKE_RECONCILIATION.md), [cost](docs/COST.md).
- [Supabase auth and persistence](docs/SUPABASE_AUTH.md), [security notes](docs/security/).
- [Design system](docs/DESIGN_SYSTEM.md) and [workspace redesign](docs/WORKSPACE_REDESIGN.md).
- [Vercel deployment](docs/VERCEL_DEPLOYMENT.md) (one project, two services). Older Render notes: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Limitations

- **Ossie interoperability is proven for what was tested, not universally.** Model-level metrics
  survive Snowflake export → import (11/11 and 8/8). Table-scoped metrics become vendor
  extensions and are not recreated as native metrics; this is documented Snowflake behaviour and
  is shown in the app rather than worked around.
- The OWL reasoner is a bounded OWL 2 RL subset, not a full OWL 2 DL reasoner. The RDF model runs
  in Revora; Snowflake's Business Ontology (preview) is not used.
- R2RML: two mappings are kept. `mappings.r2rml.ttl` maps the live Snowflake schema and every
  column it names is verified against Snowflake; `mappings.fixture.r2rml.ttl` maps the fixture
  shape. Revora checks the mappings and shows that the live mapping produces the same RDF as the
  backend; it is not a general-purpose R2RML processor.
- Proposing, validating and comparing Ossie models need a signed-in account (analyst role or
  above). Visitors can read everything.
- No AI model is connected, deliberately. Snowflake Cortex is billable and not enabled, and the UI
  never fakes model output.
- The Snowflake account is a trial; its credits and end date limit how long live mode works.
  `make demo` keeps working without it.
- Rate limits are per process, which suits a single local instance.

## Data

All data is **synthetic**: small hand-authored IT-operations datasets. Revora contains no data,
schemas, code, prompts or architecture from any employer.

## License

No license has been chosen yet, so all rights are reserved.
