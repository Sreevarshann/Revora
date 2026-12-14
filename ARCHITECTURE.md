# Revora — Architecture Proposal (v0.1, Phase 1)

Status: **Proposal.** Nothing below has been provisioned. Every Snowflake capability is marked with what our account still has to confirm (see [docs/RESEARCH_NOTES.md](docs/RESEARCH_NOTES.md) and [snowflake/discovery/001_readonly_discovery.sql](snowflake/discovery/001_readonly_discovery.sql)).

All data is **original and synthetic**. Revora uses nothing from any employer.

---

## 1. System overview

```
                         ┌──────────────────────────────────────────┐
                         │  Next.js (App Router, TypeScript) on Vercel│
                         │  Explore · Model · Investigate · Govern   │
                         └──────────────────┬───────────────────────┘
                                            │ HTTPS (JSON / SSE), no Snowflake creds in browser
                         ┌──────────────────▼───────────────────────┐
                         │ FastAPI backend (Python, uv) — separately │
                         │ hosted. Orchestration + ontology engine   │
                         │  • R2RML mapping → RDF (rdflib/pyoxigraph)│
                         │  • SHACL validation (pySHACL)             │
                         │  • Ossie validate / import / round-trip   │
                         │  • Cortex Agent proxy + evidence capture  │
                         └───────┬──────────────────────────┬───────┘
              key-pair auth,     │                          │ REST (agent:run, SSE)
              least-priv role    │                          │
┌────────────────────────────────▼──────────────────────────▼────────────────────────────┐
│ Snowflake account                                                                       │
│  REVORA_DB.RAW          synthetic source tables (landing)                               │
│  REVORA_DB.CORE         typed entity tables (DEPARTMENTS, APPLICATIONS, CLOUD_RESOURCES,│
│                         INCIDENTS, …)                                                   │
│  REVORA_DB.ONTOLOGY     ENTITY_RELATIONSHIPS (graph edges) + KG node/edge views         │
│  REVORA_DB.SEMANTICS    SERVICE_HEALTH (reference) + Ossie-imported views               │
│  REVORA_DB.INTELLIGENCE Cortex Search service, Cortex Agent, managed MCP server         │
│  REVORA_DB.GOVERNANCE   ownership/lineage metadata, Ossie round-trip audit log          │
│  REVORA_DB.QUALITY      SHACL/validation results                                         │
│  Horizon Catalog        Business Ontology terms → semantic-view metrics (if rolled out) │
│  REVORA_DEV_WH          dev warehouse (X-Small, AUTO_SUSPEND=60 recommended; to verify) │
└─────────────────────────────────────────────────────────────────────────────────────────┘
```

**Source-of-truth rule:** Snowflake holds the data, and Git holds the ontology, shapes, mappings and Ossie definitions. The RDF graph is a reproducible *projection* of the two. It is never edited by hand.

## 2. Domain model (synthetic enterprise IT operations)

| Class (`rev:`) | Source table | Key relationships |
|---|---|---|
| `Department` | `RAW.DEPARTMENTS` | `hasTeam → Team` |
| `Team` | `RAW.TEAMS` | `memberOf → Department`, `owns → Application` |
| `Application` | `RAW.APPLICATIONS` | `ownedBy → Team`, `dependsOn → Application`, `runsOn → CloudResource`, `hasCriticality` (tier 0–3) |
| `CloudResource` | `RAW.CLOUD_RESOURCES` | `hostedIn → Region`, `resourceType` (compute/db/storage/queue) |
| `Incident` | `RAW.INCIDENTS` | `affects → Application`, `assignedTo → Team`, `severity`, `rootCauseResource → CloudResource` |
| `CostRecord` | `RAW.DAILY_COSTS` | `forResource → CloudResource`, `amountUsd`, `usageDate` |
| `Dependency` (reified) | `RAW.APP_DEPENDENCIES` | `source`, `target`, `dependencyType` (sync/async/data) |

Target size, which keeps storage and compute trivial: about 6 departments, 24 teams, 80 applications, 500 cloud resources, 1,500 incidents, and 365 days of costs (~180k rows). A seeded Python generator (`data/generate.py`) produces it deterministically. It plants **storylines** (for example, a cost spike in a database cluster that precedes a run of P1 incidents on dependent applications), so investigations find something real to explain.

## 3. Semantic layers and how they connect

| Layer | Artifact (in Git) | Standard | Purpose |
|---|---|---|---|
| Ontology | `ontology/revora.ttl` | OWL 2 (RL-compatible subset) | Classes, object properties, domains and ranges, `owl:inverseOf`, `owl:TransitiveProperty` for `dependsOn*` |
| Constraints | `ontology/shapes.ttl` | SHACL | Example: every Tier-0 `Application` has exactly one owning `Team` and at least one `runsOn`; `amountUsd ≥ 0`; every P1 `Incident` has a `rootCauseResource` |
| Mapping | `ontology/mappings.r2rml.ttl` | W3C R2RML | OWL terms → Snowflake tables and columns. This file is the single map that the RDF projection and the Ontology Lens UI both read |
| Semantic definition | `semantic/it_ops.ossie.yaml` | Apache Ossie **0.1.1** | Datasets, relationships and metrics (`total_cost_usd`, `incident_count`, `mttr_hours`, `cost_per_incident`) with `SNOWFLAKE` dialect expressions |
| Governed view | `REVORA_DB.SEMANTICS.IT_OPS` | Snowflake Semantic View | Created with `SYSTEM$CREATE_SEMANTIC_VIEW_FROM_OSSIE_YAML` |
| Business glossary | Horizon Business Ontology | Snowflake-native | *Optional.* Business terms linked to the semantic-view metrics. Used only if the account has the preview |

**Why both OWL and Ossie?** They answer different questions. OWL and SHACL model *what things are* and *what must be true*: identity, class hierarchy, graph constraints and transitive dependency. Ossie and Semantic Views model *how to measure things*: metrics, joins and dimensions for SQL analytics. Revora's distinctive feature is the **verified bridge** between them. The bridge is a consistency check that each Ossie dataset and relationship corresponds to an OWL class or property through `mappings.r2rml.ttl`. Drift fails CI.

**Ossie version decision:** we write **0.1.1**, because Snowflake import only supports 0.1.1. Every file is checked with the official Apache validator. We record the 0.3 migration but don't adopt it until Snowflake supports it. Every import is followed by a **round-trip check**: `SYSTEM$READ_OSSIE_YAML_FROM_SEMANTIC_VIEW` exports the view again and we diff it against the source. This catches fields Snowflake drops silently, such as ones with no SNOWFLAKE or ANSI_SQL dialect.

**Business Ontology is optional.** It's a phased Preview, and it's a glossary rather than OWL. We integrate it only if discovery shows it in the account. Nothing else depends on it.

## 4. AI layer: evidence-backed investigation

- **Cortex Search** over synthetic incident narratives and runbooks (`CORE.INCIDENT_NOTES`). Cost note: serving bills per GB-month while the service is resumed, so it is **suspended when not demoing**.
- **Cortex Agent** (`INTELLIGENCE.REVORA_INVESTIGATOR`) with three tools:
  1. Cortex Analyst over the `SEMANTICS.IT_OPS` Semantic View (metrics).
  2. Cortex Search (narrative evidence).
  3. A custom tool: a SQL UDF/procedure that walks `CORE.KG_EDGES` for blast-radius and dependency paths.
- The **backend** calls `agent:run` over REST and streams the reply. It keeps every tool call's SQL, row counts and search hits as `Evidence` objects for the Evidence Rail. Any claim without attached evidence is shown as *unsupported*.
- Model choice depends on what discovery shows for region and cross-region availability. The model is not hard-coded.

## 5. MCP

- **Snowflake-managed MCP server** (`INTELLIGENCE.REVORA_MCP`) exposes `CORTEX_AGENT_RUN`, `CORTEX_SEARCH_SERVICE_QUERY` and `CORTEX_ANALYST_MESSAGE` to MCP clients such as Claude Code. It uses OAuth (preferred) or a scoped PAT, with `CORTEX_MCP_SERVER_FORCE_SQL_EXEC_READ_ONLY = TRUE`.
- **Revora ontology MCP** (later phase), served by FastAPI. It exposes tools Snowflake doesn't have: `sparql_query`, `validate_shacl`, `explain_mapping`, `ossie_roundtrip_diff`. Each tool is read-only.

## 6. Security

- A dedicated `REVORA_APP_ROLE` with USAGE and SELECT on the REVORA schemas only, and a service user with **key-pair auth**. The private key lives outside the repo (macOS Keychain or the host's secret store).
- A separate `REVORA_ADMIN_ROLE` for DDL. It is never used by the running app.
- The frontend never receives Snowflake credentials. The backend applies CORS to the Vercel origin and rate-limits.
- `.gitignore` blocks `.env*`, `*.p8`, `connections.toml`, and `.snowflake/`. `gitleaks` will run as a pre-commit hook once the repo exists.

## 7. Technology choices

| Concern | Choice | Reason |
|---|---|---|
| Frontend | Next.js App Router + TypeScript + Tailwind (CSS-variable tokens) | Required; deploys to Vercel |
| Graph rendering | Sigma.js + Graphology (WebGL) | Handles thousands of nodes; we control the styling |
| Backend | FastAPI, Python 3.12/3.13, `uv` | Required; uv is already installed |
| RDF / SHACL | rdflib, pyoxigraph (SPARQL), pySHACL | Mature, open source |
| Ossie | Official `apache/ossie` validator + Pydantic SDK (vendored at a pinned commit if not on PyPI) | No PyPI release is confirmed |
| Snowflake access | `snowflake-connector-python` with key-pair auth; Snowflake CLI (`snow`) for local dev | `snow` is **not installed yet** |
| Backend hosting | Decided in Phase 5 (candidates: Render, Fly.io, Cloud Run) | Must hold secrets and stream SSE |

## 8. First vertical slice (Phase 2–4 target)

**Question the slice must answer:** *"Why did the payments platform's infrastructure cost jump in Q3, and which teams and incidents are connected to it?"*

1. **Data:** `generate.py` → `RAW.*` (with a planted storyline) → `CORE.*` typed tables + `KG_NODES` / `KG_EDGES` views.
2. **Ontology:** `revora.ttl` + `shapes.ttl` + R2RML mapping → backend builds the RDF graph from `CORE` → pySHACL report (including at least one planted violation).
3. **Ossie:** `it_ops.ossie.yaml` (0.1.1) → official validator → `SYSTEM$CREATE_SEMANTIC_VIEW_FROM_OSSIE_YAML` → round-trip diff = clean.
4. **Semantic View:** `SEMANTIC_VIEW(IT_OPS METRICS total_cost_usd DIMENSIONS application.name, cost.month)` returns the spike.
5. **Graph/UI:** the Explore canvas shows Application → CloudResource → CostRecord and Incident edges. The Model screen shows the OWL ↔ Ossie ↔ column bridge.
6. **AI:** the Cortex Agent answers the question. The Evidence Rail shows the semantic-view SQL, the incident narratives from Cortex Search, and the dependency path from the graph tool.

**Done means:** every number in the answer can be reproduced by clicking its evidence chip.

## 9. Trial credit plan and safeguards

The account is a 120-day trial. The student trial advertises **$400 of usage**; we'll confirm the exact balance on the Billing page. A credit's dollar price depends on edition, cloud and region, so we budget in **credits** and convert once discovery shows the account's rate.

| Activity | Estimated credits (whole project) |
|---|---|
| X-Small warehouse: loading, modeling, dev queries (~25–40 active hours total with 60s auto-suspend) | 25–40 |
| Semantic View / Cortex Analyst queries during development | included above + small per-message/token cost |
| Cortex Search: embeddings for ~2k short documents (one-time) + serving (resumed only for dev/demo windows) | ~2–10 |
| Cortex Agent orchestration tokens (~300 dev investigations) | ~5–20 (depends on model; re-estimated after first measured runs) |
| Storage (< 1 GB) | negligible |
| **Target ceiling** | **≤ 60 credits**, leaving a large margin |

These are planning estimates, not measurements. We replace them with real numbers from `ACCOUNT_USAGE` after the first runs.

**Safeguards (set up in Phase 2 with your approval; none exist yet):**
1. A single warehouse `REVORA_DEV_WH`: `WAREHOUSE_SIZE=XSMALL`, `AUTO_SUSPEND=60`, `AUTO_RESUME=TRUE`, `INITIALLY_SUSPENDED=TRUE`, `STATEMENT_TIMEOUT_IN_SECONDS=300`.
2. A resource monitor `REVORA_RM` on that warehouse with a monthly quota, notifying at 50% and 75% and running `SUSPEND_IMMEDIATE` at 100%. It covers **warehouses only**.
3. An account **Budget** with a monthly limit and email alerts, which covers AI_SERVICES and serverless. Budgets *notify*; they don't stop spending on their own.
4. Cortex Search is suspended (`ALTER CORTEX SEARCH SERVICE ... SUSPEND SERVING`) outside dev and demo windows.
5. A weekly check of `METERING_DAILY_HISTORY` + `CORTEX_*_USAGE_HISTORY` (query saved in `snowflake/ops/usage.sql`).
6. No `CREATE OR REPLACE` on large tables in loops. The data is generated once and loaded once.
7. **Trial AI gate:** AI features are disabled by default on self-service trials, and turning them on requires adding a payment method. That decision is yours alone. Until then, Phases 2–3 (data, ontology, Ossie, Semantic View, graph UI) still work, because they don't need Cortex AI.

## 10. Implementation notes (2026-12-10 sprint)
What was built, and where it differs from the proposal above:
- **Backend:** FastAPI with one `Repository` protocol and two implementations: `SnowflakeRepository` (read-only SELECT/SHOW/DESCRIBE, key-pair auth, statement timeout, bounded row fetch, retry only on transient errors) and `FixtureRepository` (labelled synthetic data for development and tests, refused in production). Column names that weren't verified in Snowflake are resolved from candidate lists and reported by `/api/v1/system/contract`, so a mismatch shows up as a clear error, not wrong data.
- **Ontology engine:** rdflib parses `ontology/revora.ttl`. The engine validates the asserted hierarchy (unknown parents, cycles, duplicate relationship codes, domain/range references), and instance edges are checked against domain and range. **No OWL reasoner runs:** the only inference is the asserted `rdfs:subClassOf` closure, and the UI says so.
- **SHACL:** the entity graph is converted to RDF (`https://revora.dev/data/<Class>/<id>`) and validated against `ontology/shapes.ttl` with pySHACL, inference `none`. The ontology graph is supplied only so `sh:class`/`sh:targetClass` follow SHACL's definition of an instance. Unmapped relationship codes are not converted.
- **R2RML:** `ontology/mappings.r2rml.ttl` maps CORE tables and filtered `ENTITY_RELATIONSHIPS` queries to the ontology. The backend checks it against the ontology, the data contract and the relationship vocabulary. A small evaluator (only the constructs the file uses) proves in tests that the mapping and the backend's RDF view agree. The Model Bridge page joins each class's columns to the Ossie fields and metrics that read the same table.
- **Graph:** relationship rows and the `INCIDENTS.APPLICATION_ID` foreign key become typed edges carrying evidence (source table, relationship code, mapped property). Traversal is a bounded BFS neighbourhood and an explained shortest path with depth and node limits.
- **Graph rendering: React Flow instead of Sigma.js.** At Revora's current scale (tens to hundreds of nodes), DOM-rendered nodes give keyboard focus, screen-reader labels and Testing Library coverage for free. A deterministic banded layout replaces force layout so screenshots and tests are stable. Revisit this (Sigma.js/WebGL) if a view needs more than about 2,000 nodes.
- **Frontend:** Next.js 16 App Router. The browser calls only the same-origin proxy `/api/revora/*`, which forwards an allow-list to the backend. TypeScript types are generated from the backend's OpenAPI, and CI fails on drift.
- **Ossie Studio:** reuses `tools/ossie_check.py` for validation and expression normalisation. Comparison classifies changes as formatting, semantic, portability, metric loss, vendor or unknown. Import into Snowflake is deliberately disabled in the UI; imports go through reviewed SQL batches in Snowsight.
- **AI layer (§4–5):** not started. Intelligence views are deterministic and explainable (graph paths plus SQL-defined metrics); no LLM is called.


## 11. Later changes (M3–Mission 5, to 2026-12-12)
Section 10 describes the first sprint. These later changes supersede parts of it:
- **Reasoning (M3).** A bounded OWL 2 RL *subset* reasoner now runs (`cax-sco`, `prp-dom`/`rng`,
  `prp-inv1/2`, `prp-trp`, `cax-dw`), with inferred facts kept separate from asserted ones
  (`docs/ONTOLOGY_REASONING.md`). It is not an OWL 2 DL reasoner.
- **Graph integrity (Mission 5).** Instance findings G001–G009 are documented; G008 flags an
  entity related to itself and G009 reports cycles through transitive properties. Traversal visits
  neighbours in a stable order, so a node-capped result does not depend on source row order.
- **Source reads (Mission 5).** Snowflake reads ask for one row beyond the bound so truncation is
  reported. Bounded `SELECT *` reads use `ORDER BY ALL` (Mission 6), a total order over distinct
  rows; the Mission 5 `HASH(*)` order could tie on a 64-bit collision. Not yet run against live
  Snowflake.
- **AI boundary and MCP (M9, M10, Mission 5).** Ten typed, read-only, role-checked tools behind one
  registry, used by `POST /api/v1/ai/tools/{name}` and a stdio MCP server. Output is wrapped as
  untrusted data. No model provider is configured (`docs/AI_ARCHITECTURE.md`).
- **Proposals (M6, Mission 5).** Immutable Ossie proposals with SHA-256 lineage, in memory by
  default, or in an optional tamper-evident append-only log for development (`docs/OSSIE_PROPOSALS.md`).
- **API surface (Mission 5).** Every error, including unknown routes and wrong methods, uses one
  envelope with a request id. Production serves neither `/docs` nor `/openapi.json`. JSON responses
  carry `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`. Tests derive the
  route list from the schema and require authentication and a pinned minimum role on each route.
- **Proxy (Mission 5).** Besides the path allow-list, the web proxy forwards an allow-list of
  response headers (export filename and digest, `Retry-After`, cache control, request id, auth
  challenge) and drops the rest.
