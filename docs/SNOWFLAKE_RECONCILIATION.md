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
| Q16 | `SHOW RESOURCE MONITORS` | `01c91218-020e-266e-0035-bac3000430d2`: 0 visible to this role |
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
| Warehouse `REVORA_DEV_WH` (Q9) | X-Small, auto-suspend 60 s, **resource monitor: null** | `PROJECT_STATE` says `REVORA_DEV_MONITOR` is attached (your report) |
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
| `QUALITY.OSSIE_RT_SERVICE_HEALTH_V2` (rehearsal view) | Batch 003 V02, or the rehearsal worksheet | **Absent** (Q4). V02 never succeeded |
| `SEMANTICS.SERVICE_HEALTH_V2` | Batch 003 Section D | Absent. Not authorised |
| Role `REVORA_API_READER`, user `REVORA_API_SVC` | `snowflake/admin/010_revora_api_readonly_service_user.sql` | Absent (Q10, Q14) |
| `REVORA_DEV_MONITOR` attached to `REVORA_DEV_WH` | Reported by you on 2026-12-10 | **Not attached** (Q9). Whether the monitor exists could not be seen by this role (Q16) |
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
| 1 | `snowflake/admin/005_reconciliation_corrections.sql` | Prepared, statically reviewed. **Superseded for this mission:** only its resource monitor is used, inside #2 (5 credits, NOTIFY 75 %, SUSPEND 100 %, approved 2026-12-14). The `REVORA_DEV_ROLE` grants and the default-warehouse change are deferred; they are not prerequisites | Not run. A separate decision if the non-admin role is needed later |
| 2 | `snowflake/worksheets/mission8_controlled_execution.sql` (M01, C01, P00, V00–V05, R01) | Locally tested (static tests incl. Ossie `sql-safety` on the rehearsal part). Approved 2026-12-14; run by you as ACCOUNTADMIN | Your Run All, then read-only verification |
| 3 | `snowflake/admin/010_revora_api_readonly_service_user.sql` | Locally tested; corrected for the `ENTITY_RELATIONSHIPS` view | Your approval, plus a backend key pair |
| 4 | Batch 003 Section D | **Not authorised** | A separate decision after reviewing #2's report |
| 5 | Cleanup: `REMOVE KEY PAIR REVORA_RECON_KEY`, `DROP ROLE REVORA_RECON_RO` | — | After the reconciliation work ends |

## Findings about the inspection access itself

- `CURRENT_AVAILABLE_ROLES()` in the restricted session listed every role granted to your user,
  including ACCOUNTADMIN (Q1). Snowflake's documentation says only that a restricted key
  authenticates when the requested role matches. It does not say whether the session can then
  switch roles with `USE ROLE`. This was **not tested**: the role-switch probe was blocked before
  it ran. **Until it is verified, treat the key as able to reach any role your user holds.** Its
  protection is a 7-day expiry and a narrow default role, not a hard boundary.
- `DEFAULT_SECONDARY_ROLES` for your user is ALL, but the restricted session showed no active
  secondary roles (Q1).
