# Snowflake security

**Evidence level:** the controls below are verified by unit and static tests with mocked
connectors. **No live Snowflake access happened in Mission 7.** No DDL, DML, permission changes or
Batch 003 sections were run. Live behaviour still needs external verification (register item SF-1).

Integration details: [`docs/SNOWFLAKE_INTEGRATION.md`](../SNOWFLAKE_INTEGRATION.md).

## Controls in code (`backend/src/revora_api/data/snowflake.py`)

| Control | What it does | Test |
|---|---|---|
| Read-only statement guard | `assert_read_only` runs before every query. Only `SELECT`, `WITH`, `SHOW` and `DESCRIBE` pass, after leading comments are stripped. A `;` outside quotes is refused | `test_snowflake_repository.py`, `test_security_properties.py` (property: every non-read keyword and any stacked statement refused) |
| Bound parameters | Filter values are passed as driver parameters, never formatted into SQL | `test_snowflake_repository.py` |
| Identifier allow-listing | Database, schema and table names come from settings and must match a safe pattern. View names must appear in `SHOW` output and are quoted | `test_settings_contracts.py` (`test_fqn_rejects_unsafe_identifiers`, `test_identifier_injection_is_refused`) |
| Bounded, total-order reads | `SELECT * … ORDER BY ALL LIMIT %(limit)s` | `test_snowflake_repository.py` |
| Fail closed on truncation | Metadata reads (columns, registry, test log, semantic views) that hit their bound raise `DataSourceUnavailable` instead of returning partial data | `test_snowflake_repository.py` |
| Key-pair auth | Private key and passphrase are `SecretStr`. A malformed key gives `DataSourceNotConfigured` without the key text | `test_snowflake_repository.py` |
| Error hygiene | Driver errors are classified. Driver text never reaches responses | `test_snowflake_repository.py`, adversarial probe |
| Production guard | Production refuses the fixture data source | `test_settings_contracts.py` |

## Batch 003

`tests/test_batch_003_static.py` (14 tests) checks the batch SQL text statically, without
running it:

- the model has the eight metrics the batch checks, and every check names them;
- the V02 rename guard matches exactly one name line;
- each check gates on its predecessor and records `BLOCKED`;
- a pass is logged only after the failure check, and errors re-raise;
- status rules use the contract vocabularies;
- the V04 direct query uses the model expressions.
Recommendations V02–V05 need owner decisions and are not applied.

**V02 blocker (preserved):** the V2 rehearsal is still blocked at V02 by a missing role
privilege. Only the owner can grant it. Mission 7 did not change Snowflake permissions.

## What needs the owner

1. A least-privilege service user and role for the app (read-only on the needed schemas). Then
   run the opt-in harness `tests/test_snowflake_live.py`.
2. A decision on the V02 privilege and on the V02–V05 recommendations.
3. Network policy and key rotation for the service user. These are account settings and outside
   this repository.
