# Engineering state (durable resume file)

Read this first when resuming the engineering milestones. Update it after every milestone step.

## Current position
- **Current milestone:** M0, the repository and security audit with a threat model. **Status: not started.**
- **Precondition met:** the frontend milestone (Gates 1–2) is finished, tested, committed and pushed. The remaining redesign work is recorded in `docs/FRONTEND_AUDIT.md` → "Still incomplete from the redesign".
- **Last commit on `main`:** `c588f82` feat(web): give the explorer a larger canvas, full-screen mode and phone sheet. This file's own commit follows it.

## Exact next step
Write `docs/security/THREAT_MODEL.md` and `docs/security/AUDIT_M0.md`:
- Inventory the entry points: FastAPI routes, the Next.js `/api/revora/[...path]` proxy and its allow-list, CLI scripts, and CI workflows.
- Map the data flows: browser → Next proxy → FastAPI → Snowflake or fixture.
- Identify trust boundaries and the STRIDE threats per boundary.
- Cross-reference OWASP ASVS 4.0.3 (V1, V4, V5, V7, V8, V12, V13, V14) and the OWASP API Security Top 10 (2023).
- Produce a findings table with severity, then feed the critical items into M1.

## Milestones
| # | Milestone | Status | Notes |
|---|---|---|---|
| M0 | Repository and security audit, threat model | TODO | |
| M1 | Critical fixes from M0 | TODO | |
| M2 | AuthN (OIDC-compatible abstraction) and server-side AuthZ (Viewer / Analyst / Semantic model editor / Administrator) | TODO | Test identities only through test DI. Production must reject them. No fake login. |
| M3 | Advanced OWL (metadata, disjointness, inverses, a bounded reasoner with inferred facts separated from asserted) | TODO | Never claim reasoning from parsing alone. |
| M4 | SHACL hardening (limits, timeouts, tests) | TODO | The base is done in `1a66583`. |
| M5 | R2RML | Largely done (`55df6a7`) | Review only. |
| M6 | Ossie Studio backend (edit validation, diff preview, immutable proposed versions, history, export) | TODO | Imports stay disabled. |
| M7 | Data contracts, quality checks, safe ingestion with dry runs | TODO | No live Snowflake mutations. |
| M8 | Intelligence explainability | TODO | |
| M9 | Provider-neutral AI architecture (unavailable state, typed tool registry, injection defences, limits) | TODO | No paid provider is enabled. |
| M10 | Read-only MCP server | TODO | Verify the official Python SDK and its docs first. |
| M11 | Reliability and observability (logs, metrics, liveness/readiness/dependency health, audit events) | TODO | |
| M12 | Adversarial, property and fuzz tests | TODO | |
| M13 | Performance measurements | TODO | |
| M14 | CI hardening (least privilege, pinned actions, workflow injection) | TODO | Do not claim branch protection without checking the GitHub settings. |
| M15 | Deployment artifacts (no deploy) | TODO | |
| M16 | Final review, `docs/LOCAL_ENGINEERING_COMPLETION.md`, `docs/CHATGPT_HANDOFF.md` | TODO | The handoff starts "This is a Revora engineering handoff prepared by Claude Code." It must not claim that ChatGPT was contacted. |

## Standing constraints
- Synthetic data only. No employer material. Do not modify unrelated repositories.
- No live Snowflake SQL or mutations. No role or grant changes. No SERVICE_HEALTH_V2 creation. No ACCOUNTADMIN.
- No paid services (Cortex, Anthropic, OpenAI). No public deploys or exposed services.
- The account locator stays out of the repo. No credentials in commits.
- Git: the existing identity, Conventional Commits, no AI attribution, no history rewrites. Push only to `origin` (`Sreevarshann/Revora`, `main`).

## Last verified test results (2026-12-11)
- Web: 42 passed (vitest); tsc, eslint and the production `next build` are clean.
- Backend: 85 passed / 3 skipped (live tests opt-in); ruff and mypy --strict are clean. These are unchanged since `55df6a7`.
- Ossie checker: 25 passed.
- CI on GitHub: green for `a3a6466` (backend, web, secrets). See the latest run for `c588f82`.

## Decisions
- The frontend redesign paused after Gate 2 by directive. The remaining gates resume after the engineering milestones.
- Breakpoints: the desktop shell starts at 1024 px, and the Explorer filter column appears only at 2xl (≥1536 px).

## Blockers
- None for M0. Snowflake-dependent verification stays blocked on a service user, which is out of scope without approval.
