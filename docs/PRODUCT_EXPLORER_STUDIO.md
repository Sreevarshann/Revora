# Ontology Explorer & Apache Ossie Studio — Functional Plan (v0.1)

Both screens are **functional tools over real sources**. Every panel names its source. No panel ships until its source exists.

| Source | What it supplies |
|---|---|
| `REVORA_DB.CORE.*` | Entity instances (departments, applications, cloud resources, incidents) |
| `REVORA_DB.ONTOLOGY.ENTITY_RELATIONSHIPS` | Typed edges between instances (16 today) |
| `ontology/revora.ttl`, `ontology/shapes.ttl` (Git) | OWL classes and properties, SHACL constraints |
| `semantic/*.ossie.yaml` (Git) | Version-controlled Ossie 0.1.1 models |
| `SYSTEM$READ_OSSIE_YAML_FROM_SEMANTIC_VIEW`, `DESCRIBE SEMANTIC VIEW`, `SEMANTIC_VIEW(...)` | Live semantic-view state, export, and metric results |
| `GOVERNANCE.OSSIE_ROUNDTRIP_LOG` | History of round-trip test runs |

---

## 1. Ontology Explorer (route `/explore`)

**Purpose:** navigate the live IT-operations knowledge graph and see why each node and edge exists.

### Layout
- **Dark graph canvas** (Sigma.js + Graphology). Nodes are shaped by OWL class, using the design-system shapes.
- **Left rail:** a class tree from `revora.ttl` with live instance counts per class (from `CORE`). Ticking a class shows or hides it.
- **Right inspector** (porcelain panel on the dark canvas):
  - Identity: IRI, CURIE, label.
  - Attributes: the source row's columns.
  - Provenance: `CORE.<table>` + primary key.
  - Edges, grouped by predicate.
  - SHACL status: valid or violations.
- **Bottom drawer:** "View as table", an accessible equivalent of the current subgraph.

### Interactions (each backed by an API)
| Interaction | API (FastAPI) | Backing query |
|---|---|---|
| Load graph | `GET /graph?classes=...` | `CORE.*` ⨝ `ONTOLOGY.ENTITY_RELATIONSHIPS` → RDF via R2RML → JSON nodes and edges |
| Expand node (n hops) | `GET /graph/node/{iri}/neighbors?hops=2` | recursive CTE on `ENTITY_RELATIONSHIPS` |
| Path between two nodes | `GET /graph/path?from=&to=` | SPARQL property path on the in-memory store (pyoxigraph) |
| Blast radius of an incident | `GET /graph/impact/{incident}` | `affects` → `dependsOn*` → `ownedBy` |
| Validate | `GET /shacl/report` | pySHACL over the projected graph |
| Jump to metric | link to Studio | the metric that measures the selected class (from the OWL ↔ Ossie mapping) |

**Exit check:** starting from an unresolved incident, a user can reach its application, cloud resource, owning team and department in ≤ 3 clicks. Each hop shows its source row and relationship row.

---

## 2. Apache Ossie Studio (route `/studio`)

**Purpose:** author, validate, diff and deploy Ossie semantic models, and **prove** round-trip fidelity with Snowflake. This is Revora's centrepiece screen for Ossie.

### Panes
1. **Model editor.** A Monaco YAML editor using the Ossie 0.1.1 JSON Schema: autocomplete, inline schema errors, and hover docs for each key.
2. **Structure view.** Datasets → fields (dimension / time / fact) → relationships → metrics, drawn as a compact ER diagram. Each dataset links to its OWL class through the mapping file (Ontology Lens).
3. **Validation panel.** Three layers, each with pass/fail:
   - a. Ossie JSON Schema (official validator, pinned commit).
   - b. Revora lint: every metric has a `SNOWFLAKE` or `ANSI_SQL` dialect, every relationship's columns exist, every dataset maps to an OWL class.
   - c. Snowflake dry-run (`EXPLAIN`-style compile of the generated semantic-view SQL, when available).
4. **Round-trip lab.** The signature feature. One click runs:
   1. Import the editor YAML into a **scratch view** with a run-stamped name (never a protected view).
   2. `DESCRIBE SEMANTIC VIEW` → list native metrics vs. metrics stored only as extension metadata.
   3. Query each metric through `SEMANTIC_VIEW(...)` and compare with the reference view's values.
   4. Export again with `SYSTEM$READ_OSSIE_YAML_FROM_SEMANTIC_VIEW` and run a **semantic diff** (key-order-insensitive; known lossy fields shown in grey, not red).
   5. Write the result to `GOVERNANCE.OSSIE_ROUNDTRIP_LOG`.

   The UI shows a per-element fidelity matrix:

   | Element | Survived as native | Stored as extension | Lost | Value match |
   |---|---|---|---|---|
5. **Deploy.** Promote a model that passed validation to a named, non-scratch view. This requires an explicit confirmation that names the target view, and is refused for protected views (`SERVICE_HEALTH`).
6. **History.** Git history for the YAML plus `OSSIE_ROUNDTRIP_LOG` runs.

### APIs
| Endpoint | Behavior |
|---|---|
| `POST /ossie/validate` | schema + lint (local; no Snowflake cost) |
| `POST /ossie/roundtrip` | runs the lab against a scratch view; returns the fidelity matrix |
| `GET /ossie/export/{view}` | live export |
| `POST /ossie/deploy` | guarded promotion (admin role only; protected-name denylist) |

**Exit check:** for the Revora IT-ops model, the round-trip lab reports **every metric native and value-matched** against `SERVICE_HEALTH` (5 total / 4 unresolved incidents), with the run stored in the log.

---

## 3. Safety rules shared by both screens
- The app role is read-only on `CORE` and `ONTOLOGY`. Only the Studio's round-trip and deploy actions use a separate role, which can create views in `SEMANTICS` scratch names only.
- Protected-object denylist enforced in the backend: `SEMANTICS.SERVICE_HEALTH`.
- Scratch views are named `RT_<model>_<yyyymmddhhmm>` and cleaned up only by an explicit, logged action. There is no automatic dropping.
- Every Snowflake call records query ID, role, warehouse and elapsed time for the Evidence Rail and for cost tracking.

## 4. Implementation plan (prepared in Step 003; not started)

### 4.1 Prerequisites (gates)
| Gate | Why | Status |
|---|---|---|
| Batch 002: 11/11 PASS and export `compare` passes | The Studio round-trip lab and V2 depend on the proven metric shape | ⏳ awaiting your run |
| `SEMANTICS.SERVICE_HEALTH_V2` verified against `CORE` | The Studio's first real model | ⏳ blocked on 002 + Section 7 capture |
| Access batch (roles + service user), reviewed by you | The backend must never use your personal or ACCOUNTADMIN login | ⏳ not drafted. Grants are a security change, so they get their own batch and your explicit approval |
| `git init` authorized | Version history for the app code | ⏳ awaiting authorization |

### 4.2 Security model
- **Snowflake identities** (proposed, to be created only after your approval):
  - `REVORA_APP_ROLE`: USAGE on `REVORA_DEV_WH` and `REVORA_DB`; SELECT on `CORE`, `ONTOLOGY`, `GOVERNANCE` (read); REFERENCES/SELECT on `SEMANTICS` views. No write privileges.
  - `REVORA_STUDIO_ROLE`: the app role plus CREATE SEMANTIC VIEW and table writes in `QUALITY` only, used by the round-trip lab. It can never write to `SEMANTICS`. Promotion to `SEMANTICS` stays a manual, reviewed batch.
  - Service user `REVORA_SVC` (TYPE = SERVICE) with **key-pair auth**. The private key is kept outside the repo (macOS Keychain locally, the host's secret store in production).
- **Backend:** every Snowflake call goes through one module that sets `QUERY_TAG = 'revora:<endpoint>'` and `STATEMENT_TIMEOUT_IN_SECONDS = 60`, and records query ID, role, warehouse and elapsed time. A backend denylist refuses any SQL that names `SERVICE_HEALTH` or `SERVICE_HEALTH_OSSIE_TEST` as a target.
- **Frontend:** never receives Snowflake credentials. It calls the backend over HTTPS. CORS is limited to the Vercel origin. Mutating endpoints require an admin session token, and every endpoint is rate-limited.

### 4.3 Backend structure (`backend/`, FastAPI, Python 3.13, `uv`)
```
backend/
  pyproject.toml            uv-managed; fastapi, uvicorn, snowflake-connector-python,
                            rdflib, pyoxigraph, pyshacl, pyyaml, jsonschema, pytest
  revora/
    settings.py             env-driven config (no secrets in code)
    snowflake.py            connection pool, key-pair auth, query tagging, timeouts
    ontology/
      revora.ttl            OWL classes and properties (incl. rdfs:subClassOf hierarchy)
      shapes.ttl            SHACL constraints
      mapping.r2rml.ttl     CORE/ONTOLOGY tables → RDF
      graph.py              builds the RDF graph from Snowflake rows; SPARQL via pyoxigraph
    ossie/
      checks.py             imports tools/ossie_check.py logic as a library
      service.py            validate / compare / export / round-trip orchestration
    api/
      graph.py  ontology.py  ossie.py  health.py
  tests/                    unit tests + recorded-fixture integration tests
```
`tools/ossie_check.py` stays the single implementation of the Ossie rules. The backend imports it rather than duplicating it.

### 4.4 Ontology and inheritance for the Explorer
The Explorer shows the asserted class hierarchy and lets you filter by superclass. Selecting `CloudResource` includes all of its subclasses.
```
rev:OrganizationalUnit ─┬─ rev:Department
                        └─ rev:Team
rev:Asset ──────────────┬─ rev:Application
                        └─ rev:CloudResource ─┬─ rev:ComputeResource
                                              ├─ rev:DatabaseResource
                                              └─ rev:StorageResource
rev:OperationalEvent ───── rev:Incident
```
- Subclass assignment comes from **verified** `CORE.CLOUD_RESOURCES` columns (e.g. a resource-type column). The mapping is written only after Section 7 confirms which column exists.
- Edges come from `ONTOLOGY.ENTITY_RELATIONSHIPS` (16 rows). Each predicate maps to an OWL object property with a domain and range, and SHACL checks that each edge's endpoints match those classes.
- RDFS subclass inference is computed in the backend, and inferred types are marked "inferred" in the inspector (never mixed with asserted ones).

### 4.5 API contract (first version)
| Method & path | Returns | Snowflake access |
|---|---|---|
| `GET /health` | API + Snowflake connectivity + role in use | `SELECT CURRENT_ROLE()` |
| `GET /ontology/classes` | class tree with live instance counts | `CORE` counts |
| `GET /graph?classes=&limit=` | nodes/edges (IRI, class, label, source table + key) | `CORE` + `ENTITY_RELATIONSHIPS` |
| `GET /graph/node/{iri}/neighbors?hops=` | subgraph | recursive CTE |
| `GET /graph/path?from=&to=` | shortest typed path | in-memory SPARQL |
| `GET /shacl/report` | violations grouped by shape | none (graph already loaded) |
| `GET /ossie/models` | registry entries + Git models | `GOVERNANCE.OSSIE_MODEL_REGISTRY` |
| `POST /ossie/validate` | `ossie_check` JSON report | none |
| `POST /ossie/compare` | fidelity matrix (`compare` JSON) | optional live export |
| `GET /ossie/export/{view}` | live Ossie YAML | `SYSTEM$READ_OSSIE_YAML_FROM_SEMANTIC_VIEW` |
| `POST /ossie/roundtrip` | T-gated run in `QUALITY` (Studio role) | `QUALITY` only |
| `GET /semantic/{view}/metrics?dimensions=` | metric results | `SEMANTIC_VIEW(...)` |

### 4.6 Milestones (priority order set 2026-12-10; each ends with something you can see working)
Rules for every milestone: no hard-coded or mocked responses in application code (recorded fixtures are allowed **only** in tests), no placeholder routes, and every response carries its Snowflake query IDs.

| # | Milestone | Scope | Exit criterion | Gate |
|---|---|---|---|---|
| 1 | **FastAPI Snowflake data-access layer** | `backend/` (uv), settings, key-pair connection pool, query tagging, timeouts, typed result models, `/health` | `/health` returns the live role, warehouse and region; tag visible in `QUERY_HISTORY` | `git init` authorized; access batch (service user + `REVORA_APP_ROLE`) reviewed and run |
| 2 | **Ontology graph API** | `revora.ttl` + `shapes.ttl` + R2RML mapping from **verified** CORE/ONTOLOGY columns; `/ontology/classes`, `/graph`, `/graph/node/{iri}/neighbors`, `/graph/path`, `/shacl/report` | Live counts 4/5/6/5 and 16 relationship edges; an incident → application → resource → department path with source rows | M1; Section A5 column capture |
| 3 | **Next.js foundation** | App Router + TS, design-system tokens, typed API client generated from FastAPI OpenAPI, error/loading states | App renders live `/health` and class counts; Lighthouse a11y ≥ 95 | M1 |
| 4 | **Interactive Ontology Explorer** | Sigma.js canvas, inheritance filter, inspector with provenance, table view | Keyboard-navigable exploration of the live graph, ≤ 3 clicks incident → department | M2, M3 |
| 5 | **Apache Ossie Studio** | Model list (Git + `OSSIE_MODEL_REGISTRY`), YAML editor with the 0.1.1 schema, live export of `SERVICE_HEALTH_V2`, metric query panel via `SEMANTIC_VIEW` | V2 metrics shown live (5 / 4 …) alongside its Ossie definition | M3; batch 003 = 11/11 |
| 6 | **Semantic model comparison and validation** | `/ossie/validate`, `/ossie/compare` backed by `tools/ossie_check.py` as a library; fidelity matrix UI; round-trip lab using the `QUALITY`-only Studio role | Studio reproduces the CLI's JSON findings for fixture and V2; extension-only metrics shown as failures | M5; Studio role in access batch |
| 7 | **Security, observability, deployment** | Rate limits, admin sessions for mutating calls, structured logs with query IDs, cost panel from `ACCOUNT_USAGE`, backend host + Vercel | Public demo URL; no secrets in repo or bundle; CI runs unit tests + ossie checks | Your approval to deploy |
