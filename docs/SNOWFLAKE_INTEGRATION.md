# Snowflake integration readiness

Status: **live integration UNVERIFIED.** No Revora service user exists yet, so every statement below
is proven against a fake driver, against the batch files, or against Snowflake documentation. Nothing
in Mission 6 ran a query against a Snowflake account.

## What the backend guarantees (offline-tested)

| Area | Guarantee | Test |
|---|---|---|
| Read-only | Every statement passes `assert_read_only` before it reaches the driver: one `SELECT`, `WITH`, `SHOW` or `DESCRIBE`, with no `;` outside quoted text. Anything else is an internal error and is never sent. This is on top of the least-privilege role, not a replacement for it. | `test_non_read_statements_never_reach_the_driver`, `test_every_repository_query_passes_the_read_only_guard` |
| Values | Filters are bound parameters. Identifiers come only from `contracts` or from an exact match against a `SHOW` result. | `test_incident_filters_are_bound_parameters_not_sql_text`, `test_describe_semantic_view_requires_exact_listed_name` |
| Bounded reads | Every read asks for one row more than the bound, so truncation is reported rather than guessed. | `test_truncation_is_reported_only_when_the_server_had_more_rows` |
| Ordering | Bounded `SELECT *` reads use `ORDER BY ALL`. See below. | `test_bounded_table_order_is_total_so_truncated_reads_repeat` |
| Complete lists | Columns, registry, test log and semantic-view reads raise `DATA_SOURCE_UNAVAILABLE` when the server has more rows than Revora reads, instead of returning a partial list that would look complete (for example as missing contract columns). | `test_catalogue_reads_fail_loudly_instead_of_returning_a_partial_list` |
| Key loading | A wrong or missing passphrase, or a file that is not a PEM private key, is `DATA_SOURCE_NOT_CONFIGURED`. It was previously reported as an outage. The cryptography message and the key path are not returned. | `test_unloadable_private_key_is_a_configuration_error` |
| Retries | Network errors (`OperationalError`, `InterfaceError`, timeouts) are retried with backoff. SQL and permission errors are not. Driver messages are logged, never returned. | `test_transient_errors_*`, `test_programming_errors_are_not_retried_and_not_leaked` |

## Deterministic ordering (A2)

Entity and relationship tables are read with `SELECT *`, because the id column is not known before
the read. Mission 5 ordered those reads by a `HASH(*)` helper column. That is not a total order:

- HASH is 64-bit, and Snowflake's documentation says it "is guaranteed to return non-unique values
  if more than 2^64 values are entered", and warns against using it as a unique key
  ([HASH](https://docs.snowflake.com/en/sql-reference/functions/hash)).
- Two different rows with the same hash tie. Which one falls on the LIMIT boundary is not defined,
  so a truncated graph could differ between refreshes. `test_hash_only_ordering_is_not_a_total_order`
  shows this with a server model that returns tied rows in arbitrary order.

Mission 6 uses `ORDER BY ALL`. The [ORDER BY](https://docs.snowflake.com/en/sql-reference/constructs/order-by)
docs say it sorts "by all of the columns specified in the SELECT list ... in the order in which
they appear". Two rows tie only if every column is equal. Such rows are interchangeable, so the
values returned are the same on every read, including when the table has exact duplicate rows.
NULLs sort by `DEFAULT_NULL_ORDERING`, which is deterministic for a session.

Limits, stated plainly:

- The docs say the sort order "isn't guaranteed to be consistent for values of different data types
  in semi-structured data". The batch DDL in this repository declares no `VARIANT` columns. A
  future semi-structured column would weaken the guarantee.
- A stable business key would make the order meaningful as well as repeatable. Each contract table
  lists id-column candidates, but the real column is confirmed only by a live read.
  `ORDER BY ALL` needs no such assumption.
- `ORDER BY ALL` with `SELECT *` has not been run on a live account.

## Live harness (A3)

`backend/tests/test_snowflake_live.py` is skipped unless `REVORA_SNOWFLAKE_IT=1` is set. CI never
sets it. To run it once a least-privilege service user exists, with the settings in the
gitignored `backend/.env`:

```bash
cd backend && REVORA_SNOWFLAKE_IT=1 uv run pytest -m snowflake tests/test_snowflake_live.py -v
```

It checks that the role is not an admin role, that the incident totals are the verified 5/4, that
the contract tables are visible, that every contract entity table is readable, that bounded reads
repeat exactly, and that the semantic-view listing is complete. Every statement it sends goes
through the same read-only guard. A green run is evidence for that account and role at that time.
It is not evidence that the batches ran.

## Batch 003 Section C (V02-V05): static review (A4)

Sections D and E are not authorised to run and were not reviewed for execution.
`backend/tests/test_batch_003_static.py` checks the batch against the files it must agree with:

- The V02 rename guard matches exactly one `name:` line in the registered text, and the rename
  changes no metric name.
- V03 and V04 name all eight model metrics.
- Each check gates on its predecessor (V02←V01, V03←V02, V04←V02, V05←V04), reads only the
  latest predecessor row, and records `BLOCKED`.
- `PASS` is logged only after the failure test, and other errors are logged and re-raised.
- Every resolved-status list in the batch, the model and the backend summary query equals
  `RESOLVED_STATUSES`. V04's hand-written query uses the model's severity expressions.

Observations that tests cannot settle. These are recommendations only. Changing the batch means a
new revision and a fresh human review, so this needs your decision:

1. **V02, missing registry row.** If the `003-r1` row is absent, the guard compares `NULL <> 1`. A
   NULL condition does not take the `IF` branch, so the failure surfaces as an `ERROR` from the
   import call rather than a `FAIL` from the guard. It is not a false pass. Suggested: add
   `renamed IS NULL OR` to the condition.
2. **V02, integrity.** V02 reports the stored `yaml_sha256` but does not recompute it.
   Suggested: require `SHA2(y, 256) = sha` before importing.
3. **V05 is a value-coincidence check.** It passes if any `SERVICE_HEALTH` metric equals 5 and any
   equals 4. An unrelated metric with the same value would satisfy it. The detail lists every
   metric and value for a human to confirm, and that confirmation is the real reconciliation.
4. **V05, identifier quoting.** Metric names from `DESCRIBE` are wrapped in `"` without doubling
   embedded quotes. The names come from a Revora-controlled view, so the risk is low. Suggested:
   `REPLACE(name, '"', '""')`.
5. **V02 rerun.** Whether `SYSTEM$CREATE_SEMANTIC_VIEW_FROM_OSSIE_YAML` replaces an existing
   rehearsal view is not stated in the material reviewed here. A rerun may end in `ERROR`. That is
   safe, but it should be expected.
