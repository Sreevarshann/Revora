# Mission 5: audit and plan

Written at the start of Mission 5 (2026-12-12) from the code, tests and CI as they stood at
`8eea2c1`. Outcomes are in `docs/MISSION_5_ENGINEERING_REPORT.md`.

## Baseline (measured, not assumed)

| Check | Result at `8eea2c1` |
|---|---|
| Backend pytest | 352 passed, 3 skipped (live Snowflake tests skip without credentials) |
| Ruff, ruff format, mypy (58 source files) | clean |
| `tools/ossie_check.py` unit tests | 25 passed |
| Web vitest | 66 passed |
| Playwright (Mission 4) | 87 cases; green in CI |
| Branch protection | `backend`, `web`, `secrets`, `e2e` required; PRs required; admins included |
| Working tree | clean except the owner's untracked `AGENTS.md` (left alone) |

## What already exists

- **API (FastAPI, 43 routes).** Ontology, graph (bounded neighbourhood, explained shortest path,
  search), incidents, intelligence (impact, health, exposure), semantic models (library, validate,
  compare, round trip, views, proposals), data quality and dry run, AI tool catalogue, system.
- **Auth.** OIDC bearer verification (RS256/ES256 only), four roles, dev principal refused in
  production; audit log for denials; rate limiting per client and for expensive routes.
- **Input safety.** Body limit middleware, untrusted-YAML pre-scan (no anchors, aliases or tags,
  depth ≤ 64), bounded query parameters, sanitized error envelope.
- **Ontology.** Structural checks O001–O018, a bounded OWL 2 RL subset reasoner with inferred facts
  kept separate from asserted ones, SHACL with triple/result/time limits, R2RML checks.
- **Ossie.** Pinned 0.1.1 schema plus lint V001–V037, comparison C001–C030, structural diff,
  immutable in-memory proposals with SHA-256 lineage.
- **AI/MCP.** Six typed read-only tools, an untrusted-data envelope with injection signals, a stdio
  MCP server on the same registry, and no model provider (`ai_provider="none"`).

## Gaps found in the audit

| Area | Gap | Priority |
|---|---|---|
| API errors | Unknown routes and wrong methods return FastAPI's `{"detail": ...}` without a request id | High |
| API exposure | `/openapi.json` is served in production (only `/docs` was hidden) | High |
| Headers | API responses have no anti-framing or CSP header | Medium |
| Logging | Caller request ids accepted with non-ASCII letters (`str.isalnum`) | Low |
| Auth coverage | No test proves every route requires authentication or pins its minimum role | High |
| Ontology data | Self-referencing edges and transitive (`dependsOn`) cycles are not reported; node-capped traversal depends on source row order; graph finding codes undocumented | Medium |
| Ossie | Model names that differ only in case pass validation, and comparison silently keeps only one | High |
| Governance | Proposals vanish on restart | Medium |
| AI tools | No tools for classes, paths, models or metric definitions | Medium |
| Data source | (found during the mission) truncation never reported against Snowflake; unordered bounded reads; fixture/live incident order differ | High |
| Frontend | (found during the mission) Studio download link dead; proxy drops `Retry-After` and export headers; findings lack severity | High |

## Plan and order

Security first, then correctness, then completeness. One branch and PR per coherent change set,
one commit per independently testable change, every PR through the four required checks.

1. Security hardening of the API edges, with regression tests (`fix/api-security-edges`).
2. Graph integrity findings and deterministic traversal (`feat/graph-integrity`).
3. Duplicate Ossie model names (`fix/ossie-duplicate-models`).
4. Optional local proposal persistence, tamper-evident (`feat/proposal-persistence`).
5. Evidence-backed assistant tools (`feat/assistant-tools`).
6. Data-source truncation and ordering (`fix/source-ordering`).
7. Frontend integration fixes (`feat/web-finding-severity`, `fix/studio-export-link`).
8. Documentation and state.

## Test strategy

- A regression test for every fixed defect, written to fail on the old behaviour (several fakes
  were tightened so they behave like the real system, e.g. the Snowflake cursor now honours LIMIT).
- Route-wide guards derived from the OpenAPI schema, so a new route cannot skip auth unnoticed.
- Property-style checks where an oracle exists (cycle detection against brute-force reachability).
- Browser checks in the preview and Playwright for anything a user clicks.

## Needs the owner (not attempted)

- A read-only Snowflake service user, so the live read path (and the new ordered, truncation-aware
  SQL) can be run for real. Batch 003 V02 stays blocked by a role privilege.
- An identity provider for browser sign-in.
- A production store for proposals (the new log is for development and test only).
- Anything billable, any deployment, any GitHub settings change.
