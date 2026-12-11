# Performance measurements (local, synthetic)

These numbers come from `backend/scripts/bench.py` on **synthetic in-memory graphs on one
laptop**. They are **not** Snowflake measurements. They include no network, warehouse or
query time, and say nothing about live data volumes.

- **Machine:** Apple Silicon (arm64), macOS 26.6, Python 3.13.9
- **Method:** median of 5 runs, SHACL median of 2. Fixed random seed.
- **Graph shape per N entities:** 5% departments, 25% applications, 20% resources, 50% incidents.
  Each application has one owner, 1–2 resources and a 40% chance of one dependency. Each incident
  affects one application.
- **Re-run:** `cd backend && uv run python scripts/bench.py`

| Entities | Edges | Build | Reasoner (asserted / inferred) | SHACL (triples) | Quality checks | Search | Exposure / impact |
|---|---|---|---|---|---|---|---|
| 1,000 | 1,218 | 3.8 ms | 5.6 ms (2,218 / 2,806, complete) | 176 ms (5,718) | 5.7 ms | 0.03 ms | < 0.1 ms |
| 10,000 | 12,281 | 41 ms | 104 ms (22,281 / 28,162, complete) | 1.88 s (57,281) | 58 ms | 0.27 ms | < 0.1 ms |
| 50,000 | 61,246 | 282 ms | 457 ms (111,246 / **50,000, stopped by budget**) | **refused** (286,246 > 200,000 cap) | 291 ms | 1.6 ms | < 0.1 ms |

## What this shows

- **SHACL dominates.** pySHACL scales roughly linearly here, at about 33 µs per data triple. The
  200,000-triple cap (M4) refuses graphs above about 35,000 entities of this shape, and the
  10-second deadline gives about 5× headroom at 10k.
- **The reasoner budget is reached around 50k entities.** When it is, the result says
  `complete: false, stopped_by: max_facts` and is never a silent partial answer.
- **Intelligence queries and search are cheap**, thanks to adjacency lists and a linear scan.
  Search at 50k is 1.6 ms, so an index is not needed yet.
- **The API reads at most `REVORA_MAX_ROWS` (default 500, maximum 5,000) rows per table.** The
  live API therefore never builds graphs as large as the 50k case, and a truncated build is
  labelled in provenance. Larger estates need incremental or paged graph builds.

## Found while measuring

The reasoner's budget setting is named `max_inferred_facts`, but the code counted asserted plus
inferred facts against it. At 50k entities the asserted facts alone exceeded the budget, so no
inference was made at all. It now counts inferred facts only, as the name says.

## CI smoke budget

`backend/tests/test_perf_smoke.py` builds the 1k graph and fails if build plus reasoning takes
more than 2 s, or SHACL more than 10 s. Local medians are about 0.01 s and 0.18 s. The test only
catches order-of-magnitude regressions on slower CI runners.
