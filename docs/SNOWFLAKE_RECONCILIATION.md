# Snowflake reconciliation: live account vs. the Revora repository

**Inspected:** 2026-12-14, through an authenticated connection. All 19 statements were read-only:
`SELECT`, `SHOW` and `DESCRIBE`, each checked by the backend's read-only guard before sending.

**Connection:** your user, logged in with the named key pair `REVORA_RECON_KEY`. That key is
restricted to the temporary role `REVORA_RECON_RO` and expires on 2026-12-21. The role has
read-only access to `REVORA_DB` plus `SNOWFLAKE.SECURITY_VIEWER` and `OBJECT_VIEWER`.

**Out of scope:** nothing was created, changed or dropped by Claude. The account identifier and
login name are deliberately left out of this file.

## Status vocabulary

| Label | Meaning |
|---|---|
| **Locally implemented** | Code or SQL exists in the repository |
| **Locally tested** | Automated tests pass on this machine (fixtures or static checks) |
| **Deployed to Snowflake** | The object exists in the live account |
| **Verified in Snowflake** | A live query on 2026-12-14 confirmed its state or behaviour (query ID given) |

## Query evidence

| # | Statement | Query ID |
|---|---|---|
| Q1 | Session context (user, role, secondary roles, available roles, version) | `01c91215-020e-1f4b-0035-bac30003516e` |
| Q2 | `SHOW SCHEMAS IN DATABASE REVORA_DB` | `01c91215-020e-15a5-0035-bac30002b822` |
| Q3 | `INFORMATION_SCHEMA.TABLES` | `01c91215-020e-26fe-0035-bac30004a03a` |
| Q4 | `SHOW SEMANTIC VIEWS IN DATABASE REVORA_DB` | `01c91215-020e-2802-0035-bac30004c01a` |
| Q5 | Model registry, with a recomputed SHA-256 | `01c91215-020e-15a5-0035-bac30002b826` |
| Q6 | Latest test-log row per batch and test | `01c91215-020e-27b5-0035-bac300048072` |
| Q7 | Test-log row counts per batch | `01c91215-020e-266e-0035-bac3000430ce` |
| Q8 | Eight V2 metric expressions computed directly on `CORE.INCIDENTS` | `01c91215-020e-24e0-0035-bac3000410de` |
| Q9 | `SHOW WAREHOUSES` | `01c91215-020e-24ac-0035-bac300044092` |
| Q10 | `ACCOUNT_USAGE.ROLES` | `01c91216-020e-25d0-0035-bac30004509a` |
| Q11 | `ACCOUNT_USAGE.GRANTS_TO_USERS` | `01c91216-020e-24e0-0035-bac3000410e2` |
| Q12 | `ACCOUNT_USAGE.GRANTS_TO_ROLES` (Revora roles) | `01c91216-020e-27b5-0035-bac300048076` |
| Q13 | `ACCOUNT_USAGE.GRANTS_TO_ROLES` (all `REVORA_DB` grants) | `01c91217-020e-2803-0035-bac30004b042` |
| Q14 | `ACCOUNT_USAGE.USERS` | `01c91218-020e-2803-0035-bac30004b046` |
| Q15 | `ACCOUNT_USAGE.QUERY_HISTORY` | `01c91218-020e-26fe-0035-bac30004a042`: **not authorised** for the inspection role |
| Q16 | `SHOW RESOURCE MONITORS` | `01c91218-020e-266e-0035-bac3000430d2`: 0 visible to this role (a visibility limit, not absence; see Q31) |
| Q17 | `DESCRIBE SEMANTIC VIEW SEMANTICS.SERVICE_HEALTH` | `01c91218-020e-2543-0035-bac300046072` |
| Q18 | `INFORMATION_SCHEMA.OBJECT_PRIVILEGES` (schemas) | `01c91219-020e-15a5-0035-bac30002b82a` |
| Q19 | `INFORMATION_SCHEMA.APPLICABLE_ROLES` (real time) | `01c91219-020e-25d0-0035-bac30004509e` |

`ACCOUNT_USAGE` views can lag by up to two hours. `APPLICABLE_ROLES` (Q19) and `SHOW` output are
real time.

## 1. Objects that exist in Snowflake

Everything below is **deployed and verified in Snowflake**. All objects are owned by ACCOUNTADMIN.

| Object | Live state | In the repo? |
|---|---|---|
| Schemas `CORE`, `ONTOLOGY`, `SEMANTICS`, `INTELLIGENCE`, `GOVERNANCE`, `QUALITY`, `RAW`, `PUBLIC` (Q2) | Created 2026-12-10 | Documented only. **No DDL in the repo**; they were created by hand in Snowsight |
| `CORE.DEPARTMENTS` (4), `CORE.APPLICATIONS` (5), `CORE.CLOUD_RESOURCES` (6), `CORE.INCIDENTS` (5) (Q3) | Base tables with these row counts | Read by the backend. No DDL in the repo |
| `ONTOLOGY.CLASSES` (8 rows) (Q3) | Base table | **Not used** by the backend |
| `ONTOLOGY.ENTITY_RELATIONSHIPS` (Q3) | **A VIEW**, not a table | The backend reads it. The repo assumed a table; script 010 is corrected |
| `GOVERNANCE.OSSIE_MODEL_REGISTRY` (2 rows) (Q5) | `OSSIE_RT_FIXTURE`/`002-r2` (`a75b8310…ece8f`) and `SERVICE_HEALTH_V2`/`003-r1` (`ac7bfc9f…7b84`). Both stored hashes equal a recomputed `SHA2(yaml_text)`, and both equal the Git models | Batches 002 and 003 Section B |
| `GOVERNANCE.OSSIE_RT_TEST_LOG` (14 rows) (Q6, Q7) | `002-r2`: 11 rows, T00–T10 all PASS (run as ACCOUNTADMIN). `003-r1`: V00 PASS and V01 PASS (run as SYSADMIN), V02 ERROR. The error is "Insufficient privileges to operate on schema 'QUALITY'. Your primary role SYSADMIN must have CREATE SEMANTIC VIEW granted" | Batches 002 and 003 |
| `QUALITY.OSSIE_RT_APPLICATIONS` (3), `QUALITY.OSSIE_RT_INCIDENTS` (5) (Q3) | Batch 002 fixtures | Batch 002 |
| Semantic views (Q4) | `SEMANTICS.SERVICE_HEALTH` (created 13:24:32), `SEMANTICS.SERVICE_HEALTH_OSSIE_TEST` (13:33:50), `QUALITY.OSSIE_RT_FIXTURE` (14:28:10), `QUALITY.OSSIE_RT_FIXTURE_GEN2` (14:29:00), all 2026-12-10. The protected views' timestamps equal the V00 baseline | `SERVICE_HEALTH` was created by hand; the fixtures by batch 002 |
| `SERVICE_HEALTH` definition (Q17) | Table `CORE.INCIDENTS`. Metrics `TOTAL_INCIDENTS = COUNT(*)` and `OPEN_INCIDENTS = COUNT_IF(STATUS <> 'RESOLVED')`, both table-scoped | Not in the repo |
| Warehouse `REVORA_DEV_WH` (Q9) | X-Small, auto-suspend 60 s. `SHOW WAREHOUSES` showed `resource_monitor = 'null'` to this role. **Corrected after Mission 8:** that was a visibility limit. `REVORA_DEV_MONITOR` has been attached since 2026-12-10 (Q31) | `PROJECT_STATE` said it was attached (your report), which was right |
| Role `REVORA_DEV_ROLE` (Q12) | Exists. Holds USAGE on the warehouse, database and schemas; CREATE TABLE/VIEW/SEMANTIC VIEW on `CORE`; CREATE TABLE/VIEW on `ONTOLOGY`; CREATE SEMANTIC VIEW on `SEMANTICS`. **Granted to no user or role** | No DDL in the repo |
| Your user (Q14, Q19) | Roles: ACCOUNTADMIN, ORGADMIN, PUBLIC, plus today's `REVORA_RECON_RO`. Default role ACCOUNTADMIN, **default warehouse `COMPUTE_WH` (does not exist)**, default secondary roles ALL. No password; key pair present | — |
| Temporary `REVORA_RECON_RO` and `REVORA_RECON_KEY` | Created by you today for this inspection | To be removed after use |

The source data matches the documented profile (Q8). Computed directly on `CORE.INCIDENTS`, the
eight metrics are 5/4/1/2/1/1/1/2 (total, unresolved, resolved, critical, high, medium, low,
unresolved-critical).

## 2. Objects that exist locally only

**Locally implemented and locally tested, not deployed:**

| Object | Created by | Status |
|---|---|---|
| `QUALITY.OSSIE_RT_SERVICE_HEALTH_V2` (rehearsal view) | Batch 003 V02, or the rehearsal worksheet | Absent on the morning of 2026-12-14 (Q4). **Created by the Mission 8 run at 20:19** (section 6) |
| `SEMANTICS.SERVICE_HEALTH_V2` | Batch 003 Section D | Absent. Not authorised |
| Role `REVORA_API_READER`, user `REVORA_API_SVC` | `snowflake/admin/010_revora_api_readonly_service_user.sql` | Absent (Q10, Q14) |
| `REVORA_DEV_MONITOR` attached to `REVORA_DEV_WH` | Reported by you on 2026-12-10 | **Corrected:** deployed and attached since 2026-12-10 (Q31). The earlier "not attached" reading came from Q9 and Q16, which hide monitors from this role |
| Live backend connection (`backend/.env`) | Step 4 of `docs/SNOWFLAKE_LIVE_INTEGRATION.md` | Not configured. The backend has **never** served live data |

## 3. Missing permissions and role assignments

| Gap | Effect | Correction |
|---|---|---|
| `REVORA_DEV_ROLE` is not granted to your user | The role cannot be activated (verified in real time, Q19) | Script 005 A: quoted grant, name taken from `CURRENT_USER()` |
| `REVORA_DEV_ROLE` is not under `SYSADMIN` | An orphan role, outside the recommended hierarchy | Script 005 A |
| `CREATE SEMANTIC VIEW` on `QUALITY` for `REVORA_DEV_ROLE` | You reported granting it. `ACCOUNT_USAGE` did not show it at inspection time, which may be lag. **Not confirmed** | Script 005 A restates it (idempotent) |
| Backend read role | No least-privilege role exists for the app | Script 010, run after the rehearsal |

### Why `REVORA_DEV_ROLE` could not be activated

- **Verified:** the role has never been granted to your user or to any role (Q11, Q12, Q19).
- **Verified:** your user name is a lowercase identifier that contains a dot.
  - Snowflake upper-cases unquoted identifiers, and an unquoted identifier cannot contain a dot.
  - So an unquoted `GRANT ROLE REVORA_DEV_ROLE TO USER <name>` cannot resolve to this user.
  - Today's grant of `REVORA_RECON_RO` with the name in double quotes did take effect.
- **Inferred, not read:** that the earlier object-not-found errors came from the unquoted name.
  The failed statements are in `QUERY_HISTORY`, which the inspection role cannot read (Q15).
- **Login name vs. user name:** the login name (an email address) differs from the user name.
  `GRANT` and `ALTER USER` take the user name; key-pair login takes the login name.

## 4. Missing tables, schemas and semantic views

- **No schema or table the backend needs is missing.** All five entity sources and both
  governance tables exist (Q3).
- **One type mismatch:** `ENTITY_RELATIONSHIPS` is a view. `SELECT * … ORDER BY ALL` works on views,
  but grants must use `ON VIEW`. Script 010 now does, and a test enforces it.
- **Missing semantic views:** only the planned `OSSIE_RT_SERVICE_HEALTH_V2` (pending rehearsal) and
  `SERVICE_HEALTH_V2` (Section D).

## 5. Pending SQL migrations, in order

| # | File | Status | Needs |
|---|---|---|---|
| 1 | `snowflake/admin/005_reconciliation_corrections.sql` | Prepared, statically reviewed. **Superseded:** its monitor section was unnecessary (the monitor already existed, Q31), and the `REVORA_DEV_ROLE` grants and default-warehouse change are deferred as non-prerequisites | Not run. A separate decision if a non-admin migration role is needed later |
| 2 | `snowflake/worksheets/mission8_controlled_execution.sql` (M01, C01, P00, V00–V05, R01) | **Deployed and verified in Snowflake**, 2026-12-14 20:19, 9/9 PASS (section 6) | Done |
| 3 | `snowflake/admin/010_revora_api_readonly_service_user.sql` | Locally tested; corrected for the `ENTITY_RELATIONSHIPS` view | Your approval, plus a backend key pair |
| 4 | Batch 003 Section D (`m9-r1`) | **Deployed and verified in Snowflake**, 2026-12-14 20:48, 13/13 PASS (section 7) | Done; never rerun |
| 5 | Cleanup: `REMOVE KEY PAIR REVORA_RECON_KEY`, `DROP ROLE REVORA_RECON_RO` | — | After the reconciliation work ends |

## 6. Mission 8 controlled execution (run by you, 2026-12-14 20:19 PST)

You ran worksheet `m8-r1` with Run All as ACCOUNTADMIN; its report showed `VERIFIED` 9/9. Claude
then read the evidence back over the read-only connection (`REVORA_RECON_RO`, 20:21 PST):

| # | Statement | Query ID | Result |
|---|---|---|---|
| Q20 | Session context | `01c91445-020e-2137-0035-bac30003910a` | Restricted role `REVORA_RECON_RO` |
| Q21 | Latest log row per check (`m8-ws`, `003-r1`, `003-r1-ws`) | `01c91445-020e-266e-0035-bac300043146` | C01, P00, V00, V01, V02, V03, V04, V05, R01: all **PASS**, all `run_by_role = ACCOUNTADMIN`, 20:19:19–20:19:40 |
| Q22 | Every log row of the last 24 h | `01c91445-020e-15a5-0035-bac30002b856` | Exactly those 9 rows: one run, no partial or repeated attempts |
| Q23 | Registry with recomputed hash | `01c91445-020e-2137-0035-bac30003910e` | `SERVICE_HEALTH_V2`/003-r1 = `ac7bfc9f…7b84`, hash OK; unchanged |
| Q24 | `SHOW SEMANTIC VIEWS` | `01c91445-020e-2137-0035-bac300039112` | The 4 pre-existing views, `created_on` and `updated_on` unchanged since 2026-12-10. The new view is not visible to this role (no privilege on it) |
| Q25 | `SHOW WAREHOUSES LIKE 'REVORA_DEV_WH'` | `01c91445-020e-0b45-0035-bac300033172` | `resource_monitor = 'null'` to this role, although attached (Q31) |
| Q26 | `SHOW RESOURCE MONITORS` | `01c91445-020e-0b45-0035-bac300033176` | 0 rows to this role |
| Q27 | Eight V2 expressions on `CORE.INCIDENTS` | `01c91445-020e-0b45-0035-bac30003317a` | 5/4/1/2/1/1/1/2 |
| Q28, Q29 | `DESCRIBE` / `SEMANTIC_VIEW()` on the rehearsal view | `01c91445-020e-24e0-0035-bac300041146`, `01c91445-020e-2802-0035-bac30004c032` | Not authorised: the role's `REFERENCES ON ALL SEMANTIC VIEWS` grant predates the view |
| Q30 | `ACCOUNT_USAGE.SEMANTIC_VIEWS` | `01c91445-020e-24ac-0035-bac30004410e` | 4 views; the new view not yet listed (this view lags up to 2 h) |
| Q32 | `ACCOUNT_USAGE.SEMANTIC_VIEWS` (rechecked 2026-12-14 20:34 PST, after the lag) | `01c91451-020e-15a5-0035-bac30002b866` | 5 views: the 4 pre-existing ones unchanged, plus `QUALITY.OSSIE_RT_SERVICE_HEALTH_V2` created 20:19:28.390, not deleted. Its `OWNER` column reads null in this view (as observed; P00 and SHOW report ACCOUNTADMIN ownership for Revora's views) |
| Q33 | `ACCOUNT_USAGE.SEMANTIC_METRICS` for the rehearsal view | `01c91451-020e-2137-0035-bac300039132` | Exactly the 8 V2 metrics, created 20:19:28.543 |
| Q31 | `ACCOUNT_USAGE.RESOURCE_MONITORS` | `01c91446-020e-15a5-0035-bac30002b85a` | `REVORA_DEV_MONITOR`: created 2026-12-10 13:18, quota 5, used 0.70, remaining 4.30, NOTIFY 50 %, SUSPEND_IMMEDIATE 100 %, warehouses `REVORA_DEV_WH` |

**What the run's own checks established** (log details, Q21):

- C01: the monitor was already attached (`action=already attached`); nothing was attached or created.
- P00: role ACCOUNTADMIN, one registry row whose stored hash equals Git and the recomputed hash.
  `SERVICE_HEALTH` DDL hash `220b3111…b0c2`.
- V01: source contract holds (5 rows, 5 distinct ids, 4 unresolved, statuses OPEN/RESOLVED/INVESTIGATING).
- V02: imported `QUALITY.OSSIE_RT_SERVICE_HEALTH_V2` from the registry text (hash recomputed, equals Git).
- V03: all 8 metrics are native `DERIVED_METRIC` objects.
- V04: V2 values 5/4/1/2/1/1/1/2, equal to the direct `CORE` query and to the documented vector.
- V05: `SERVICE_HEALTH` returns `TOTAL_INCIDENTS=5` and `OPEN_INCIDENTS=4`, matching V2 total and
  unresolved. The metric names correspond, which closes the human step of recommendation 3.
- R01: the fingerprint is unchanged (registry hash, `SERVICE_HEALTH` DDL hash, `created_on` of all
  four pre-existing views), and the protected views match the original 2026-12-10 V00 baseline.

**Status:** the batch 003 rehearsal is **verified in Snowflake**. The log rows were written in
Snowflake by the checks themselves and read back independently (Q21, Q22). Claude independently
confirmed the registry, the source vector, the unchanged pre-existing views and the monitor
(Q23, Q24, Q27, Q31). The rehearsal view's existence and its 8 metrics were also confirmed
independently, from account metadata (Q32, Q33). Its metric **values** were checked only by
V04 and V05 as ACCOUNTADMIN: the inspection role cannot query it (Q28, Q29). Query IDs
of the ACCOUNTADMIN statements are visible in your Snowsight query history; the inspection role
cannot read `QUERY_HISTORY` (Q15).

### Resource monitor: actual configuration differs from the approved proposal

| Setting | Approved proposal (2026-12-14) | Actual, deployed 2026-12-10 (Q31) |
|---|---|---|
| Quota | 5 credits, monthly | 5 credits, monthly |
| Notification | NOTIFY at 75 % | **NOTIFY at 50 %** |
| Suspension | SUSPEND at 100 % (running queries finish) | **SUSPEND_IMMEDIATE at 100 %** (running queries are cancelled) |
| Warehouse | `REVORA_DEV_WH` | `REVORA_DEV_WH` |

The worksheet's `CREATE … IF NOT EXISTS` was a no-op because the monitor already existed. C01
checked quota and frequency, not triggers, so it passed and recorded the actual triggers in its
detail. **The monitor was not modified, by your instruction.** The actual configuration is the
stricter of the two: an earlier warning, and a hard stop that cannot overshoot the quota through
running queries. Changing it is your decision; no correction is prepared.

### Correction to the 2026-12-14 morning inspection

The earlier finding "`REVORA_DEV_WH` has no resource monitor" was **wrong**. `SHOW WAREHOUSES` and
`SHOW RESOURCE MONITORS` hide a monitor from a role with no privilege on it: Q9 and Q25 report
the text `'null'`, and Q16 and Q26 report 0 rows. `ACCOUNT_USAGE.RESOURCE_MONITORS` (Q31) is the
reliable source for a read-only role. Your 2026-12-10 report was correct.

## 7. Mission 9 promotion of SERVICE_HEALTH_V2 (run by you, 2026-12-14 20:48 PST)

You ran worksheet `m9-r1` (`snowflake/worksheets/mission9_service_health_v2_promotion.sql`) once
with Run All as ACCOUNTADMIN; its report showed `PROMOTED` 13/13. Claude read the evidence back
over the read-only connection (`REVORA_RECON_RO`, 21:01–21:04 PST). The worksheet was not run
again.

| # | Statement | Query ID | Result |
|---|---|---|---|
| Q34 | Session context | `01c9146d-020e-2802-0035-bac30004c062` | Restricted role `REVORA_RECON_RO` |
| Q35 | Latest log row per check (`003-r1`, `003-r1-pr`) | `01c9146d-020e-1b5e-0035-bac30003d182` | 13 rows, all **PASS**, all `run_by_role = ACCOUNTADMIN`: V00–V05 (Mission 8, 20:19) and D00, V06, V07, V08, V09, V10, D99 (20:48:42–20:48:57) |
| Q36 | Every log row since 20:30 | `01c9146d-020e-15a5-0035-bac30002b8a6` | Exactly 7 rows (D00, V06–V10, D99): one run, no partial or repeated attempt |
| Q37 | Registry with recomputed hash | `01c9146e-020e-24ac-0035-bac30004414a` | `OSSIE_RT_FIXTURE`/002-r2 and `SERVICE_HEALTH_V2`/003-r1 = `ac7bfc9f…7b84`, both hashes OK; unchanged |
| Q38 | `SHOW SEMANTIC VIEWS IN DATABASE REVORA_DB` | `01c9146e-020e-24e0-0035-bac300041156` | The 4 views of 2026-12-10, `created_on`/`updated_on` unchanged. `SEMANTICS.SERVICE_HEALTH_V2` and the rehearsal view are **not visible to this role** (no privilege on views created after the role) |
| Q39, Q42 | `ACCOUNT_USAGE.SEMANTIC_VIEWS` | `01c9146e-020e-15a5-0035-bac30002b8aa`, `01c91470-020e-2802-0035-bac30004c06a` | 5 views; `SEMANTICS.SERVICE_HEALTH_V2` not yet listed at 21:04 (this view lags up to 2 h). Resolved by Q47 |
| Q40, Q43 | `ACCOUNT_USAGE.SEMANTIC_METRICS` for `SERVICE_HEALTH_V2` | `01c9146e-020e-0b45-0035-bac300033192`, `01c91470-020e-266e-0035-bac300043182` | 0 rows yet (same lag). Resolved by Q48 |
| Q46 | Session check, 2026-12-14 21:48 PST | `01c9149c-020e-24ac-0035-bac30004414e` | Role `REVORA_RECON_RO` |
| Q47 | `ACCOUNT_USAGE.SEMANTIC_VIEWS` recheck | `01c9149c-020e-15a5-0035-bac30002b8b2` | 6 views: the 5 above, plus **`SEMANTICS.SERVICE_HEALTH_V2` created 20:48:45.105, not deleted**. Verified independently of the worksheet |
| Q48 | `ACCOUNT_USAGE.SEMANTIC_METRICS` recheck for `SERVICE_HEALTH_V2` | `01c9149c-020e-24e0-0035-bac30004115a` | Exactly the 8 V2 metrics (CRITICAL, HIGH, LOW, MEDIUM, RESOLVED, TOTAL, UNRESOLVED_CRITICAL, UNRESOLVED) |
| Q41 | Eight V2 expressions on `CORE.INCIDENTS` | `01c9146e-020e-2802-0035-bac30004c066` | 5/4/1/2/1/1/1/2 |
| Q44 | `ACCOUNT_USAGE.RESOURCE_MONITORS` | `01c9146e-020e-25d0-0035-bac30004513e` | `REVORA_DEV_MONITOR` unchanged: quota 5, used 0.70, NOTIFY 50 %, SUSPEND_IMMEDIATE 100 %, `REVORA_DEV_WH` |
| Q45 | V09 log detail (the exported YAML) | `01c91470-020e-2137-0035-bac30003917a` | 5,466 characters, saved unmodified as `snowflake/captures/003/service_health_v2_export.yaml` (SHA-256 `38375e9c…be92`) |

**What the run's own checks established** (log details, Q35):

- D00: role ACCOUNTADMIN; registry hash `ac7bfc9f…7b84`; `SERVICE_HEALTH` DDL hash `220b3111…b0c2`;
  fingerprint of all 5 pre-existing views (the four of 2026-12-10 and
  `QUALITY.OSSIE_RT_SERVICE_HEALTH_V2`).
- V06: imported `SEMANTICS.SERVICE_HEALTH_V2` from the unmodified registry text (hash
  recomputed, equals Git).
- V07: all 8 metrics are native `DERIVED_METRIC` objects.
- V08: V2 values 5/4/1/2/1/1/1/2, equal to the direct `CORE` query.
- V09: the Snowflake export contains all 8 metric names, with `source: REVORA_DB.CORE.INCIDENTS`.
- V10: `SERVICE_HEALTH` and `SERVICE_HEALTH_OSSIE_TEST` equal the original 2026-12-10 baseline.
- D99: fingerprint equal after the run (`fingerprint_equal=yes`), and exactly one
  `SERVICE_HEALTH_V2` view.

**Local comparison of the export.** `tools/ossie_check.py compare semantic/service_health_v2.ossie.yaml
snowflake/captures/003/service_health_v2_export.yaml --mode export` reports all 8 metrics
`NATIVE_EQUAL` and **PASS**. Eight C013 warnings say the export drops the `ANSI_SQL` dialects:
a portability loss in the round trip, not a change in Snowflake semantics.

**Status:** `SEMANTICS.SERVICE_HEALTH_V2` is **deployed to Snowflake and verified in Snowflake** by
the worksheet's own checks, which wrote the log rows in Snowflake. Claude independently confirmed
the single run, the registry, the source vector, the unchanged pre-existing views, the monitor,
and the exported definition. **Privilege limitation:** the inspection role cannot see or query
the new view (Q38), so its metric **values** were checked only by V08 as ACCOUNTADMIN. The
backend service role will receive explicit grants on it (stage 2 of
`docs/LIVE_DEPLOYMENT_SEQUENCE.md`). From then on the application can query its values
independently.

## 8. Service identity verification (REVORA_API_DEV_SVC, 2026-12-14 22:13 PST)

You ran worksheet 010 in Snowsight and reported 21 grants (USAGE ×7, SELECT ×8, REFERENCES ×6), all with `grant_option = false`. Claude then verified with the development key (`backend/.env`), read-only:

| # | Check | Query ID | Result |
|---|---|---|---|
| S1 | Identity | `01c914b3-020e-0b45-0035-bac3000331b2` | `CURRENT_USER = REVORA_API_DEV_SVC`, role `REVORA_API_READER`, warehouse `REVORA_DEV_WH`, **no secondary roles**. Available roles: `REVORA_API_READER`, `PUBLIC`, `SNOWFLAKE_LEARNING_ROLE` (the last two inherited through PUBLIC; see S9) |
| S2 | Grants to the role | `01c914b3-020e-266e-0035-bac3000431ae`, `01c914b3-020e-0b45-0035-bac3000331b6` | Exactly 21, granted by ACCOUNTADMIN, no grant option. SELECT on: the semantic view `SEMANTICS.SERVICE_HEALTH_V2`; `CORE.APPLICATIONS`, `CLOUD_RESOURCES`, `DEPARTMENTS`, `INCIDENTS`; `GOVERNANCE.OSSIE_MODEL_REGISTRY`, `OSSIE_RT_TEST_LOG`; `ONTOLOGY.ENTITY_RELATIONSHIPS` |
| S3 | Grants to the user | `01c914b3-020e-1b5e-0035-bac30003d19e` | Only `USAGE ON ROLE REVORA_API_READER` |
| S4 | Semantic views visible | `01c914b3-020e-29c6-0035-bac300053036` | All 6, including `SEMANTICS.SERVICE_HEALTH_V2` (the recon role could not see it, Q38) |
| S5 | `ALTER WAREHOUSE REVORA_DEV_WH SET AUTO_SUSPEND = 60` (the current value) | `01c914b3-020e-24e0-0035-bac3000411a2` | **Denied** (needs MODIFY) |
| S6 | `SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY` | `01c914b3-020e-24ac-0035-bac30004417a` | **Denied** (no access to the schema) |
| S7 | `CREATE TEMPORARY TABLE` in `CORE` | `01c914b3-020e-24e0-0035-bac30004119e` | **Succeeded**. Snowflake does not require CREATE TABLE for temporary tables ([CREATE TABLE](https://docs.snowflake.com/en/sql-reference/sql/create-table), access control). The table was session-scoped and dropped when the probe's session closed. Expected platform behaviour, not a grant |
| S8 | Live tests (`REVORA_SNOWFLAKE_IT=1 pytest -m snowflake tests/test_snowflake_live.py`) | (per query in the logs) | **7/7 passed**: non-admin role, summary 5/4/1/2/1/1/1/2, contract tables, repeatable bounded reads, every entity table, semantic-view listing, native metrics equal to CORE |
| S9 | Grants to PUBLIC (inherited by every role) | `01c914b3-020e-24e0-0035-bac3000411a6` | Account defaults include `USE AI FUNCTIONS`, `SNOWFLAKE.CORTEX_USER`, `SNOWFLAKE_LEARNING_ROLE` (OPERATE on `SNOWFLAKE_LEARNING_WH`, not covered by the resource monitor) and usage on the sample database. **Finding**: unreachable from Revora's fixed queries, but reachable with a stolen key. Optional fix, prepared and not executed: `snowflake/admin/011_public_role_hardening.sql` |
| S10 | API end to end, in-process with live Snowflake: `/health/ready`, `/api/v1/incidents/summary`, `/api/v1/incidents/summary/native` | `01c914b5-020e-1b5e-0035-bac30003d1a6`, `01c914b5-020e-24e0-0035-bac3000411b6`, `01c914b5-020e-0b45-0035-bac3000331be` | Ready as `REVORA_API_READER`. CORE summary 5/4/1/2/1/1/1/2. The native Semantic View metrics are **equal to CORE (no differences)**, with both query IDs in the response. A repeat call within 60 s is served from the cache (2 ms, no query) |

Note: the S7 probe was meant as a denial check. It was harmless because temporary tables are session-scoped, but it was a poor choice of probe.

## 9. PUBLIC role: account-wide impact of script 011 (measured 2026-12-15 08:00 PST)

Read-only, inspection role, `ACCOUNT_USAGE` (which lags by up to 2 h).

| # | Check | Query ID | Result |
|---|---|---|---|
| P1 | Users and their roles (`GRANTS_TO_USERS`) | `01c91700-020e-1b5e-0035-bac30003d2e6` | **3 users only**: your admin user (ACCOUNTADMIN, ORGADMIN, REVORA_RECON_RO), `REVORA_API_SVC` and `REVORA_API_DEV_SVC` (both REVORA_API_READER). Nobody else is affected |
| P2 | `USE AI FUNCTIONS` grantees | `01c91700-020e-24ac-0035-bac300044186` | PUBLIC, **ACCOUNTADMIN (its own direct grant)**, APP_PUBLIC (Native Apps) |
| P3 | Cortex model roles | `01c91703-020e-24ac-0035-bac30004418a` | ACCOUNTADMIN holds 133 directly; PUBLIC holds 1 |
| P4 | `CORTEX_USER` grantees | `01c91703-020e-2137-0035-bac3000391a2` | Not recorded in `GRANTS_TO_ROLES` (it is a system grant). `SHOW GRANTS TO ROLE PUBLIC` (S9) shows it on PUBLIC. **Whether ACCOUNTADMIN also holds it directly is not visible to the inspection role**; 011 checks this first |
| P5 | Learning objects | `01c91702-020e-25d0-0035-bac30004519a`, `01c91702-020e-2137-0035-bac30003919e`, `01c91702-020e-266e-0035-bac3000431ba` | ACCOUNTADMIN owns `SNOWFLAKE_LEARNING_ROLE`, `_DB` and `_WH`. `SNOWFLAKE_LEARNING_DB` has **0 schemas and 0 tables**: unused |
| P6 | Resource monitors | `01c91704-020e-24ac-0035-bac30004418e` | One monitor only: `REVORA_DEV_MONITOR` on `REVORA_DEV_WH`, **0.97 of 5 credits used**. `SNOWFLAKE_LEARNING_WH` has no monitor |

**Impact of the three revokes:**

- **The service users** lose Cortex AI functions and the learning role. This is the intent; Revora uses neither.
- **Your ACCOUNTADMIN sessions:**
  - `USE AI FUNCTIONS` stays (direct grant, P2), and so do the model roles (P3).
  - `CORTEX_USER` stays only if ACCOUNTADMIN holds it directly. 011 shows this before revoking, and re-grants it to ACCOUNTADMIN if needed, so the admin's Cortex access is unchanged.
  - Learning objects stay reachable, because ACCOUNTADMIN owns them. Only `USE ROLE SNOWFLAKE_LEARNING_ROLE` stops working, unless you grant it to yourself.
- **ORGADMIN and REVORA_RECON_RO sessions** lose the PUBLIC-inherited Cortex and learning access. Neither uses it.
- **Unaffected:** Native Apps (APP_PUBLIC keeps its own grant), Snowsight Copilot (its database role stays on PUBLIC), sample data, and REVORA_DB access.

**Rollback** (ACCOUNTADMIN; restores the exact previous state):

```sql
GRANT USE AI FUNCTIONS ON ACCOUNT TO ROLE PUBLIC;
GRANT DATABASE ROLE SNOWFLAKE.CORTEX_USER TO ROLE PUBLIC;
GRANT ROLE SNOWFLAKE_LEARNING_ROLE TO ROLE PUBLIC;
```

If 011 had to re-grant `CORTEX_USER` to ACCOUNTADMIN, that grant is harmless after a rollback
and can stay.

## Findings about the inspection access itself

- `CURRENT_AVAILABLE_ROLES()` in the restricted session listed every role granted to your user,
  including ACCOUNTADMIN (Q1). Snowflake's documentation says only that a restricted key
  authenticates when the requested role matches. It does not say whether the session can then
  switch roles with `USE ROLE`. This was **not tested**: the role-switch probe was blocked before
  it ran. **Until it is verified, treat the key as able to reach any role your user holds.** Its
  protection is a 7-day expiry and a narrow default role, not a hard boundary.
- `DEFAULT_SECONDARY_ROLES` for your user is ALL, but the restricted session showed no active
  secondary roles (Q1).
