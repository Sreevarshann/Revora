# Revora — Project State

_Last updated: 2026-12-18 · **Final state.** Revora is a local technical demonstration of enterprise ontology (RDF, OWL, SHACL, R2RML), Apache Ossie and Snowflake Semantic Views. It runs with one command (`make dev`) against live Snowflake and Supabase. Public hosting is live as one Vercel Hobby project with Vercel Services (public Next.js, private FastAPI) at https://revora-ivory-seven.vercel.app; see `docs/VERCEL_DEPLOYMENT.md`. Render is not used._

## Workspace redesign in production (2026-12-18)
| Item | Status | Evidence |
|---|---|---|
| Workspace redesign (sidebar navigation, new Overview, one-stage-at-a-time Data Journey, Data Bridge selection, Trust Centre sections, progressive disclosure) | **Live in production** | PR #45 merged to `main` as `7984a5a`; Vercel production deployment from that commit succeeded; `docs/WORKSPACE_REDESIGN.md`, `docs/DESIGN_SYSTEM.md` |
| Required CI checks on the merged head (`880048d`) | Passed | `backend` (822 passed, 10 skipped), `web`, `e2e`, `secrets`, Vercel |
| Production serves the new design | Live verified | Screenshots of the deployed site (Overview light and dark, Data Journey, Trust Centre); the deployed HTML contains the new Overview heading |
| Production reads live Snowflake | Live verified | Live acceptance suite against production: 30 passed in the full run, and the readiness test that assumed local mode (production hides account details from anonymous readiness, by design) passed once corrected (every route shows `Live · Snowflake`, 8/8 metrics agree, SHACL conforms, R2RML columns verified, security headers, closed API docs, anonymous compare refused) |
| Local live stack after the redesign | Live verified | `make acceptance` against `make dev`: 31 passed; README screenshots recaptured from live data with `make screenshots` |
| Visual review | Done | Every page in light and dark at 1440 px and at 390 px on live data; clipped relationship names, legend entries and column names fixed (`abe08ee`) |
| Supabase sign-in, persistence and sign-out on the deployed site | **Confirmed by you (2026-12-18)** | You signed in with a magic link on production, saved a preference, confirmed it after a reload, and signed out (reported by you; the assistant cannot see your session). Anonymous denial paths verified separately (anonymous compare refused, forged token refused) |

Test results (2026-12-18): web unit 197 passed (27 files); e2e 108 passed, 11 skipped by project scope; live acceptance 31 passed locally; against production 30 passed plus the corrected readiness test; CI `backend` 822 passed, 10 skipped.

## Final status (2026-12-16)
Categories: **Implemented** (code exists) · **Locally tested** (automated tests pass) · **Live verified** (checked this week against live Snowflake or Supabase) · **Captured historical evidence** (a recorded run, not repeated) · **Optional** · **Unavailable** · **Pending external approval** (needs your action).

| Capability | Status | Evidence |
|---|---|---|
| One-command startup `make dev` (live) and `make demo` (fixture); clean Ctrl-C shutdown frees ports 3000 and 8000 | Live verified | Started from free ports; readiness reported `REVORA_API_READER` on `REVORA_DEV_WH`; ports free after stop |
| Identity "Revora — Enterprise Ontology & Semantic Intelligence" and the interactive architecture view on the Overview (flows, where each part runs, what it does not do, source files in Expert mode) | Implemented, locally tested | `architecture.test.tsx` (3 tests incl. axe and a check that every named source file exists) |
| Ontology 0.3.0: 8 classes incl. abstract classes, object properties with domain, range, inverse and transitivity, 4 datatype properties, class instances and inherited attributes in the Lab | Live verified | `test_reasoner.py`; Lab browser-checked on live data; 125 schema triples |
| OWL reasoning: bounded OWL 2 RL subset, asserted vs inferred with proofs | Live verified | `/api/v1/ontology/inferences`; not OWL 2 DL |
| SHACL: live data conforms (20 focus nodes); experiments run on an isolated copy and add exactly the expected violation | Live verified | `/ontology/shacl`, `/ontology/shacl/experiment`, live acceptance |
| R2RML: live mapping `ontology/mappings.r2rml.ttl` (10 maps, every column verified, 0 candidate or unknown) and fixture mapping `mappings.fixture.r2rml.ttl`; the live mapping over live rows equals the backend RDF view | Live verified | `test_r2rml.py`; live tests `test_live_mapping_columns_exist`, `test_live_mapping_over_live_rows_equals_the_backend_rdf_view` |
| Live incident labels use `INCIDENT_TITLE` | Live verified | Live acceptance API test |
| Ossie Studio: inspect, schema and Revora validation, compare and drift, proposals and reviews | Implemented, locally tested | Validate and compare need a signed-in analyst (anonymous visitors get 403 and a sign-in prompt, by design) |
| Ossie interoperability: model-level metrics survive export → import; table-scoped metrics become `custom_extensions` and are not recreated as native metrics | Captured historical evidence | Batch 002 11/11, Mission 9 13/13 (`GOVERNANCE.OSSIE_RT_TEST_LOG`), shown in `/studio/interop`; proven for what was tested, not universally |
| Semantic View `SEMANTICS.SERVICE_HEALTH_V2`: 8 native metrics 5/4/1/2/1/1/1/2, each reconciled with CORE (8/8) | Live verified (values); captured historical evidence (creation) | `/api/v1/incidents/summary/native`, query IDs in the UI |
| Snowflake counts 4/5/6/5, 16 relationships, 20 entities | Live verified | Live suite 10/10 |
| Auth hardening from PRs #35–#37 (same-origin sign-in and sign-out, Referrer-Policy, local-scope sign-out, hydration gating) | Implemented, locally tested | On `main` |
| Supabase: 4 tables, RLS on all, 8 policies, access-token hook, administrator assigned; anonymous reads see 0 rows; anonymous writes 403; forged token 401 | Live verified (denial paths) | API probes 2026-12-16 |
| Supabase persistence with a real signed-in session (proposal, preference, survive refresh and restart) | Confirmed by you | Earlier, a proposal (`prop_f1b7b2babb6335fc`) and a preference were saved locally; on 2026-12-18 a preference was saved on production and survived a reload, then you signed out (reported by you) |
| Proposal review | Pending external approval (optional): a second account, since authors cannot review their own proposals | — |
| `snowflake/admin/011` PUBLIC hardening (Cortex, ML, AI functions) | Live verified done | No PUBLIC grant matches CORTEX, LEARNING or AI FUNCTIONS. The remaining PUBLIC grants (AI gateway, compute pools, Copilot, ML user, sample data) are optional hardening |
| `snowflake/admin/012` removal of the temporary inspection key and role and of the unused `REVORA_API_SVC` keys | **Pending external approval**: run in Snowsight; then local recon and production key files and their Keychain items are deleted | `tests/test_snowflake_admin_scripts.py` pins its scope; the development identity is untouched |
| `REVORA_API_SVC` | Disabled by you; must stay disabled | — |
| Vercel hosting (Services) | **Live** at https://revora-ivory-seven.vercel.app (2026-12-16): 20/20 live checks, backend private, Snowflake through `REVORA_API_VERCEL_SVC`. Sign-in, a saved preference and sign-out on the deployed site were confirmed by you on 2026-12-18 | `docs/VERCEL_DEPLOYMENT.md` |
| AI models, Cortex, Snowflake Business Ontology | Unavailable by decision | Never faked in the UI |

Test results (2026-12-16): backend 766 passed, 11 skipped (opt-in live tests), ruff and mypy clean, OpenAPI drift none; live backend suite 10 passed; web unit 191 passed (26 files; the governance test that flaked under load now waits for the verdict and passed under CPU stress); e2e 108 passed, 11 skipped by project scope; live acceptance 31 tests (28 UI plus 3 new API checks; 12 screenshot tests run only with `make screenshots`).

## Final product refocus (2026-12-16, superseded by the table above)
| Area | State | Evidence |
|---|---|---|
| Single-command local startup | Done | PR #38 |
| Ontology Lab, Ossie interoperability, Snowflake journey, navigation | Done, live data | PR #38, #39 |

## Verified cloud state (live read-only inspection, 2026-12-14)
Full report with query IDs: `docs/SNOWFLAKE_RECONCILIATION.md`. Labels used from now on: **locally implemented**, **locally tested**, **deployed to Snowflake**, **verified in Snowflake**.

| Item | State |
|---|---|
| Access used | Your user, via a named key pair restricted to the temporary read-only role `REVORA_RECON_RO`, expiring 2026-12-21. Read-only statements only |
| Schemas, `CORE` tables (4/5/6/5 rows), `ONTOLOGY.CLASSES`, `ONTOLOGY.ENTITY_RELATIONSHIPS` | Deployed and verified. **`ENTITY_RELATIONSHIPS` is a view.** The repo holds no DDL for any of these (created by hand) |
| Registry | Deployed and verified. `OSSIE_RT_FIXTURE`/002-r2 and `SERVICE_HEALTH_V2`/003-r1; stored hashes equal recomputed hashes and the Git models |
| Test log | Batch 002: 11/11 PASS (verified). Batch 003 on 2026-12-10: V02 ERROR (no CREATE SEMANTIC VIEW on `QUALITY` for SYSADMIN). **Mission 8 run, 2026-12-14 20:19 (ACCOUNTADMIN): C01, P00, V00–V05, R01 all PASS, verified read-only (Q21, Q22).** **Mission 9 run, 2026-12-14 20:48 (ACCOUNTADMIN): D00, V06–V10, D99 all PASS, one run only, verified read-only (§7, Q35, Q36)** |
| Semantic views | `SERVICE_HEALTH`, `SERVICE_HEALTH_OSSIE_TEST`, `QUALITY.OSSIE_RT_FIXTURE`, `QUALITY.OSSIE_RT_FIXTURE_GEN2` verified unchanged since 2026-12-10 (R01, Q24). **`QUALITY.OSSIE_RT_SERVICE_HEALTH_V2` deployed 2026-12-14** (V02; 8 native DERIVED_METRICs, V03; values 5/4/1/2/1/1/1/2, V04); existence and its 8 metrics confirmed independently from `ACCOUNT_USAGE` (Q32, Q33). **`SEMANTICS.SERVICE_HEALTH_V2` deployed 2026-12-14 20:48** (V06; 8 native metrics, V07; 5/4/1/2/1/1/1/2, V08; export equal to Git, V09 plus local compare PASS; protected views unchanged, V10, D99). Not visible to the inspection role (privilege limitation, Q38); **`ACCOUNT_USAGE` confirms the view and its 8 metrics (Q47, Q48, 2026-12-14 21:48 PST)** |
| Source data | Verified: the eight V2 expressions on `CORE.INCIDENTS` give 5/4/1/2/1/1/1/2 |
| `REVORA_DEV_ROLE` | Deployed, but **granted to no user or role**, so it cannot be activated. The user name is a lowercase name containing a dot and must be double-quoted in grants. Correction prepared (`snowflake/admin/005`, not executed) |
| Backend service role/user, `backend/.env` | **Deployed and verified in Snowflake (2026-12-14 22:13 PST)**: `REVORA_API_SVC` and `REVORA_API_DEV_SVC` with `REVORA_API_READER` (21 grants, no grant option, no secondary roles). The live API served real data through the development identity; the native metrics equal CORE (`docs/SNOWFLAKE_RECONCILIATION.md` §8). The production key has not been used yet (Render not deployed) |
| Your user | Default warehouse `COMPUTE_WH` does not exist. Left unchanged by your decision |
| Resource monitor | `REVORA_DEV_MONITOR`, deployed 2026-12-10 and attached to `REVORA_DEV_WH` (verified, Q31): 5 credits monthly, NOTIFY 50 %, SUSPEND_IMMEDIATE 100 %, 0.70 used. **Differs from the 2026-12-14 proposal (NOTIFY 75 %, SUSPEND 100 %); not modified, by your instruction** |

## Verified local environment (macOS 26.6.2, arm64)
| Tool | Status |
|---|---|
| Node.js | v24.13.0 ✅ |
| npm | 11.6.2 ✅ · pnpm ❌ · yarn ❌ |
| Bun | 1.4.3 ✅ |
| Python | 3.13.9 (Anaconda) ✅ |
| uv | 0.13.1 ✅ (will manage the backend env; Anaconda is left untouched) |
| git | 2.39.5 ✅ (global identity set) |
| GitHub CLI | 2.103.3 ✅ (logged in) |
| Docker | 29.9.2 CLI ✅ · daemon not responding (Docker Desktop likely not running) |
| psql | 16.11 ✅ |
| Snowflake CLI (`snow`) / SnowSQL | ❌ not installed |
| Vercel CLI | not installed globally; run on demand with `npx vercel` (69.4.0 used for `vercel build`) |
| Java | ❌ not installed (not needed) |
| Python libs | pydantic ✅ · fastapi, rdflib, pyshacl, snowflake-connector ❌ (installed per-project in Phase 2) |
| Snowflake config on disk | none (`~/.snowflake` absent) |

## Workspace
- `~/Revora` (`~/revora` resolves to the same folder; the filesystem is case-insensitive). It was empty before Phase 1.
- Git repository initialised in `~/Revora` on 2026-12-10. Published on 2026-12-11, with your authorisation, as the public repository https://github.com/Sreevarshann/Revora (remote `origin`, branch `main`).
- No unrelated repositories were read or modified.
- Commit attribution audit: user-level Claude Code settings already disable attribution (`attribution.commit/pr = ""`, `includeCoAuthoredBy = false`). No global git hooks path, commit template or init template is set. The same settings are also pinned in `.claude/settings.json`, and the rules are recorded in `CLAUDE.md`. To do at `git init`: add a `commit-msg` hook that rejects AI co-author or attribution trailers.

## Snowflake — verified state (you created this manually in Snowsight; reported 2026-12-10)
_The account locator is deliberately kept out of this file because the repo may become public. Region and version are enough for engineering decisions._

| Item | Verified value |
|---|---|
| Region | `AWS_US_WEST_2` |
| Snowflake version | 10.44.101 |
| Dev warehouse | `REVORA_DEV_WH`: X-Small, AUTO_SUSPEND 60 s. `REVORA_DEV_MONITOR` attached (verified 2026-12-14 via `ACCOUNT_USAGE.RESOURCE_MONITORS`; an earlier "null" reading was a `SHOW` visibility limit, see `docs/SNOWFLAKE_RECONCILIATION.md` §6) |
| Database | `REVORA_DB` |
| Schemas | `RAW`, `CORE`, `ONTOLOGY`, `SEMANTICS`, `INTELLIGENCE`, `GOVERNANCE`, `QUALITY` |

**Seed data (small hand-built set):**
| Object | Rows |
|---|---|
| `CORE.DEPARTMENTS` | 4 |
| `CORE.APPLICATIONS` | 5 |
| `CORE.CLOUD_RESOURCES` | 6 |
| `CORE.INCIDENTS` | 5 |
| `ONTOLOGY.ENTITY_RELATIONSHIPS` | 16 |

**Semantic View and Apache Ossie milestones:**
1. ✅ `SEMANTICS.SERVICE_HEALTH` created. Its metrics are queryable: 5 total incidents, 4 unresolved. **This is the protected reference view, and Revora scripts never replace or drop it.**
2. ✅ `SYSTEM$READ_OSSIE_YAML_FROM_SEMANTIC_VIEW` export works, and the output declares Ossie/OSI **0.1.1**.
3. ✅ `SYSTEM$CREATE_SEMANTIC_VIEW_FROM_OSSIE_YAML` import into `SERVICE_HEALTH_OSSIE_TEST` succeeds.
4. ❌ **Open defect:** metrics on the imported view **can't be queried**. `DESCRIBE SEMANTIC VIEW` shows the original metric expressions stored inside an OSI/Snowflake *custom extension* rather than recreated as native metrics. Export → re-import is therefore **lossy for metrics** as things stand. Investigation is in Step 002.
5. ⏳ The DDL and exported YAML of `SERVICE_HEALTH` aren't in Git yet. Batch 002 captures them.

**Not yet set up or verified:** account budget (AI/serverless spend), least-privilege app role, service user, Cortex AI enablement, Business Ontology visibility.

## Account capability matrix
| Capability | Docs status | In our account? |
|---|---|---|
| Semantic Views | GA | ✅ created and queried |
| Ossie import/export procedures | Preview (all accounts), Ossie 0.1.1 only | ✅ verified: model-level metrics survive export → import as native DERIVED_METRICs (batch 002, 11/11). ⚠️ Table-scoped metrics still become extensions |
| Business Ontology (Horizon) | Preview, phased rollout | ⏳ |
| Cortex Search | Available | ⏳ |
| Cortex Agents | GA | ⏳ |
| Managed MCP server | GA | ⏳ |
| Cortex AI enabled on trial | Disabled by default on self-service trials | ⏳ |
| Cross-region inference setting | — | ⏳ |
| Edition / region / trial balance / end date | — | ⏳ |

## Decisions made
1. Ossie definitions target the **0.1.1** released spec (the only version Snowflake imports). The 0.3 draft is tracked, not adopted.
2. OWL/SHACL and Ossie/Semantic Views are separate layers joined by a checked R2RML mapping.
3. Business Ontology is optional. Nothing depends on it.
4. Phases 2–3 need no Cortex AI credits.

5. `SEMANTICS.SERVICE_HEALTH` is the immutable reference. Ossie experiments go into separately named views and never reuse its name, because the import procedure *replaces* any view with the same name.
6. All Revora SQL scripts are idempotent: `CREATE ... IF NOT EXISTS`, `MERGE` for seeds, and no `CREATE OR REPLACE` on existing objects.
7. Schema names follow what you created (`SEMANTICS`, `INTELLIGENCE`, ...). `ARCHITECTURE.md` has been updated to match.

## Open decisions for you
1. ~~Run SQL batch 002~~ done (11/11). **Batch 003 V02 privilege**: see below.
2. Whether to enable AI features on the trial (requires adding a payment method; this is your decision only).
3. ~~`git init` locally~~ done. **Create the GitHub repository** (name, private or public) and authorise the first push. Nothing has been pushed.
4. License (MIT / Apache-2.0) before publishing.

## Step 002 — Ossie metric round-trip: status by evidence level
**Implemented locally**
- Corrected model `semantic/fixtures/ossie_rt_fixture.ossie.yaml`: Ossie 0.1.1, model-level metrics `total_incidents`, `unresolved_incidents`, `critical_incidents` (P1), `other_incidents` (not P1).
- Batch `snowflake/batches/002_ossie_metric_roundtrip.sql`, revision **002-r2**: 11 gated tests (T00–T10), a model registry, a test log, and a separate read-only capture section.
- `tools/ossie_check.py` **v0.3.0** (Step 003): `validate`, `embed-check`, `sql-safety`, `simulate`, `compare` (`--mode export|version`), `diff` (alias), `results`.
  - Coded findings and `--json-out` reports.
  - Exit codes: 0 = pass, 1 = findings, 2 = tool or input error.
  - New lint rules: duplicate names, relationship keys must be the target's primary/unique key, no aggregate-of-metric, metric/field name collision.
  - Extension-only detection matches a real metric object inside extension data, not just the name in text.
  - SERVICE_HEALTH and SERVICE_HEALTH_OSSIE_TEST can never be import targets.
- `tests/test_ossie_check.py`: 23 stdlib unittest cases.
- `snowflake/captures/README.md`: exact files to save from each Snowsight run, plus the commands that evaluate them.
- `docs/PRODUCT_EXPLORER_STUDIO.md` §4: implementation plan (security model, backend layout, API contract, inheritance, milestones M1–M7).
- Official Ossie 0.1.1 JSON Schema vendored and pinned: `vendor/ossie-0.1.1/` (commit `faf58105…`, SHA-256 recorded).
- Docs: `docs/OSSIE_ROUNDTRIP.md` (root cause, audit, residual risks) and `docs/SERVICE_HEALTH_V2_MIGRATION.md` (strategy only).

**Locally validated (2026-12-10)**
- The fixture passes the **official 0.1.1 JSON Schema** plus Revora lint.
- The YAML embedded in the SQL is byte-identical to Git (expected registry SHA-256 `a75b8310…ece8f`).
- SQL safety: no destructive, account or security DDL; no writes to SEMANTICS, CORE or ONTOLOGY; imports only into QUALITY with allow-listed names.
- Simulation (SQLite over the seed rows): 5 / 4 / 2 / 3, consistent with the five synthetic incidents.
- `python3 -m unittest tests/test_ossie_check.py`: **23/23 OK** (2026-12-10).
- Negative tests are rejected correctly: dataset-level metrics (by the schema), import into SEMANTICS, a disallowed model name, GRANT, writes to CORE, DELETE, a wrong expected value.

**Successfully executed in Snowflake**
- You did these manually: the environment, schemas and seed data, `SEMANTICS.SERVICE_HEALTH` (5 total / 4 unresolved), an Ossie export (0.1.1), and an Ossie import into `SERVICE_HEALTH_OSSIE_TEST`.
- Batch 002 (002-r2) was run by you. Evidence: `snowflake/captures/002/reported_results.md`.

| Test | What it checks | Status |
|---|---|---|
| T00 | SERVICE_HEALTH baseline `created_on` | ✅ PASS |
| T01 | Fixture rows (5/4/2/3, no orphans) | ✅ PASS |
| T02 | Gen-1 import (sha256 `a75b8310…ece8f` = Git model) | ✅ PASS |
| T03 | Gen-1: 4 native `DERIVED_METRIC`s | ✅ PASS |
| T04 | Gen-1 metrics queryable | ✅ PASS |
| T05 | Gen-1 values 5/4/2/3 | ✅ PASS |
| T06 | Gen-1 export (Ossie 0.1.1) | ✅ PASS |
| T07 | Gen-2 import from the export | ✅ PASS |
| T08 | Gen-2: 4 native `DERIVED_METRIC`s preserved | ✅ PASS |
| T09 | Gen-2 values 5/4/2/3 | ✅ PASS |
| T10 | SERVICE_HEALTH `created_on` unchanged | ✅ PASS |

**Verdict: ROUND-TRIP VERIFIED (11/11) for the tested fixture.** Evidence: `snowflake/captures/002/test_log_summary.md` (your report) and `reports/local/batch002_results.report.json`. Scope: two datasets, one relationship, four COUNT/SUM model-level metrics. This is **not** a claim that every Ossie feature is lossless (see `docs/OSSIE_ROUNDTRIP.md`).

**Not yet verified**
- Expression-level fidelity of the gen-1 export text with `compare --mode export` (needs `gen1_export.yaml`, batch 003 A4). Behavioural fidelity is already proven by T08/T09.
- The `CORE.INCIDENTS` STATUS vocabulary and the exact resolved rule. Batch 003 V01 asserts it.

**Verified informational result:** derived metrics work with a dimension across the relationship (Section 6: Helix 2/1, Orbit 2/2, Quill 1/1, matching the expected values).

**Blocked or unsupported**
- **Unsupported by design:** table-scoped metrics in portable Ossie 0.1.1 (no dataset-level metrics). Snowflake exports them as extensions and doesn't rebuild them on import. This is why `SERVICE_HEALTH_OSSIE_TEST` can't be queried.
- **Prepared, awaiting your execution:** `SERVICE_HEALTH_V2` (`semantic/service_health_v2.ossie.yaml`, batch 003). Promotion to SEMANTICS is gated in SQL on Batch 002 = 11/11 PASS.

> The Apache Ossie round-trip is **not** described as functional until T08 and T09 (generation 2) pass in Snowflake.

## Batch 003 (003-r1): partial run, reported by you on 2026-12-10
| Item | Result |
|---|---|
| Section B (registry MERGE) | ✅ PASS (1 row inserted) |
| V00 protected-view baseline | ✅ PASS |
| V01 source data contract | ✅ PASS |
| V02 rehearsal import into `QUALITY` | ❌ **ERROR**: role `SYSADMIN` lacks the privilege to create a semantic view in `REVORA_DB.QUALITY` |
| V03–V05 | not run (they would report BLOCKED) |
| Section D | not authorised, not run |

**SERVICE_HEALTH_V2 is NOT verified.** The expected values (5/4/1/2/1/1/1/2) are source-data counts, not V2 results.
The fix is a privilege decision for you, not something to work around: either run V02 as the role that owns `QUALITY`, or grant `CREATE SEMANTIC VIEW` on schema `REVORA_DB.QUALITY` to the role you use. V02 can be rerun on its own; it only appends log rows and replaces Revora's own rehearsal view.

## Batch 003 rehearsal: verified in Snowflake (Mission 8, 2026-12-14 20:19 PST)
`snowflake/worksheets/mission8_controlled_execution.sql` (m8-r1), run once by you as ACCOUNTADMIN: **9/9 PASS** (C01, P00, V00–V05, R01). Read back over the read-only connection with query IDs in `docs/SNOWFLAKE_RECONCILIATION.md` §6. `QUALITY.OSSIE_RT_SERVICE_HEALTH_V2` exists with 8 native metrics equal to `CORE` (5/4/1/2/1/1/1/2); `SERVICE_HEALTH` reconciles (TOTAL 5, OPEN 4); all four pre-existing views and the registry hash are unchanged. **SERVICE_HEALTH_V2 is verified in its QUALITY rehearsal; promotion into SEMANTICS (Section D) followed in Mission 9 (next section).**

## SERVICE_HEALTH_V2 promotion: verified in Snowflake (Mission 9, 2026-12-14 20:48 PST)
`m9-r1`, run once by you as ACCOUNTADMIN: **13/13 PASS, verdict PROMOTED**. Read back over the read-only connection (query IDs in `docs/SNOWFLAKE_RECONCILIATION.md` §7): exactly one run (7 new log rows), registry hash unchanged, all five pre-existing semantic views unchanged, monitor unchanged. Snowflake's export is saved as `snowflake/captures/003/service_health_v2_export.yaml` and compares equal to the Git model (8/8 `NATIVE_EQUAL`). **Do not rerun the worksheet.** Limitation: the inspection role cannot query the new view; its values were checked by V08 as ACCOUNTADMIN.

## Next step
**Actions A and B are done.** A live bug was found and fixed on 2026-12-15: the graph failed against Snowflake (`DATA_CONTRACT_MISMATCH`), because the relationship view uses `SOURCE_CLASS`/`TARGET_CLASS` and camelCase property names. The fix adds explicit codes (`OWNEDBY`, and `SUPPORTS` as an inverse code of `runsOn`) and a live regression test. Next comes the UI redesign; public deployment (C, D) is on hold until it is finished, by your decision. Supabase (B) and the recon-key removal (E) can happen at any time.

| Piece | Evidence level (2026-12-15) |
|---|---|
| Service identities `REVORA_API_SVC` (production) / `REVORA_API_DEV_SVC` (local) | **Verified in Snowflake** (worksheet run by you; §8 S1–S7). Optional PUBLIC-role hardening prepared: `snowflake/admin/011` (S9) |
| Native Semantic View metrics endpoint (`/api/v1/incidents/summary/native`) | **Verified live** (local API on live Snowflake): equal to CORE, query IDs returned, cache works (§8 S10) |
| Supabase sign-in, JWT verification (JWKS ≤ 600 s, no key memoisation), RLS migration, proposals, reviews (API and Studio UI), preferences (API and Account UI) | **Project live (free plan; migration, hook, ES256, URLs done by you).** Anonymous and denial paths verified against the real project (`docs/SUPABASE_AUTH.md`). A real signed-in session is pending your sign-in |
| Trusted-proxy client addresses, SYSADMIN refusal, Render Blueprint, deployment config tests | Locally tested (`docs/DEPLOYMENT.md`) |
| Vercel (Services) | Live at https://revora-ivory-seven.vercel.app; see `docs/VERCEL_DEPLOYMENT.md`. Render: not used (config kept) |
| UI redesign: Concept C · Canvas (chosen 2026-12-15), integrated across every page | **Built locally; awaiting your final approval.** Canvas design system, five-area journey (Overview, Explore, Investigate, Semantic Studio, Governance), Guided/Expert levels, glossary explanations, optional guided tour, new Trust centre (`/governance`). Prototypes removed. Checked in the browser at desktop, tablet and phone widths, light and dark, on live Snowflake data (`docs/UI_REDESIGN.md`). Not merged; not deployed |
| Temporary inspection key `REVORA_RECON_KEY` / `REVORA_RECON_RO` | Still present (expires 2026-12-21); removal SQL ready (action E) after A is verified |
| `ACCOUNT_USAGE.SEMANTIC_VIEWS` listing of `SERVICE_HEALTH_V2` | **Verified** (Q47, Q48): listed with its 8 metrics |

Section D is done (m9-r1, verified 13/13). **Never rerun it.** After each action, Claude runs the verification listed under that action, then the production checks in `docs/LIVE_DEPLOYMENT_SEQUENCE.md` stage 7. Cost and trial notes: `docs/COST.md`. Cortex and Business Ontology decision: `docs/SNOWFLAKE_AI_AND_ONTOLOGY.md`.

## Application milestones (sprint of 2026-12-10)
Evidence levels: **Verified locally** means automated tests and/or a manual browser check ran on this machine. **Implemented, not verified against Snowflake** means the code exists and is tested with fakes or fixtures only.

| Milestone | State | Evidence | Commit |
|---|---|---|---|
| Git foundation and commit-msg hook | Done | Verified locally (hook rejects AI attribution) | `c1f74d4` |
| A. FastAPI backend (health, errors, request ids, security headers, CORS, settings validation) | Done | Verified locally: pytest 61 passed / 3 skipped (live tests opt-in); ruff, mypy --strict clean | `c383710`, `ac4fd19` |
| B. Read-only Snowflake repositories | Implemented | Unit-tested with a fake connector only. **Not verified against Snowflake**: no service user or credentials are configured | `c383710` |
| C. Ontology engine (hierarchy, cycles, validation, traversal, explained paths) | Done | Verified locally (unit and API tests). Since M3: ontology v0.2.0 with disjointness and inverses, plus a bounded OWL 2 RL *subset* reasoner (not OWL 2 DL) with explanations, at `/api/v1/ontology/inferences`; see `docs/ONTOLOGY_REASONING.md`. Fixture only | `c383710`, M3 commit |
| D. Next.js shell (Porcelain & Ink, light and dark, skip link, mobile nav) | Done | Verified locally: build, tsc, eslint, axe on Overview, browser check at 1440×900 | `a67cb79` |
| E. Ontology Explorer | Done | Verified locally: reducer, layout and component tests; browser check (select, expand, focus, path, filters) | `a67cb79` |
| F. Ossie Studio (library, inspector, compare, round-trip lab; import disabled) | Done | Verified locally against fixture data and committed YAML; round-trip evidence comes from the transcribed Snowflake capture | `c383710`, `a67cb79` |
| G. Explainable intelligence (incident impact, application health, department exposure) | Done on fixture | Verified locally on fixture data. Metric SQL mirrors the V2 definitions; it has not run against Snowflake | `c383710`, `a67cb79` |
| H. Tests and security | Done | 61 backend + 25 Ossie checker + 29 web tests; pip-audit and npm audit report no known vulnerabilities; proxy allow-list tested | all |
| I. Developer experience (Makefile, CI, OpenAPI drift check) | Done locally | `make check` passes; GitHub Actions CI (backend, web, gitleaks secrets scan) is green on `main` | `43c0425`, `1cd2c91` |

| SHACL validation (`ontology/shapes.ttl`, pySHACL, `/api/v1/ontology/shacl`, System page and Explorer inspector) | Done on fixture | Verified locally: 13 backend SHACL tests (each shape fires and does not over-fire), 3 web tests incl. axe, browser check of System → Explorer link. The fixture has one planted violation (A-FERRO, no owner). Not yet run on Snowflake data | `feat(ontology): validate the entity graph with SHACL shapes` |

| R2RML mapping and Model Bridge (`ontology/mappings.r2rml.ttl`, `/api/v1/ontology/bridge`, `/bridge` page) | Done | Verified locally: applying the mapping to the fixture rows yields exactly the backend's RDF view (106 triples); 6 mutation tests show each check (R001–R008) fires; bridge served from Git even with Snowflake unconfigured; web test incl. axe; browser check. 5 columns verified in Snowflake, 12 are contract candidates. Not executed against Snowflake | `feat(ontology): add R2RML mapping and model bridge` |

| Frontend revamp, Gates 1–2 (tokens, product mark, grouped shell with rail and accessible drawer, command palette, overflow fixes, Explorer full screen and phone sheet) | Partial | Verified locally: 42 web tests incl. axe on the shell; 0 px overflow across 9 routes × 6 widths; canvas widths measured. 51/800 checkpoints done. Remaining gates are listed in `docs/FRONTEND_AUDIT.md` | `a3a6466`, `c588f82` |

| Engineering milestones M3–M15 (reasoner, SHACL bounds, R2RML R009, Ossie proposals, data contract and dry run, intelligence fixes, AI tool boundary, stdio MCP server, rate limits, property and fuzz tests, benchmarks, CI hardening, container artifacts) | Done locally | Verified locally: 352 backend + 44 web tests; CI green; fixture data only. Details and commits in `docs/LOCAL_ENGINEERING_COMPLETION.md` | `85af681`…`1f387fe` |

| UI clarity redesign (monochrome tokens, Explorer Simple/Explore/Expert modes, sectioned Inspector with deterministic guided questions, Studio contains/valid/changed with proposals, added/removed/modified/unchanged diff summary, Overview) | Done on fixture | Verified locally: `make check` green (352 backend, 60 web tests incl. axe with the inspector open); browser checks with 0 px overflow on 7 routes × 8 widths (360–1920). Not a WCAG conformance claim; editor proposal flow not exercised in the browser. Details in `docs/UI_CLARITY_REDESIGN_REPORT.md` | `feat(web): …` (this change) |

| Mission 4: end-to-end quality (Playwright on a production build: journeys A–J, keyboard-only, editor proposal path, axe in both themes, phone readability, responsive sweep, performance budgets, browser-side security; CI e2e job) | Done on fixture | Verified locally: 152/152 Playwright passes over two full runs, 66 web unit tests, pip-audit and npm audit clean; the CI e2e job passed on GitHub (run 48807878521). 9 UI bugs fixed (keyboard, contrast, heading, target size, phone readability). Fixture and offline-stack only, never live Snowflake. **Not release-ready**: live Snowflake, production auth and deployment remain unverified. Details in `docs/END_TO_END_QUALITY_REPORT.md` | `ad290f0`…`ab83474` |
| Mission 5: security, ontology, semantic and API hardening (feature branches and PRs #2–#13 through the four required checks) | Done on fixture | 14 defects fixed, each with a regression test: API error envelope and production surface, a server-path disclosure in validation reports, CSP headers, request ids, traversal order, duplicate Ossie model names (validate, compare, diff), Snowflake truncation never reported, unordered bounded reads, fixture/live order, a dead Studio download link, proxy headers. Added: route-wide auth and minimum-role tests, G008/G009, Q014, four evidence-backed assistant tools, an optional tamper-evident proposal log. Fixture only; the new Snowflake SQL has not run live. Details in `docs/MISSION_5_ENGINEERING_REPORT.md` | `232fc0a`…(this change) |
| Mission 6: Snowflake readiness, auth contract, proposal storage integrity, tool evidence, breaking changes (PRs #14–#17 through the four required checks) | Done on fixture | 12 defects fixed with regression tests: `HASH(*)` ordering ties, silently partial catalogue reads, key-load misdiagnosis, no read-only statement guard, IdP outage reported as bad token, loose `sub`, two false-pass tests, partial/torn/concurrent log writes, stale-edit lineage, insight tools without evidence. Added Batch 003 V02–V05 static parity tests, breaking-change classification with metric lineage. No live Snowflake. Details in `docs/MISSION_6_ENGINEERING_REPORT.md` | `c58815a`…(this change) |
| Mission 7: security hardening and adversarial testing (PRs #18–#23 through the four required checks) | Done on fixture | 11 findings from local reproduction: 6 confirmed vulnerabilities (proxy streamed-body DoS, MCP error leak, Unicode tag smuggling past the AI guard, duplicate YAML keys stored as validated, unauthenticated metrics label growth, hidden-key value overwrite), 2 reliability defects (proxy byte rewriting, checker stdout race), 3 hardening items (no proxy redirects, bounded MCP echo, pinned gitleaks digest). Each one has a regression test that fails on the old code. Added an injection corpus, security property tests and CI policy tests. No penetration test, no live Snowflake, no model red-team. V02 blocker unchanged. Details in `docs/MISSION_7_SECURITY_REPORT.md` and `docs/security/THREAT_REGISTER.md` | `f936b0c`…(this change) |

**Not started:** Cortex Search, Cortex Agents, any model provider, deployment. MCP exists only as a local stdio server (`docs/MCP_SERVER.md`). The milestones are tracked in `docs/ENGINEERING_STATE.md`. **Next:** your decisions on a Snowflake service user for the live read path, an IdP, and a production proposal store; meanwhile, local work on a data-quality UI and a human screen-reader pass.

