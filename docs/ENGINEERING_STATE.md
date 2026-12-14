# Engineering state (durable resume file)

Read this first when resuming the engineering milestones. Update it after every milestone step.

## Current position
- **Current milestone:** M0–M16 DONE. Queued mission 1 (UI clarity redesign) DONE, see `docs/UI_CLARITY_REDESIGN_REPORT.md`. Queued mission 2 (Mission 4, end-to-end) DONE, see `docs/END_TO_END_QUALITY_REPORT.md`. Mission 5 (security, ontology, semantic, API) DONE, see `docs/MISSION_5_ENGINEERING_REPORT.md`. Mission 6 (Snowflake readiness, auth contract, storage integrity, tool evidence, breaking changes) DONE, see `docs/MISSION_6_ENGINEERING_REPORT.md`. Mission 7 (security hardening and adversarial testing) DONE, see `docs/MISSION_7_SECURITY_REPORT.md` and `docs/security/`.
- **Done:** M0 audit (`docs/security/THREAT_MODEL.md`, `docs/security/AUDIT_M0.md`). M1 fixes for F-02, F-03, F-04, F-07, F-08, F-09, F-10, F-11 and F-12, with regression tests in `backend/tests/test_security_inputs.py`. M2 auth (`docs/security/AUTH.md`). M3 bounded OWL 2 RL subset reasoner (`docs/ONTOLOGY_REASONING.md`). M4 SHACL bounds and shapes lint. M5 R2RML review (R009). M6 Ossie proposals (`docs/OSSIE_PROPOSALS.md`). M7 executable data contract and dry-run (`docs/DATA_QUALITY.md`). M8 intelligence counting fixes and data gaps. M9 provider-neutral AI boundary (`docs/AI_ARCHITECTURE.md`). M10 stdio MCP server (`docs/MCP_SERVER.md`). M11 rate limiting and metrics (`docs/OBSERVABILITY.md`). M12 property and fuzz tests. M13 local performance measurements (`docs/PERFORMANCE.md`). M14 CI hardening. M15 deployment artifacts (`docs/DEPLOYMENT.md`, not deployed). M16 final review (`docs/LOCAL_ENGINEERING_COMPLETION.md`, `docs/CHATGPT_HANDOFF.md`).
- **Open findings:** F-01 auth: server side done in M2; the browser sign-in flow is pending an IdP choice (`docs/security/AUTH.md`); F-05 rate limiting: app-level done in M11, gateway or shared store → M15; F-06 CI pinning: done in M14; branch protection enabled 2026-12-11; F-13 production auth/TLS requirements → M2/M15.

## Exact next step
No queued mission remains. Waiting on the owner for: a Snowflake service user (read-only) for the live read path, an IdP for browser sign-in, and a production proposal store. Local candidates meanwhile: a data-quality and dry-run UI, a human screen-reader pass, Firefox/WebKit e2e runs (needs a browser download), and trusted-proxy client keys for rate limiting once the hosting layer is known. Workflow: a feature branch and PR per coherent change, merged only after `backend`, `web`, `secrets` and `e2e` pass. Commit granularity: one independently testable change per commit (see the commit rules).

## Queued missions (in order, after M16)
1. **UI clarity redesign:** DONE. Report in `docs/UI_CLARITY_REDESIGN_REPORT.md`.
2. **Mission 4, end-to-end integration:** DONE. Report in `docs/END_TO_END_QUALITY_REPORT.md`.

## Milestones
| # | Milestone | Status | Notes |
|---|---|---|---|
| M0 | Repository and security audit, threat model | DONE | 14 findings; method and evidence in `docs/security/AUDIT_M0.md` |
| M1 | Critical fixes from M0 | DONE | 9 findings fixed, 94 regression tests; prod CSP checked in a browser |
| M2 | AuthN (OIDC-compatible abstraction) and server-side AuthZ (Viewer / Analyst / Semantic model editor / Administrator) | DONE (browser sign-in flow pending IdP choice) | Test identities only through test DI. Production must reject them. No fake login. |
| M3 | Advanced OWL (metadata, disjointness, inverses, a bounded reasoner with inferred facts separated from asserted) | DONE | OWL 2 RL subset (cax-sco, prp-dom/rng, prp-inv1/2, prp-trp, cax-dw), not OWL 2 DL. Checks O014–O018; 17 tests; `/api/v1/ontology/inferences` |
| M4 | SHACL hardening (limits, timeouts, tests) | DONE | Triple cap (503 `SHACL_LIMIT_EXCEEDED`), single-flight worker with deadline (503 `SHACL_TIMEOUT`, run reused, never duplicated), result cap with full counts, shapes lint S001–S004 (unknown class or path, SPARQL/AF features refused). 17 new tests |
| M5 | R2RML | DONE | Reviewed against v0.2.0. New R009: inferred-only properties may not be mapped from tables. A disjointness check is unnecessary; reasoning in `docs/ONTOLOGY_REASONING.md` |
| M6 | Ossie backend (edit validation, diff preview, immutable proposed versions, history, export; imports disabled) | DONE | In-memory bounded store (honestly labelled), EDITOR-only create, 409 on a changed parent, new `documentation` diff kind. 14 tests. No apply path |
| M7 | Data contracts, quality checks, safe ingestion with dry runs | DONE | Q001–Q013 from `contracts.py` only; `GET /data/quality`, `POST /data/dry-run` (analyst, `written: false`, bounded strict parser, existence checks skipped with a stated reason when the source is unavailable). 32 tests. Fixture-only |
| M8 | Intelligence explainability | DONE | Fixed double counting of inverse `ownedBy`/`owns` pairs (department exposure counted one app twice). Entities are counted once; output is sorted and order-independent; evidence is sorted; `data_gaps` states missing STATUS, SEVERITY or owner and how each was treated; shown in the UI evidence rail (browser-checked on A-FERRO). 7 tests |
| M9 | Provider-neutral AI architecture (unavailable state, typed tool registry, injection defences, limits) | DONE | Only the `none` provider (503 `AI_UNAVAILABLE`). 6 read-only typed tools with per-tool roles; untrusted-output envelope (hidden chars stripped, instruction-like text flagged, size cap); audit logs argument keys only. Hostile-fixture injection tests. 15 tests. No chat UI exists, so no AI claims |
| M10 | Read-only MCP server | DONE | Official SDK `mcp==2.3.0` (verified by introspection, `docs/RESEARCH_NOTES.md`), optional extra, low-level `Server`, stdio only, fixed role capped at analyst, Revora-side argument validation, readable `is_error` results, logs to stderr. 9 tests incl. a real stdio subprocess round trip. Not tried with a third-party client |
| M11 | Observability and rate limiting | DONE | Token buckets per client IP (all routes) and per subject (expensive routes); 429 + Retry-After; required in production. Route-template metrics (admin), route in logs. Per process only, and the proxy IP is shared (documented). 7 tests |
| M12 | Adversarial, property and fuzz tests | DONE | hypothesis 6.170.44 (dev). Reasoner fixed point, monotonicity, order independence and grounding; diff identity and symmetry; CSV round trip; guard cleanliness; random bodies and ids on every route (no unhandled 5xx); confusable ids. Found and fixed: hidden/control characters in dict keys passed the guard. 12 tests |
| M13 | Performance measurements | DONE | `scripts/bench.py` on synthetic 1k/10k/50k graphs (local laptop, not Snowflake). SHACL dominates (≈33 µs per triple), and the cap refuses graphs above ≈35k entities. Fixed: the reasoner budget counted asserted facts, so there were zero inferences at 50k. CI smoke budget test |
| M14 | CI hardening | DONE | 4 actions pinned to SHAs resolved via the GitHub API (checkout v4.4.0, setup-uv v6.8.0, setup-node v4.4.0, upload-artifact v4.6.2), `persist-credentials: false`, timeouts, concurrency cancels PRs only, CycloneDX SBOMs (cyclonedx-bom 9.0.2, npm sbom) as artifacts, scripts/ linted. Branch protection was enabled afterwards, on 2026-12-11 |
| M15 | Deployment artifacts (no deploy) | DONE | API and web Dockerfiles (non-root, healthchecks), hardened compose, dockerignores, opt-in Next standalone output. Images NOT built (no Docker daemon running); standalone web server smoke-tested locally. `docs/DEPLOYMENT.md` |
| M16 | Final review, `docs/LOCAL_ENGINEERING_COMPLETION.md`, `docs/CHATGPT_HANDOFF.md` | DONE | Audit F-01–F-17 statuses, threat model T20–T24, completion estimates (local ~85%, security ~70%, live Snowflake ~25%, production ~15%, overall ~60%), handoff with the required opening sentence |

## Standing constraints
- Synthetic data only. No employer material. Do not modify unrelated repositories.
- No live Snowflake SQL or mutations. No role or grant changes. No SERVICE_HEALTH_V2 creation. No ACCOUNTADMIN.
- No paid services (Cortex, Anthropic, OpenAI). No public deploys or exposed services.
- The account locator stays out of the repo. No credentials in commits.
- Git: the existing identity, Conventional Commits, no AI attribution, no history rewrites. Push only to `origin` (`Sreevarshann/Revora`, `main`).

## Last verified test results (2026-12-11, after M2)
- **Backend:** 352 passed / 3 skipped (live tests opt-in). ruff and mypy --strict are clean. The OpenAPI drift check passes.
- **Ossie checker:** 25 passed.
- **Web:** 44 passed. tsc, eslint and `next build` are clean.
- **Browser:** the production build (`next start`) loaded Explorer, Studio, Overview and the palette under the production CSP with no violations.

## Decisions
- The frontend redesign paused after Gate 2 by directive. The remaining gates resume after the engineering milestones.
- CSP keeps `'unsafe-inline'` for scripts: the App Router injects inline RSC scripts, and nonces would force dynamic rendering of every page. This is revisited at deploy time (M15).
- The frontend iframe width audit no longer works because of `frame-ancestors 'none'`. Mission 4 uses Playwright viewports instead.
- Breakpoints: the desktop shell starts at 1024 px, and the Explorer filter column appears only at 2xl (≥1536 px).

## Blockers
- None for M0. Snowflake-dependent verification stays blocked on a service user, which is out of scope without approval.
