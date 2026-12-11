# Batch 003 (revision 003-r1): Snowsight runbook for Sections A, B and C

Scope: read-only checks, register the V2 model, and rehearse it in `QUALITY`.
**Section D (promotion into `SEMANTICS`) is out of scope here.** It runs only after you've reviewed the C results.

## Before you start
1. In Snowsight, go to **Projects → Worksheets → + SQL Worksheet** and paste the full contents of `snowflake/batches/003_service_health_v2.sql`.
2. In the worksheet context, set the role to the one you used for batch 002, and the warehouse to `REVORA_DEV_WH` (X-Small, 60 s auto-suspend).
3. Run each statement on its own: put the cursor in it and press **Cmd+Enter**. Don't use **Run All**. Each test block is a single `EXECUTE IMMEDIATE $$ … $$;` statement, so select from `EXECUTE IMMEDIATE` through the closing `$$;`.
4. Expected cost: a few seconds of X-Small compute. No Cortex/AI services are used.

## Section A: read-only (nothing is written)
| Stmt | Expected | Save as |
|---|---|---|
| A1 | 11 rows T00–T10, all `PASS` | (optional) |
| A2 | `ROUND-TRIP VERIFIED: 11/11 tests passed` | (screenshot or copy) |
| A3 | the full 002-r2 log | Download → CSV → `snowflake/captures/002/test_log.csv` |
| A4 | one cell: the gen-1 Ossie export | copy cell → `snowflake/captures/002/gen1_export.yaml` |
| A5 | column list for CORE.INCIDENTS / APPLICATIONS / DEPARTMENTS / CLOUD_RESOURCES and ONTOLOGY.ENTITY_RELATIONSHIPS | `snowflake/captures/003/core_columns.csv` |
| A6 | `(severity, status, incidents)` rows summing to 5 | `snowflake/captures/003/incident_profile.csv` |
| A7 | DDL of `SERVICE_HEALTH`, then its DESCRIBE | `003/service_health_ddl.sql`, `003/service_health_describe.csv` |

**Gate:** if A2 isn't exactly the verified text, stop and send A1–A2.
**Check A6 yourself:** every status should be one of OPEN, NEW, ACKNOWLEDGED, ASSIGNED, INVESTIGATING, IDENTIFIED, IN_PROGRESS, MITIGATED, MONITORING, ON_HOLD, RESOLVED, CLOSED, and exactly 1 incident should be RESOLVED or CLOSED (5 total − 4 unresolved). V01 enforces this automatically, but seeing it first lets you anticipate a V01 FAIL.

## Section B: register the model (one idempotent MERGE)
- Run the single `MERGE INTO REVORA_DB.GOVERNANCE.OSSIE_MODEL_REGISTRY …` statement.
- Expected the first time: `number of rows inserted = 1`. On a rerun: `number of rows updated = 1`, and no duplicate is created because the MERGE is keyed on `(model_name, model_revision)`.
- Optionally confirm the hash with:
  ```sql
  SELECT model_name, model_revision, yaml_sha256 FROM REVORA_DB.GOVERNANCE.OSSIE_MODEL_REGISTRY WHERE model_name = 'SERVICE_HEALTH_V2';
  ```
  Expected: `ac7bfc9fce0d0f2a45d2a41f4b806632a9724cb572bfdd0722183604197f7b84`.

## Section C: rehearsal in QUALITY (V00 → V05, in order)
Each block returns a single `Vnn PASS: …` string. On failure it raises `REVORA Vnn FAILED/BLOCKED …` and later blocks report BLOCKED. Stop at the first failure and send that message.

| Test | Writes | Expected return |
|---|---|---|
| V00 | 1 log row | `V00 PASS: SEMANTICS.SERVICE_HEALTH=<ts>;<schema>.SERVICE_HEALTH_OSSIE_TEST=<ts>`. This records where `SERVICE_HEALTH_OSSIE_TEST` actually lives. |
| V01 | 1 log row | `columns=5/5 opened_at_temporal=1 rows=5 distinct_ids=5 null_ids=0 unresolved=4 statuses=[…] unexpected_severity=[] unexpected_status=[]` |
| V02 | 1 log row + `CREATE OR REPLACE` of **Revora's own** `QUALITY.OSSIE_RT_SERVICE_HEALTH_V2` | `imported … (yaml sha256 ac7bfc9f…7b84)` |
| V03 | 1 log row | `native=8/8 […]` (DERIVED_METRIC) |
| V04 | 1 log row | `v2 …=5/4/1/c/h/m/l/uc core=` the identical eight numbers. c+h+m+l = 5. |
| V05 | 1 log row | `v2 total=5 unresolved=4 \| SERVICE_HEALTH: <metric>=<value>; …` (must include 5 and 4) |

**Rerun safety:** rerunning B or C doesn't duplicate data. The log is append-only, and the verdict reads the latest row per test (V10 uses the earliest V00 baseline). The only object C creates or replaces is the Revora-owned rehearsal view in `QUALITY`. `SERVICE_HEALTH` and `SERVICE_HEALTH_OSSIE_TEST` are only read.

**Untested in Snowflake (watch these):** V05 uses `RESULTSET` + cursor + `EXECUTE IMMEDIATE` inside a loop for the first time in this project. If V05 returns ERROR, send the message. V01–V04 already establish V2 correctness on their own.

## Send back
- The return string of V00–V05 (or the first error).
- The capture files from A3–A7.
- Don't run Section D yet.
