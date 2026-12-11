# Batch 002 (002-r2) — full test log, as reported by the operator

Source: you retrieved `REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG` in Snowsight and reported it in chat on 2026-12-10. Recorded verbatim.
The raw CSV export (batch 003 query A3) isn't in the repo yet. `test_log_transcribed_from_report.csv` is a transcription of this report, not a Snowsight download.

All 11 tests T00–T10 returned PASS.

- T00: Original SERVICE_HEALTH baseline recorded.
- T01: Synthetic fixture integrity passed.
- T02: First Ossie model import succeeded.
- T03: Four native DERIVED_METRIC definitions found.
- T04: All four imported metrics queryable.
- T05: First-generation values equal 5/4/2/3.
- T06: Ossie 0.1.1 export succeeded.
- T07: Second-generation import succeeded.
- T08: All four native DERIVED_METRIC definitions preserved.
- T09: Second-generation values equal 5/4/2/3.
- T10: Original SERVICE_HEALTH creation timestamp unchanged.

T02 model hash: a75b831005c5e762b0668465e3cddf891884ed95a29da4969d7c387f952ece8f
Local cross-check: `ossie_check.py embed-check` predicted the same SHA-256 for the Git fixture, so Snowflake imported exactly the version-controlled model.

Scope: this verifies the round trip for **this fixture** (two datasets, one relationship, four SUM/COUNT model-level metrics). It does not show that every Ossie or Snowflake feature is lossless. See docs/OSSIE_ROUNDTRIP.md.
