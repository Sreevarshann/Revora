# Remediation log

Fixes in the order they were made. Each one followed the same steps:

1. Reproduce locally.
2. Write a regression test and check that it fails on the old code.
3. Apply the smallest fix.
4. Run adjacent tests and the full gate.
5. Commit, open a pull request, and merge after the four required checks (`backend`, `web`,
   `secrets`, `e2e`) passed.

| Date | Finding | Commit | PR | Fails without the fix? | Notes |
|---|---|---|---|---|---|
| 2026-12-14 | M7-001, M7-002, M7-003 proxy body, bytes, redirects | `f936b0c` | [#18](https://github.com/Sreevarshann/Revora/pull/18) | Yes: 55 MB read; bytes rewritten; redirect followed | Completes M0 F-09 |
| 2026-12-14 | M7-004, M7-005 MCP unexpected errors, echo bound | `cb00c83` | [#19](https://github.com/Sreevarshann/Revora/pull/19) | Yes: exception escaped with its message | |
| 2026-12-14 | M7-006, M7-007 tag smuggling, key collisions | `7887239` | [#19](https://github.com/Sreevarshann/Revora/pull/19) | Yes: payload unflagged; value overwritten | |
| 2026-12-14 | Injection corpus (test only) | `ed9fb30` | [#19](https://github.com/Sreevarshann/Revora/pull/19) | n/a | 11 payloads, 29 tests at the deterministic tool boundary |
| 2026-12-14 | M7-008 gitleaks digest pin | `f8439b3` | [#20](https://github.com/Sreevarshann/Revora/pull/20) | n/a (hardening) | Digest compared with the release's published checksums |
| 2026-12-14 | CI policy tests | `dfd0dd7` | [#20](https://github.com/Sreevarshann/Revora/pull/20) | n/a | |
| 2026-12-14 | M7-009 duplicate YAML keys | `17e1875` | [#21](https://github.com/Sreevarshann/Revora/pull/21) | Yes: 201 with status pass | |
| 2026-12-14 | M7-010 metrics method labels | `cd40e65` | [#21](https://github.com/Sreevarshann/Revora/pull/21) | Yes: 500 keys | |
| 2026-12-14 | Security property tests | `c3c83f5`, `dc9dc2a` | [#21](https://github.com/Sreevarshann/Revora/pull/21) | n/a | `dc9dc2a` fixes lint introduced by `c3c83f5` |
| 2026-12-14 | M7-011 checker stdout race | `568e61b` | [#22](https://github.com/Sreevarshann/Revora/pull/22) | Yes: `sys.stdout` left as `StringIO` | |

## Process slips (recorded, not hidden)

- `c3c83f5` was committed and pushed with lint errors (SIM105). The gate and commit commands had
  been chained with `;` instead of `&&`. The follow-up commit `dc9dc2a` fixed it. The pull request
  CI caught it too, and nothing reached `main` with the error.
- Mission 6 had the same pattern (`4bb7802` → `cea38a0`, formatting). Both were fixed forward. No
  history was rewritten.
