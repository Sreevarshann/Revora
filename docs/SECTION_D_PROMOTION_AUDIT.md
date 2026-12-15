# Batch 003 Section D: audit and prepared promotion

**Status (2026-12-14):** the promotion worksheet is **locally implemented and locally tested.**
**Status: run once on 2026-12-14 20:48 PST (13/13 PASS) and verified read-only; see `docs/SNOWFLAKE_RECONCILIATION.md` §7. Do not run it again.** The text below is the pre-run audit, kept as written.

It was not approved and had not run when this audit was written. Running it is the promotion of `SERVICE_HEALTH_V2` into
`REVORA_DB.SEMANTICS`, and it needs your explicit approval.

- Prepared worksheet: [`snowflake/worksheets/mission9_service_health_v2_promotion.sql`](../snowflake/worksheets/mission9_service_health_v2_promotion.sql) (m9-r1)
- Static tests: `backend/tests/test_snowflake_promotion_worksheet.py` (26), plus Ossie
  `sql-safety` in `make ossie-check`
- Basis: the Mission 8 rehearsal, verified in Snowflake on 2026-12-14 with 9/9 PASS
  (`docs/SNOWFLAKE_RECONCILIATION.md` §6)

## What the verified rehearsal established

The rehearsal imported the **same registry text** under the scratch name
`QUALITY.OSSIE_RT_SERVICE_HEALTH_V2`. All of the following held:

- the 8 metrics are native `DERIVED_METRIC`s;
- the metric values equal `CORE.INCIDENTS` and the vector 5/4/1/2/1/1/1/2;
- `SERVICE_HEALTH` reconciles (`TOTAL_INCIDENTS = 5`, `OPEN_INCIDENTS = 4`);
- no pre-existing view changed.

Section D differs from the rehearsal in two ways only:

1. The target schema is `SEMANTICS`, not `QUALITY`.
2. The text is imported unmodified, under the model name `SERVICE_HEALTH_V2`. The rehearsal
   renamed the model to `OSSIE_RT_SERVICE_HEALTH_V2`.

Both import calls used the same procedure, role and source table.

## Audit of 003-r1 Section D against the rehearsal

| # | Finding in 003-r1 Section D | Risk | m9-r1 change |
|---|---|---|---|
| D1 | Every step uses `RAISE`. Under Snowsight Run All, a raised error stops the run. | The run stops partway, with no final report. Not unsafe, but it needs statement-by-statement execution. | Each step logs its result and returns text. Every step after the import is gated on the log, and the report always runs. This is the same design as the verified m8-r1. |
| D2 | V06 does not recompute `SHA2(yaml_text)`, and does not compare it with the Git hash. It reads the registry with `SELECT … INTO`, which errors on 0 or 2+ rows. | It could promote a registry row that differs from the reviewed model. | D00 and V06 require exactly one row, `stored = Git = SHA2(text)`, and exactly one `name: SERVICE_HEALTH_V2` line. V06 re-checks this immediately before the `CALL`. |
| D3 | V06 does not require the rehearsal's unchanged-views check (R01). | It could promote after a rehearsal that disturbed other views. | D00 requires the latest R01 PASS, plus batch 002 at 11/11 and the latest V01–V05 PASS. |
| D4 | The collision guard accepts an existing `SERVICE_HEALTH_V2` if any V06 PASS exists. It does not check the owner. | A replace by a non-owner fails mid-import. | D00 also requires the owner to be ACCOUNTADMIN, because replacing a view needs OWNERSHIP ([docs](https://docs.snowflake.com/en/sql-reference/stored-procedures/system_create_semantic_view_from_ossie_yaml)). |
| D5 | No guard against the YAML naming a protected or rehearsal view. | The import would replace the named view. | D00 fails if the registry text has a `name:` line for `SERVICE_HEALTH`, `SERVICE_HEALTH_OSSIE_TEST` or `OSSIE_RT_SERVICE_HEALTH_V2`. Ossie `sql-safety` also rejects such names. |
| D6 | V08 checks equality with `CORE` and `t = 5`, `u = 4`, but not the full vector. | Weaker than the verified rehearsal's V04. | V08 also requires `r = 1`, `c = 2`, `h = 1`, `m = 1`, `l = 1`, `uc = 2`. |
| D7 | V09 checks only 3 of the 8 metric names in the export, as substrings. `critical_incidents` matches inside `unresolved_critical_incidents`. | It could pass with a metric missing. | All 8 names are required as whole words, using explicit delimiters instead of `\b`. |
| D8 | V10 checks only the two protected views' `created_on`. | A change to either fixture, to the new rehearsal view, or to `SERVICE_HEALTH`'s definition goes unnoticed. | D99 compares a fingerprint taken in D00 with one taken after the import. It covers: the registry hash, `SERVICE_HEALTH`'s DDL hash, and the `created_on` of every semantic view in `REVORA_DB` except the new target. It also requires `SERVICE_HEALTH_V2` to exist exactly once. V10 is kept with its original rule, so the batch's 11-test verdict stays comparable. |

**Unchanged, on purpose:**

- V07's failure rule and V10's failure rule are kept as they are; tests compare them with the batch.
- V06–V10 still log under `batch_version = '003-r1'`, so Section E and the backend's round-trip
  page read them.
- D00 and D99 log under `'003-r1-pr'`.

## Protected objects

| Object | How the worksheet protects it |
|---|---|
| `SEMANTICS.SERVICE_HEALTH` | Never named as a target. D00 requires it exactly once. D99 requires its `created_on` and its DDL hash to be unchanged. V10 requires its `created_on` to equal the original 2026-12-10 baseline |
| `SEMANTICS.SERVICE_HEALTH_OSSIE_TEST` | Not a target; the import fails if the YAML names it. D00 requires it exactly once, and D99 and V10 check its `created_on` |
| `QUALITY.OSSIE_RT_FIXTURE`, `OSSIE_RT_FIXTURE_GEN2` | D99 checks their `created_on` |
| `QUALITY.OSSIE_RT_SERVICE_HEALTH_V2` (rehearsal) | The import fails if the YAML names it; D99 checks its `created_on`. Kept as rehearsal evidence |
| Registry row | Read only. D00 and D99 compare its hash |

The worksheet contains no GRANT, DROP, CREATE, MERGE, DELETE or UPDATE statement, and no ALTER
other than `ALTER SESSION`. Its only writes are log rows and the one new view.

## How to run it, after you approve

1. Copy it to the clipboard:

   ```bash
   pbcopy < ~/Revora/snowflake/worksheets/mission9_service_health_v2_promotion.sql
   ```

2. Paste it into a new Snowsight worksheet and click **Run All**. It sets ACCOUNTADMIN,
   `REVORA_DEV_WH`, a query tag and a timeout itself.
3. Paste back the last grid. The expected first row is `PROMOTED`,
   `SERVICE_HEALTH_V2 VERIFIED: 13/13 (D00, V00-V10, D99) passed; batch 003-r1 is 11/11`.

Claude then verifies the result read-only and records the query IDs.

**Expected cost:** the same order as the rehearsal, whose nine steps ran in 21 seconds (20:19:19–20:19:40) on the
X-Small warehouse. The monitor's SUSPEND_IMMEDIATE at 100 % applies.

**If a step fails:** nothing after the failing gate acts. Paste the report; each failing row's
detail says what differed. A D00 failure means nothing was imported.

## After promotion

- **Reading V2 from the backend:** once script 010 has run, `REVORA_API_READER` can list and
  describe `SERVICE_HEALTH_V2` through an explicit per-view grant (script 010 has no ALL or
  FUTURE grants since the final execution). It also gets SELECT on this one view for the native
  metric path (`GET /api/v1/incidents/summary/native`), which is reconciled against the same
  V2 expressions run on `CORE`.
- **Wording updated after verification:** `backend/src/revora_api/services/intelligence.py`
  now describes the metric as the promoted view's definition computed on `CORE`.
- **Local export compare:** the V09 detail is the exported YAML. Save it as
  `snowflake/captures/003/service_health_v2_export.yaml`. `tools/ossie_check.py compare` then
  checks it against `semantic/service_health_v2.ossie.yaml`. Done: all 8 metrics `NATIVE_EQUAL`,
  compare PASS (the export drops the `ANSI_SQL` dialects, a portability loss only).
- **Rollback:** V2 is additive. Stop using it; dropping it is a separate, approved action.
