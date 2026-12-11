# Snowflake result captures

These are real outputs from Snowsight runs, saved here so every claim in `PROJECT_STATE.md` can be traced to evidence. Nothing in this folder is generated or edited by hand.

**Never save** credentials, tokens, connection strings, or your account URL or locator here.

## Batch 002 (revision 002-r2) → `snowflake/captures/002/`

| File | How to produce it in Snowsight |
|---|---|
| `test_log.csv` | Run `SELECT * FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG WHERE batch_version = '002-r2' ORDER BY run_at;` → results pane → **Download → CSV** |
| `gen1_export.yaml` | Section 5's last query (`gen1_export_yaml`): copy the cell value into this file |
| `errors.txt` | Any error text shown in Snowsight, verbatim, one block per test (`T03: <message>`) |
| `section6_by_application.csv` | Section 6 result (informational) |
| `service_health_ddl.sql` | Section 7: `GET_DDL('SEMANTIC VIEW', …)` cell |
| `service_health_describe.csv` | Section 7: `DESCRIBE SEMANTIC VIEW …SERVICE_HEALTH` → Download CSV |
| `service_health_export.yaml` | Section 7: `SYSTEM$READ_OSSIE_YAML_FROM_SEMANTIC_VIEW` cell |
| `core_<table>_columns.csv` | Section 7: each `DESCRIBE TABLE` → Download CSV (departments, applications, cloud_resources, incidents, entity_relationships) |
| `warehouse.csv` | Section 7: `SHOW WAREHOUSES LIKE 'REVORA_DEV_WH'` → Download CSV |

If saving files is inconvenient, paste the same content into the chat and it will be saved here verbatim.

## Local evaluation (after the files exist)
```bash
python3 tools/ossie_check.py results snowflake/captures/002/test_log.csv --batch-version 002-r2 --json-out snowflake/captures/002/results.report.json
python3 tools/ossie_check.py compare semantic/fixtures/ossie_rt_fixture.ossie.yaml snowflake/captures/002/gen1_export.yaml --mode export --json-out snowflake/captures/002/gen1_export.report.json
```
The round trip is **verified** only if `results` reports `ROUND-TRIP VERIFIED (11/11)` **and** the export `compare` passes. The second check catches a metric that Snowflake kept queryable but exported only as an extension.
