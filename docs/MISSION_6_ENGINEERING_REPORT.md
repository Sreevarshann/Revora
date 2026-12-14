# Mission 6 engineering report

Session of 2026-12-14. Start: `main` at `70561bb`. Every change went through a feature branch, a
pull request and the four required checks (`backend`, `web`, `secrets`, `e2e`). Nothing was merged
around them, and no history was rewritten. No Snowflake object, permission, paid service,
deployment, identity provider or GitHub setting was touched. All data is the synthetic fixture.
Mission 7, the security sprint, follows directly; this report covers only Mission 6.

## Pull requests

| PR | Branch | What |
|---|---|---|
| #14 | `fix/snowflake-total-order` | `ORDER BY ALL` total order, read-only statement guard, complete catalogue reads, key-load errors, live harness, Batch 003 static review |
| #15 | `fix/auth-contracts` | IdP outage handling, OIDC subject contract, provider-neutral token tests, two false-pass fixes |
| #16 | `feat/proposal-storage-integrity` | Failed/torn/concurrent log writes, stale-edit detection (`BASE_CHANGED`), repository protocol and contract suite |
| this | `feat/tool-evidence-and-breaking-changes` | Insight tools cite edges; breaking-change classification with metric lineage; this report |

## Defects fixed (each with a regression test)

| # | Defect | Impact | Fix |
|---|---|---|---|
| 1 | Bounded `SELECT *` ordered by `HASH(*)` alone | A 64-bit collision ties two rows; the LIMIT boundary was undefined | `ORDER BY ALL` (total over distinct rows) |
| 2 | Catalogue reads (columns, registry, test log, semantic views) dropped rows past the bound silently | A partial column list looks like missing contract columns | Truncation raises `DATA_SOURCE_UNAVAILABLE` |
| 3 | Wrong key passphrase reported as an outage | Misdiagnosis of a configuration fault | `DATA_SOURCE_NOT_CONFIGURED` |
| 4 | Nothing stopped a non-read statement reaching the driver | Relied only on the role | `assert_read_only` before every execute |
| 5 | JWKS fetch failure returned 401 "token is not valid" | Valid users told their session is bad during an IdP outage | 503 `IDENTITY_PROVIDER_UNAVAILABLE`, still fail-closed |
| 6 | Blank or >255-character `sub` accepted | Ambiguous principal identity | OIDC Core §2 subject contract |
| 7 | Invalid-token test had a `pytest.skip` path; a clarity test had a vacuous `return` | Tests could pass without asserting | Removed |
| 8 | A failed append left partial bytes in the log | The next acknowledged proposal became unreadable on restart | Roll back to the previous size; refuse writes if rollback fails |
| 9 | A crash mid-append stopped the store from starting | Outage for an unacknowledged record | Torn tail moved to a sidecar; complete records still verified |
| 10 | Two writers could fork the hash chain | Corrupt log | `flock` and size check, 409 `PROPOSAL_LOG_CONFLICT` |
| 11 | A proposal recorded whatever the base was at submit time | Lineage could name a parent the editor never saw | Optional `base_sha256`, 409 `BASE_CHANGED`; Studio sends it |
| 12 | Insight tools dropped every path | Assistant answers had no graph evidence | Compact `evidence` block: edge ids, statements, sources |

## Added

- `docs/SNOWFLAKE_INTEGRATION.md`: guarantees, ordering rationale with Snowflake doc citations,
  live harness, and the Batch 003 V02–V05 static review with five recommendations that need your
  decision (changing the batch means a new revision).
- `tests/test_batch_003_static.py`: parity between the batch, the Ossie model and the backend.
- `tests/test_auth_contracts.py`, `tests/test_proposal_repository_contract.py`,
  `tests/test_diff_compatibility.py`.
- Diff changes now carry `compatibility` (breaking, additive, compatible, review) and
  `affects_metrics` (lineage through metric references); Studio shows them.

## Not done, and why

- **Live Snowflake.** No service user exists. Nothing here proves live behaviour.
- **History pagination.** History is capped at `REVORA_MAX_PROPOSALS` (500) and returns summaries
  without YAML text, so it is bounded; pagination waits for a production store.
- **Production storage, identity provider, proxy client IP (F-05).** These need your decisions.
- **Batch 003 edits.** Recommendations only; see `docs/SNOWFLAKE_INTEGRATION.md`.
