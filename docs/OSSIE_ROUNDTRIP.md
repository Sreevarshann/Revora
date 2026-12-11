# Apache Ossie ↔ Snowflake metric round-trip: findings and rules

_Researched 2026-12-10 against the Ossie 0.1.1 tag and the Snowflake docs. Sources are at the bottom._

## Observed defect
`SEMANTICS.SERVICE_HEALTH` → `SYSTEM$READ_OSSIE_YAML_FROM_SEMANTIC_VIEW` → `SYSTEM$CREATE_SEMANTIC_VIEW_FROM_OSSIE_YAML` → `SERVICE_HEALTH_OSSIE_TEST` succeeds. However, the new view's metrics can't be queried, and `DESCRIBE` shows them stored inside a custom extension.

## Root cause (documented)
1. Ossie 0.1.1 has **only model-level metrics**: `semantic_model[].metrics`. Datasets have no `metrics` key, and the schema forbids adding one (`additionalProperties: false`).
2. `SERVICE_HEALTH` defines **table-scoped** metrics (`<table>.<metric> AS ...`). Snowflake's export docs say table-level metrics are "Moved to dataset custom_extensions" because Ossie supports only model-level metrics.
3. On import, custom extensions are "Preserved as-is" in extension metadata. They are **not recreated** as native metrics. Only top-level `metrics` map to native metrics, which become view-level **derived metrics**.
4. Result: the export → import cycle loses table-scoped metrics. This is how the products behave, not a mistake in your SQL.

## Rules Revora follows
| Rule | Reason |
|---|---|
| Write metrics only under `semantic_model[].metrics` | The only place 0.1.1 and Snowflake import both support |
| Write each metric as an aggregate over **declared fields**, as `dataset.field` | Derived metrics may aggregate dimensions and facts, but not reference physical columns directly |
| Give every field and metric a `SNOWFLAKE` dialect (and `ANSI_SQL` for portability) | Fields or metrics with neither are silently skipped. Snowflake prefers SNOWFLAKE |
| Query imported metrics **without** a table prefix: `METRICS total_incidents` | They're derived metrics |
| Never import over a protected name | The import procedure *replaces* any view with the same name |
| Round-trip tests run in `QUALITY` with `OSSIE_RT_*` names | Keeps `SEMANTICS` and `SERVICE_HEALTH` untouched |
| Snowflake-only metric features (PRIVATE, NON ADDITIVE BY, USING, synonyms) are added *after* import with `CREATE OR ALTER SEMANTIC VIEW`, in separate reviewed SQL | They can't be represented in portable Ossie 0.1.1 |

## Known lossy items (expected grey in the Studio diff, not failures)
- **Export:** table-level metrics and filters → extension. ASOF and RANGE relationships are dropped. Data types are dropped. Only one SNOWFLAKE dialect is emitted. Synonyms, sample values and PRIVATE go to extension.
- **Import:** field `label` is dropped. Multiple dialects collapse to one. `ai_context` and `custom_extensions` are kept only as metadata.

## Batch 002 audit (revision 002-r2, 2026-12-10)
Defects found in revision 1 (never run) and fixed:

| # | Defect | Fix |
|---|---|---|
| F1 | No fail-fast. Gen 2 ran even if gen 1 failed, and a success string could print anyway | 11 test blocks (T00–T10). Each checks that its prerequisite's latest result is PASS, logs PASS/FAIL/ERROR/BLOCKED, and raises an error naming the test |
| F2 | The metrics tested didn't match the required criteria | `critical_incidents` (P1) = 2 and `other_incidents` (not P1) = 3, with the invariant critical + other = total |
| F3 | Native discovery relied on undocumented DESCRIBE columns | Uses the documented `"object_kind"` ∈ {`METRIC`, `DERIVED_METRIC`} and `"object_name"` |
| F4 | The log recorded the wrong query ID and was tied to the old metric names | Generic test log `GOVERNANCE.OSSIE_RT_TEST_LOG` |
| F5 | Protected-view check done by eye | T00 baseline `created_on` → T10 asserts it is unchanged |
| F6 | MERGE can't detect extra rows or a changed table definition | T01 asserts the exact ID set, counts, no orphans, and that the registry row exists |
| F7 | Capture mixed in with the tests | Capture moved to its own read-only Section 7 |
| F8 | The import target wasn't enforced | `sql-safety`: imports only into `REVORA_DB.QUALITY`, with allow-listed model names |
| F10 | `GET_DDL('SEMANTIC_VIEW', …)` is wrong | `GET_DDL('SEMANTIC VIEW', …)` (documented spelling) |
| F11 | `$$` YAML can't be nested inside a scripting block | YAML registered in `GOVERNANCE.OSSIE_MODEL_REGISTRY` with `MERGE`; T02 reads it, and its SHA-256 lets you prove it's the Git model |

The four success criteria are separate tests:
1. **Metric metadata exists as native objects:** T03 (gen 1) and T08 (gen 2).
2. **Metrics are queryable:** T04 for gen 1 (ERROR = not queryable), and the query step of T09 for gen 2.
3. **Values are correct:** T05 (gen 1) and T09 (gen 2), each expecting 5/4/2/3 and critical + other = total.
4. **Definitions survive a second export → import:** T06 export, T07 re-import, then T08 and T09.

## Residual risks (documented gaps that only a Snowflake run can settle)
- **Root shape.** Snowflake's import examples use a flat root (`name:` at top level). The 0.1.1 schema requires the `semantic_model:` wrapper. We use the wrapper because it is schema-valid, and you already re-imported a wrapper-format export successfully.
- **Derived-metric creation.** The docs say model-level metrics map to view metrics, and that derived metrics may aggregate dimensions and facts. It isn't explicit that a `dataset.field` reference resolves. T03/T04 settle this.
- **Identifier case.** The metrics are queried unquoted (resolved as upper case). If import creates case-sensitive lower-case names, T04 reports ERROR "invalid identifier". T03 compares with `UPPER()`, so that case will be visible.
- **`RESULT_SCAN(SQLID)` after DESCRIBE/SHOW inside a block** isn't explicitly documented. If it fails, T00/T03 report ERROR with Snowflake's own message (e.g. about RESULT_SCAN or a query ID), which distinguishes a test-harness problem from a FAIL on the model.
- **The log row before a RAISE.** Whether it persists isn't documented for scripting blocks. The raised error message names the test regardless.
- **Snowsight "Run All" behaviour on errors** isn't documented. The prerequisite checks make the result correct either way.

## Runtime results: Batch 002 (002-r2) in Snowflake: VERIFIED 11/11
Sources: `snowflake/captures/002/test_log_summary.md` (your report of the full log) and `reports/local/batch002_results.report.json`.

| Criterion | Tests | Result |
|---|---|---|
| Protected view baseline / unchanged | T00, T10 | ✅ PASS / ✅ PASS |
| Fixture correct | T01 | ✅ PASS |
| Gen-1 import of the exact Git model | T02 | ✅ PASS. The sha256 `a75b8310…ece8f` equals the local `embed-check` prediction |
| Gen-1 metrics native | T03 | ✅ PASS: 4 × `DERIVED_METRIC` |
| Gen-1 metrics queryable / correct | T04, T05 | ✅ PASS / ✅ 5/4/2/3 |
| Export → re-import | T06, T07 | ✅ PASS |
| Gen-2 metrics native | T08 | ✅ PASS: 4 × `DERIVED_METRIC` preserved |
| Gen-2 metrics correct | T09 | ✅ 5/4/2/3 |
| Derived metric × dimension across the relationship (info) | Section 6 | ✅ Helix 2/1, Orbit 2/2, Quill 1/1 |

### What this proves, and what it doesn't
- **Proven:** Ossie 0.1.1 **model-level** metrics that aggregate declared `dataset.field`s (COUNT, SUM(CASE …)) import as native, queryable `DERIVED_METRIC`s. They survive Snowflake export → re-import with identical values, and `SERVICE_HEALTH` is untouched.
- **Not proven, and not claimed:** time-dimension semantics; multiple or composite relationships; ASOF/RANGE joins (documented as dropped); field labels and data types (documented as dropped); ANSI_SQL dialects (export keeps only SNOWFLAKE); synonyms, PRIVATE metrics, NON ADDITIVE BY and other Snowflake-only features (they become extensions); any other tool's import of the export.
- **Still unsupported:** table-scoped metrics (e.g. `SERVICE_HEALTH`'s) don't survive the round trip. They become extensions. Revora therefore defines all portable metrics at model level.

### Residual risks closed by this run
| Former risk | Settled by |
|---|---|
| The `semantic_model:` wrapper root might be rejected | T02 PASS |
| `dataset.field` references might not resolve in model-level metrics | T03/T04 PASS |
| Imported metric names might be case-sensitive | T04/T09 (unquoted references work) |
| `SHOW`/`DESCRIBE` + `RESULT_SCAN(SQLID)` inside blocks might not work | T00, T03, T08, T10 PASS |
| DESCRIBE object kind of imported metrics | `DERIVED_METRIC` (T03, T08) |

## Semantic-preservation report: fixture → gen-1 export
Basis: your summary of the export (version 0.1.1, four model-level metrics named in upper case) plus T05/T09. **The export text was not provided**, so the field-level comparison with `ossie_check.py compare --mode export` is still outstanding (`gen1_export.yaml`).

| Aspect | Finding | Classification |
|---|---|---|
| Spec version | 0.1.1 in the export | ✅ preserved |
| Metric placement | Model-level `metrics` (not dataset extensions) | ✅ preserved. This is the fix |
| Metric names | `total_incidents` → `TOTAL_INCIDENTS` etc. | **Formatting**: Snowflake normalizes unquoted identifiers to upper case. `compare` treats names case-insensitively |
| Metrics native + queryable after re-import | T08 (DERIVED_METRIC ×4), T09 (5/4/2/3) | ✅ preserved |
| Metric expressions | Not inspectable without the export text | ⏳ pending `compare` |
| ANSI_SQL dialect entries | Documented: export emits only the SNOWFLAKE dialect | **Portability loss, not semantic loss** (reported as `C013` warning) |
| Datasets, primary keys, relationship | Gen-1 relationship works (Section 6). Gen-2 not exercised with dimensions | ⏳ pending `compare` (`C020`/`C023`/`C030`) |
| Dimension / time-dimension / fact roles | Not inspectable without the export text | ⏳ pending `compare` (`C022`) |
| Snowflake vendor extensions | Unknown content | ⏳ pending. Only a concern if a metric appears *only* there (`C011`) |

## Sources
- https://github.com/apache/ossie/tree/osi-0.1.1-rc1 (`core-spec/osi-schema.json`, `core-spec/spec.md`, `converters/snowflake`)
- https://docs.snowflake.com/en/sql-reference/stored-procedures/system_create_semantic_view_from_ossie_yaml
- https://docs.snowflake.com/en/sql-reference/functions/system_read_ossie_yaml_from_semantic_view
- https://docs.snowflake.com/en/user-guide/views-semantic/sql
- https://docs.snowflake.com/en/sql-reference/sql/create-semantic-view
