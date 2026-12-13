# Data contract, quality checks and dry-run ingestion

The contract in `backend/src/revora_api/contracts.py` is now executable. Checks live in
`backend/src/revora_api/domain/quality.py`, batch parsing in `domain/ingest.py`, and the API in
`api/data.py`. Tests: `backend/tests/test_quality.py`.

Only the contract's own knowledge is used: the id and label column candidates, the five verified
INCIDENTS columns, the severity vocabulary, the relationship column candidates and the ontology's
relationship codes. No column is invented.

## Checks

| Code | Table | Severity | Check |
|---|---|---|---|
| Q001 | entity tables | error | An id column from the contract is present |
| Q002 | entity tables | error | Ids are not blank |
| Q003 | entity tables | error | Ids are unique (every duplicate row is flagged) |
| Q004 | entity tables | warning | Every row has a label |
| Q005 | INCIDENTS | error | SEVERITY is CRITICAL, HIGH, MEDIUM or LOW (case-insensitive, as in the semantic view) |
| Q006 | INCIDENTS | error | STATUS is not blank |
| Q007 | INCIDENTS | error | OPENED_AT is ISO-8601 |
| Q008 | INCIDENTS | error | APPLICATION_ID references an existing application |
| Q009 | ENTITY_RELATIONSHIPS | error | Endpoint types are known entity types |
| Q010 | ENTITY_RELATIONSHIPS | warning | RELATIONSHIP_TYPE maps to an ontology property (the same condition as graph finding G003) |
| Q011 | ENTITY_RELATIONSHIPS | error | Endpoint ids exist |
| Q012 | ENTITY_RELATIONSHIPS | warning | No duplicate (source, code, target) rows |
| Q013 | all | warning | No formula-like cells (`= + - @`, tab, CR); plain numbers such as `-5` are fine |
| Q014 | INCIDENTS | error | STATUS, when present, is a known lifecycle value: the same 12 values batch 003's V01 gate accepts (OPEN … CLOSED). Otherwise a typo such as `Resolvd` would silently count as unresolved |

Each result reports `checked`, `failed` and up to five sample ids. On the fixture dataset the only
finding is the planted unmapped code `D-PLAT MONITORS R-K8S-01` (Q010 warning). These results are
**fixture-only**; the checks have not run against Snowflake data.

## Endpoints

- `GET /api/v1/data/quality` (viewer). Runs every check over the current data source, up to
  `REVORA_QUALITY_MAX_ROWS` rows per table (default 5,000). The response is labelled with
  provenance: fixture data is marked as such, and truncation is stated.
- `POST /api/v1/data/dry-run` (analyst). Body: `table` (one of the five contract tables),
  `format` (`csv` or `json`) and `content` (≤ 1,000,000 characters). It reports
  `would_insert`, `would_update` (the id already exists), `rejected` (rows with an error) and
  the 1-based `rejected_rows`. The response always has `written: false`.

## Parser bounds (untrusted input)

- At most `REVORA_DRY_RUN_MAX_ROWS` rows (default 10,000), 64 columns and 4 KiB per cell.
- Column names must be identifiers and unique case-insensitively.
- CSV is parsed with `strict=True`, and ragged rows are refused.
- JSON must be an array of flat objects. Nested values and pathological nesting are refused with 400.

## Reference data, honestly

Existence checks (Q008, Q011) on a dry-run batch compare against the **currently configured**
source. With the fixture source, the response says the ids came from the synthetic fixture.
If the configured source is unavailable, those two checks are **skipped and the response says
why**. The endpoint never falls back to other data.

## Not done

- There is no real ingestion path. Loading into Snowflake would be a live mutation and needs
  explicit approval.
- There is no UI yet for the quality report or dry runs.
