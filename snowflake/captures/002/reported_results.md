# Batch 002 (revision 002-r2): results as reported by the operator

Source: you ran this in Snowsight and reported it in chat on 2026-12-10. Recorded verbatim, without interpretation.

- T01: PASS — incidents=5, unresolved=4, critical=2, other=3, unexpected_ids=0, applications=3, orphans=0, registry_rows=1
- T05: PASS — expected 5/4/2/3, got 5/4/2/3
- T09: PASS — expected 5/4/2/3, got 5/4/2/3
- Section 6 (informational), application-level aggregation:
  - Helix Billing Engine: 2 incidents, 1 unresolved
  - Orbit Catalog Service: 2 incidents, 2 unresolved
  - Quill Notification Hub: 1 incident, 1 unresolved
- Generation-1 export: Apache Ossie version 0.1.1 with four model-level metrics TOTAL_INCIDENTS, UNRESOLVED_INCIDENTS, CRITICAL_INCIDENTS, OTHER_INCIDENTS. (The export text itself was not provided.)
- Warehouse: REVORA_DEV_WH is X-Small, AUTO_SUSPEND = 60 s, resource monitor REVORA_DEV_MONITOR.

Not reported: T00, T02, T03, T04, T06, T07, T08, T10, the Section 5 verdict row, and the gen-1 export text.
Still to capture: `test_log.csv` and `gen1_export.yaml` (see `../README.md`). Batch 003 Section A retrieves both.
