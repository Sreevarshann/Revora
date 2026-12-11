# M0 repository and security audit (2026-12-11, baseline `05bdcad`)

**Method:**
- Read every backend module that takes input (`main`, `settings`, `api/*`, `ossie/*`, `data/snowflake`), the web proxy, `next.config.ts` and CI.
- Ran a structural fuzz of the Ossie endpoints: 8 document positions × 9 wrong-typed values × 2 endpoints = 144 requests.
- Ran an alias-expansion timing probe, an oversized-body probe and a path-disclosure probe.

The threat analysis is in [THREAT_MODEL.md](THREAT_MODEL.md).

## Baseline (re-checked, not carried over)
- **Backend:** 85 passed / 3 skipped (the live Snowflake tests are opt-in). ruff, `ruff format` and `mypy --strict` are clean.
- **Web:** 42 tests passed; tsc, eslint and `next build` are clean.
- **CI:** green on `c588f82`.

## Findings

| ID | Sev. | Finding | Evidence | Status |
|---|---|---|---|---|
| F-01 | **High** (once deployed) | No authentication or authorization on any route (API2/API5:2023). Acceptable only for localhost use. | Route inventory | → M2 |
| F-02 | Medium | 72 malformed-model inputs crash `/semantic/validate` and `/semantic/compare` with HTTP 500 (wrong types in `fields`, `metrics`, `relationships`, `dialects`, `semantic_model`) | Fuzz: 72/144 → 500 | **Fixed in M1** |
| F-03 | Medium | No backend request-body limit. A 5 MB body is fully read and parsed (API4:2023) | Probe: 5 MB → 422 after a full read | **Fixed in M1** |
| F-04 | Medium | The web app sends no security headers (CSP, frame-ancestors, nosniff, referrer, permissions) | `next.config.ts` | **Fixed in M1** (with `'unsafe-inline'` scripts, see residuals) |
| F-05 | Medium | No rate limiting (API4:2023) | Route inventory | App-level fixed in M11 (per-client and per-subject token buckets, 429 + Retry-After; required in production). Per process only, and the client key is the proxy IP behind the web proxy. Gateway or shared-store limits → M15 |
| F-06 | Medium | CI actions referenced by tag, not SHA; checkout persists the token; no job timeouts | `ci.yml` | Fixed in M14: actions pinned to commit SHAs, `persist-credentials: false`, job timeouts, CycloneDX SBOMs. Branch protection is **not** enabled (GitHub API: "Branch not protected", 0 rulesets on 2026-12-11) and is the owner's decision |
| F-07 | Low | YAML anchors, aliases and unbounded nesting are accepted in untrusted YAML. Not currently exploitable (10⁵ expansions in 0.03 s), so this is defence in depth | Timing probe | **Fixed in M1** |
| F-08 | Low | `/validate` findings disclose the server temp path | Probe: `cannot read YAML /var/folders/…/model.yaml` | **Fixed in M1** |
| F-09 | Low | The proxy reads the whole body, then compares character length (not bytes) with the cap | `route.ts` | **Fixed in M1** |
| F-10 | Low | Free-text list params (`classes`, `relationships`, path ids) have no length bound | `api/graph.py` | **Fixed in M1** |
| F-11 | Low | `/semantic/views/{schema}/{name}` can raise `StopIteration` → 500 | Code reading | **Fixed in M1** |
| F-12 | Low | The Ossie checker prints a comparison table to stdout when called by the API | Fuzz output | **Fixed in M1** |
| F-13 | Info | Production settings don't yet require an auth configuration or HTTPS origins | `settings.py` | → M2 / M15 |
| F-14 | Info | Positive: parameterised SQL with allow-listed identifiers; admin roles refused; fixture data refused in production; `/docs` off in production; the error classifier hides driver text; the proxy allow-lists and re-encodes paths; there is no user-driven URL fetching; RDF is only parsed from repo files | Code reading | — |

## Architecture notes (no change needed now)
- **Sync work in routes:** the routes are synchronous `def`. FastAPI runs them in a threadpool, so the blocking Snowflake calls don't stall the event loop.
- **Graph caching:** the graph is cached for 30 s per process (`GraphService`), which is fine for a single instance. Multi-instance deployments would each hold their own cache.
- **Ossie checker loading:** `ossie/checker.py` imports `tools/ossie_check.py` by path, so the CLI and the API share one validator. The cost is that the checker writes temp files; they live in a private `TemporaryDirectory` and are removed afterwards.
