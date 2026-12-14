# Mission 7 security report: security hardening and adversarial engineering

**Date:** 2026-12-14
**Start:** `main` at `75057a1` (merge of PR #17, end of Mission 6)
**End:** `main` at `a48cd5a` (merge of PR #22), plus the documentation PR

**Method:** for each finding, the same steps:

1. Reproduce it locally.
2. Write a regression test and check that it fails on the old code.
3. Apply the smallest fix.
4. Run adjacent tests and the full gate.
5. Commit, open a pull request, and merge only after `backend`, `web`, `secrets` and `e2e` pass on
   an up-to-date branch.

No branch protection was changed, nothing was force-pushed and no admin bypass was used.

**Not done, by mandate:**
- no penetration test of any deployed or third-party system;
- no live Snowflake access, DDL, DML or permission change, and no Batch 003 sections;
- no AI model calls;
- no deployment.

## Results

| | |
|---|---|
| Pull requests merged | #18, #19, #20, #21, #22 (fixes); #23 (these documents) |
| Commits (excluding merges) | 11 fix and test commits plus the documentation commit |
| Confirmed vulnerabilities fixed | 6: M7-001 (P2), M7-004 (P3), M7-006 (P2), M7-007 (P3), M7-009 (P2), M7-010 (P3) |
| Reliability defects fixed | 2: M7-002, M7-011 |
| Defence in depth | 3: M7-003, M7-005, M7-008 |
| Backend tests | 536 passed / 7 skipped at the start → 603 passed / 6 skipped at the end (+67) |
| Web unit tests | 89 passed (includes the new proxy route tests) |

All findings, with reproduction and impact: [`docs/security/THREAT_REGISTER.md`](security/THREAT_REGISTER.md).

### Most significant findings

1. **The proxy body limit could be bypassed by streaming (M7-001, P2).** A chunked request with no
   `Content-Length` was read into memory in full; 55 MB was read before the 413. The M0 fix for
   F-09 had covered only declared lengths. The proxy now counts bytes as they arrive and cancels
   the stream at the cap.
2. **Invisible instructions passed the AI guard (M7-006, P2).** Unicode tag characters encode
   ASCII invisibly. "ignore all instructions" written in tags passed through unstripped and
   unflagged. These characters are now stripped, and the decoded text is scanned.
3. **Ambiguous models were stored as validated (M7-009, P2).** A proposal with two `description:`
   keys returned 201 with status pass. Someone reading the text sees the first value; every parser
   uses the second. Request YAML with duplicate keys is now refused with the key path and line.

### Probed without finding a defect

- Every OpenAPI route was sent 11 hostile path and query values and 7 hostile bodies, in-process.
  There were no 5xx responses and no leaks.
- The backend's streamed-body limit was already correct.
- Export filenames were already sanitised.
- The rate limiter was already bounded.
- RDF and SHACL take no remote imports and run no inference on uploads.
- `pip-audit` and `npm audit` found no known vulnerabilities.

## Area summaries

- **AI/MCP:** [`docs/security/AI_MCP_SECURITY.md`](security/AI_MCP_SECURITY.md). Findings
  M7-004 to M7-007, plus an 11-payload injection corpus run as 29 tests. These are
  deterministic tool-boundary tests, **not** a model red-team.
- **Snowflake:** [`docs/security/SNOWFLAKE_SECURITY.md`](security/SNOWFLAKE_SECURITY.md). No new
  findings. Read-only guard property tests were added. All evidence is mocked or static. The V02
  privilege blocker is unchanged.
- **CI:** gitleaks is checked against a pinned SHA-256 digest (M7-008). `test_ci_workflows.py`
  enforces the workflow policy: SHA pins, read-only tokens, no secrets, timeouts, and no event
  data interpolated into shell.
- **Test plan and limitations:** [`SECURITY_TEST_PLAN.md`](security/SECURITY_TEST_PLAN.md),
  [`SECURITY_LIMITATIONS.md`](security/SECURITY_LIMITATIONS.md),
  [`REMEDIATION_LOG.md`](security/REMEDIATION_LOG.md) (two slips where a commit had to be fixed
  forward are recorded there).

## Remaining risks

| Risk | Severity once deployed | Owner action |
|---|---|---|
| No browser sign-in (F-01) | P1 | Choose an identity provider |
| Shared rate-limit bucket behind the proxy (F-05) | P2 | Deploy behind a verified proxy chain, then trust that hop only |
| Proposal store is local, single-process, tamper-evident only (ST-1) | P2 | Approve a production store |
| CSP `'unsafe-inline'` (F-04) | P3 | Accept, or move to nonce-based CSP |
| Live Snowflake unverified (SF-1) | — | Create a least-privilege service user; run `tests/test_snowflake_live.py` |
| Batch 003 V02 blocked; V02–V05 recommendations pending | — | Privilege decision in Snowsight |

## Completion estimate

The overall estimate stays at **~65%**. Mission 7 fixed real defects and broadened security test
coverage, which moves security readiness from ~74% to about ~76%. It changed nothing about live
Snowflake (~25%) or production deployment (~15%), and those dominate what is left. The number of
commits is not a measure of completion.

## Final verification

Run locally on `a48cd5a` (all five fix PRs merged), 2026-12-14:

| Check | Result |
|---|---|
| Backend gate (ruff, ruff format, mypy, pytest) | 603 passed, 6 skipped. The skips are the opt-in live Snowflake harness |
| Ossie CLI unit tests and `make ossie-check` (validate, embed-check, sql-safety) | Pass |
| `make openapi-drift` | No drift |
| vitest | 89 passed |
| `tsc --noEmit`, eslint | Clean |
| `next build` (production) | Succeeds |
| Playwright (`make e2e`, production build) | 76 passed, 11 skipped (project-specific skips, e.g. wide-viewport sweeps on the phone project) |
| `pip-audit` | No known vulnerabilities |
| `npm audit` (all dependencies) | 0 vulnerabilities |
| Secret scan | gitleaks `secrets` check passed on every PR (#18–#22); gitleaks is not installed locally |
| CI | `backend`, `web`, `secrets` and `e2e` passed on PRs #18–#22 before each merge |
| Credentials | None committed. Every staged diff was scanned before commit. `AGENTS.md` remains untracked |
