# Migration strategy: `SEMANTICS.SERVICE_HEALTH` → `SEMANTICS.SERVICE_HEALTH_V2`

Status (2026-12-14): batch 002 is verified (11/11). Step 4, the rehearsal in `QUALITY.OSSIE_RT_SERVICE_HEALTH_V2`, is **verified in Snowflake** (9/9, Mission 8; `docs/SNOWFLAKE_RECONCILIATION.md` §6). Step 5, the promotion into `SEMANTICS`, is prepared as worksheet m9-r1 and awaits your approval (`docs/SECTION_D_PROMOTION_AUDIT.md`). `SEMANTICS.SERVICE_HEALTH_V2` does not exist yet.

## Goal
A production semantic view whose metrics are defined in a version-controlled Apache Ossie 0.1.1 file and **survive export → import as native, queryable metrics**. The original `SERVICE_HEALTH` remains the untouched reference.

## Invariants
1. `SEMANTICS.SERVICE_HEALTH` is never replaced, altered or dropped. Its `created_on` is checked before and after every batch.
2. V2 is built only from **verified** `DESCRIBE TABLE REVORA_DB.CORE.INCIDENTS` output and the captured `SERVICE_HEALTH` DDL (batch 002, Part A). Column names are never guessed.
3. Model source of truth: `semantic/service_health_v2.ossie.yaml`. It must pass `ossie_check.py validate` (official 0.1.1 schema + Revora lint) before any SQL is generated.
4. V2 is first rehearsed under a scratch name in `QUALITY` (`OSSIE_RT_SERVICE_HEALTH_V2`), then imported into `SEMANTICS` under the new name `SERVICE_HEALTH_V2`.

## Steps
| # | Step | Where | Gate |
|---|---|---|---|
| 1 | Paste the Part A capture (DDL, export YAML, DESCRIBE, CORE columns) | you → repo `snowflake/captures/` | — |
| 2 | Map each `SERVICE_HEALTH` table metric to a model-level Ossie metric over `dataset.field`. Record every metric whose semantics can't be expressed portably (e.g. `NON ADDITIVE BY`, `USING`) in a "post-import Snowflake-only" list | local | `validate` PASS |
| 3 | Equivalence plan: for each metric, a query against `SERVICE_HEALTH` (table metric, `<table>.<metric>`) and against V2 (derived metric, no prefix), with expected equality, e.g. 5 total / 4 unresolved | local | reviewed by you |
| 4 | Batch 003a: rehearse in `QUALITY.OSSIE_RT_SERVICE_HEALTH_V2` with the same T-gates as batch 002 (native, queryable, values equal to the reference, gen-2 survives) | Snowsight | all PASS |
| 5 | Batch 003b: import into `REVORA_DB.SEMANTICS` (YAML name `SERVICE_HEALTH_V2`), then pre- and post-check that `SERVICE_HEALTH` is unchanged and V2 values equal the reference | Snowsight | all PASS |
| 6 | Snowflake-only additions (if any) via a separate, reviewed `CREATE OR ALTER SEMANTIC VIEW` on **V2 only** | Snowsight | your approval |
| 7 | App and Studio switch to V2. `SERVICE_HEALTH` stays as the reference and regression baseline | app | — |

## Collision safety
The import procedure *replaces* a view with the same name in the target schema. Before 003b:
- The YAML `name` must be exactly `SERVICE_HEALTH_V2`. `tools/ossie_check.py sql-safety` rejects any import CALL into `REVORA_DB.SEMANTICS` unless the embedded model name is on the allow-list `{SERVICE_HEALTH_V2}`, and always rejects `SERVICE_HEALTH`.
- 003b starts with an assertion: if `SERVICE_HEALTH_V2` already exists and has no matching PASS record in `GOVERNANCE.OSSIE_RT_TEST_LOG` from a previous Revora import, stop. (Whether the Ossie `description` becomes a view comment that could also be used isn't verified. Batch 002's DESCRIBE output will show it.)

## Rollback
V2 is additive. Rolling back means stopping its use in the app. Dropping it is a separate, explicit, approved action. The reference view is never involved.

## Implementation status (Step 004, revision 003-r1): prepared, not executed
| Item | File | Local status |
|---|---|---|
| Ossie 0.1.1 model | `semantic/service_health_v2.ossie.yaml` | ✅ official schema + lint PASS (`reports/local/v2_validate.report.json`) |
| SQL batch | `snowflake/batches/003_service_health_v2.sql` | ✅ embed-check PASS (registry SHA-256 `ac7bfc9fce0d0f2a45d2a41f4b806632a9724cb572bfdd0722183604197f7b84`); sql-safety PASS **only** with explicit targets QUALITY+SEMANTICS and models SERVICE_HEALTH_V2 / OSSIE_RT_SERVICE_HEALTH_V2 |

**Design decisions**
- **Columns:** only the verified `CORE.INCIDENTS` columns (INCIDENT_ID, APPLICATION_ID, SEVERITY, STATUS, OPENED_AT). V01 re-verifies them via `INFORMATION_SCHEMA.COLUMNS` before anything is imported.
- **Single dataset, no join yet.** `CORE.APPLICATIONS` columns beyond the key aren't verified (Section A5 captures them). The application dimension will be added in a later revision rather than guessed.
- **Severity metrics** use the business vocabulary CRITICAL / HIGH / MEDIUM / LOW (V01 fails on any other value). Nothing from the fixture's P1 scheme carries over.
- **Resolved rule:** `UPPER(status) IN ('RESOLVED','CLOSED')`. V01 asserts the outcome (5 total / 4 unresolved) and fails on any status outside a known lifecycle vocabulary, so the rule can't silently misclassify. A6 shows the real distribution.
- **Reconciliation with `SERVICE_HEALTH`:** V05 discovers its metrics from DESCRIBE and queries each one read-only, without guessing names. It requires V2's total (5) and unresolved (4) values to be present, and lists every metric=value for human confirmation.

**Run order:** Section A (read-only) → stop unless the batch-002 verdict is 11/11 → B → C (rehearsal) → **stop and report**. D (promotion) is a separate, deliberate step run only after the C results are reviewed; running it is the approval. E (report) follows D.

## Step 005 audit of 003-r1 (local, before any execution)
Revision 003-r1 had not run in Snowflake, so it was corrected in place. The YAML change moves the registry hash from `bdd1e6af…24c6f` to `ac7bfc9f…7b84`.

| # | Finding | Fix |
|---|---|---|
| A1 | `unresolved_critical_incidents` used `UPPER(status) NOT IN (…)`. A NULL status counted as unresolved in `unresolved_incidents` but not here, so the two metrics disagreed. | Changed to `COALESCE(UPPER(status), '') NOT IN (…)` in both dialects. NULL status now means unresolved everywhere. |
| A2 | V01/V04/V08 compared the metrics with `COUNT_IF(…)` counts whose NULL behaviour differs from the metrics' `CASE … ELSE 1`. | The direct counts now use the metric expressions verbatim (without the dataset prefix). |
| A3 | V01's vocabulary check `IFF(UPPER(x) NOT IN (…), x, NULL)` silently ignored NULL severity/status, because a NULL condition takes the ELSE branch. | `IFF(x IS NULL OR UPPER(x) NOT IN (…), COALESCE(x, '<null>'), NULL)`. A NULL now fails V01 visibly. |
| A4 | V00/V10 only looked in `SEMANTICS`. Where `SERVICE_HEALTH_OSSIE_TEST` lives was never verified, so it could have been missing from the baseline without anyone noticing. | `SHOW SEMANTIC VIEWS IN DATABASE REVORA_DB`. The snapshot is `schema.name=created_on`, and V00 requires `SEMANTICS.SERVICE_HEALTH`. The V06 collision guard stays scoped to `SEMANTICS`, which is correct. |
| A5 | V05 bound a cursor parameter into `RESULT_SCAN(?)`, which is unverified. | It now uses `RESULTSET := (… RESULT_SCAN(:qid) …)` (the `:qid` form ran successfully in batch 002) and `SELECT $1 INTO :v`. |
| A6 | V05 held metric values in `NUMBER` (scale 0), which would round a non-integer `SERVICE_HEALTH` metric such as an average. | `v FLOAT`. |
| A7 | A5's `AND … OR …` relied on operator precedence. | Parenthesised. The result is unchanged. |

**Unresolved definition vs real status values:** this can't be proven locally. In Snowflake, A6 lists the real `(severity, status)` distribution, and V01 fails if any status is NULL or falls outside the lifecycle vocabulary, or if the rule doesn't produce 5 total / 4 unresolved. If V01 fails because of a status value, the rule gets revised; it isn't widened just to make the test pass.

**Rerun safety (B, C):** B is a `MERGE` keyed on `(model_name, model_revision)`, so it creates one row and updates it in place on reruns. C writes only (a) append-only log rows (the verdict reads the latest row per test; V10 compares against the *earliest* V00 baseline) and (b) a `CREATE OR REPLACE` of Revora's own rehearsal view `QUALITY.OSSIE_RT_SERVICE_HEALTH_V2`. C writes nothing to CORE, SEMANTICS or ONTOLOGY and never touches the protected views, which are only read.
