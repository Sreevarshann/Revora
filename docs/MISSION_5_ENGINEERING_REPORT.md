# Mission 5 engineering report

Session of 2026-12-12. Start: `main` at `8eea2c1` (branch protection just enabled). Every change
went through a feature branch, a pull request and the four required checks (`backend`, `web`,
`secrets`, `e2e`); nothing was merged around them. No Snowflake object, permission, paid service,
deployment or GitHub setting was touched. All data is the synthetic fixture.

The audit and plan are in `docs/AUTONOMOUS_ENGINEERING_MISSION.md`.

## Pull requests

| PR | Branch | What | Result |
|---|---|---|---|
| #2 | `fix/api-security-edges` | Error envelope for 404/405, no OpenAPI in production, CSP/anti-framing headers, ASCII request ids, route-wide auth and minimum-role tests | Merged |
| #3 | `feat/graph-integrity` | G008 self-loops, G009 transitive cycles, deterministic traversal, finding docs | Merged |
| #4 | `fix/ossie-duplicate-models` | V003 and C002 for model names that differ only in case | Merged |
| #5 | `feat/proposal-persistence` | Optional tamper-evident append-only proposal log | Merged |
| #6 | `feat/assistant-tools` | Four evidence-backed read-only tools | Merged |
| #7 | `fix/source-ordering` | Truncation reporting, deterministic bounded reads, fixture/live order parity | Merged |
| #8 | `feat/web-finding-severity` | Severity labels and ordering for graph findings | Merged |
| #9 | `fix/studio-export-link` | Dead download link; proxy response-header allow-list | Merged |
| #10 | `fix/diff-duplicate-pairing` | Structural diff never pairs one of two duplicates | Merged |
| #11 | `feat/status-vocabulary-check` | Q014 status vocabulary, kept identical to the V01 gate | Merged |
| #12 | `fix/validator-path-disclosure` | Validation reports no longer disclose the server's schema path | Merged |
| #13 | `docs/mission-5` | Plan, architecture notes, this report, state files | This PR |

## Defects fixed (each with a regression test that fails on the old code)

| # | Defect | Impact | Fix |
|---|---|---|---|
| 1 | Unknown routes / wrong methods returned `{"detail": …}` with no request id | Inconsistent error contract | Starlette HTTP errors use the standard envelope |
| 2 | `/openapi.json` served in production | Route map disclosed | `openapi_url=None` in production; offline export unchanged |
| 3 | No CSP / anti-framing headers on API responses | Defence in depth missing | `default-src 'none'; frame-ancestors 'none'`, `X-Frame-Options: DENY` (not on dev `/docs`) |
| 4 | Non-ASCII caller request ids echoed (`str.isalnum`) | Log/header hygiene | ASCII-only pattern |
| 5 | Node-capped neighbourhood depended on source row order | Same graph, different answer | Stable neighbour order |
| 6 | Model names differing only in case passed validation | Comparison reported 7 metrics as missing that were present | V003 (validate), C002 (compare) |
| 7 | Structural diff paired with the last of two duplicates | Misleading diff beside the C002 error | Duplicates never paired |
| 8 | Snowflake reads never reported truncation (`LIMIT n`, then looked for row n+1) | Partial graph or list shown as complete | `LIMIT n+1`; the test fake now honours LIMIT like Snowflake |
| 9 | Bounded `SELECT * … LIMIT` reads had no order | Partial graph could change between refreshes | `HASH(*)` in the select list, ordered, helper column stripped |
| 10 | Fixture broke incident ties the opposite way to Snowflake | Fixture and live lists differ | Same `OPENED_AT DESC NULLS LAST, INCIDENT_ID` order |
| 11 | Studio "Download this version" linked to a path that does not exist on the web origin | Download returned an HTML 404; the e2e test asserted the dead href and fetched another URL | Link goes through the proxy with `download`; e2e follows the real href and clicks it |
| 12 | Proxy dropped `Retry-After`, `Content-Disposition`, `X-Content-SHA256`, `Cache-Control` | No retry hint on 429; export filename and digest lost | Response-header allow-list |
| 13 | Validation reports returned the schema's absolute path (`/Users/<name>/…` on a workstation) to analysts and viewers | Server layout and user name disclosed | Repo-relative path; the F-08 test now also rejects the repo root and home directory (it only looked for `/tmp`, which is how the leak hid) |
| 14 | A bug in my own first proposal-log design: an edit to the last record's non-text fields went undetected | Tamper evidence incomplete | Per-record checksum over all fields |

## Features

- **Security guards:** every non-public route must return 401 without a token (41 routes, taken
  from the schema), and a matrix pins the minimum role of each route for all four roles.
- **Ontology:** G008 (self-reference, warning) and G009 (transitive cycle, info) with an iterative
  Tarjan SCC checked against a brute-force reachability oracle on 200 random graphs and a
  20,000-node chain. G001–G009 documented with row handling.
- **Semantic governance:** `REVORA_PROPOSALS_PATH` enables a write-ahead, append-only JSON Lines
  log with per-record and chained SHA-256. A tampered, reordered, truncated or oversized log stops
  the API from starting. Refused in production; the path is never returned.
- **Data contract:** Q014 checks incident status against the V01 vocabulary; a test parses the batch
  SQL so the two cannot drift.
- **Assistant tools (no model):** `ontology_classes`, `relationship_path` (edge ids and source
  evidence, same edges as the graph API), `semantic_models` (SHA-256 per document) and
  `metric_definition` (exact expressions, the fields they read, `executed: false`).
- **Frontend:** graph findings show a text severity label and are ordered errors → warnings → info.

## Tests

| Suite | Start (`8eea2c1`) | End (`main` after all merges) |
|---|---|---|
| Backend pytest | 352 passed, 3 skipped | 419 passed, 3 skipped |
| `tools/ossie_check.py` unit tests | 25 | 28 |
| Web vitest | 66 | 72 |
| Playwright (CI, production build, Chrome) | 87 cases | 87 cases; passed in CI on every PR (the proposals journey now clicks the real download link) |

The 3 skipped backend tests are the live Snowflake tests, which need credentials. End totals were
measured on a clean checkout of `main` at `f31d280`. Every PR's required checks (`backend`, `web`,
`secrets`, `e2e`) passed on GitHub before it merged; PRs opened before an earlier merge were
brought up to date with `main` and re-checked, never merged around protection.

## Performance (local laptop, synthetic graphs; not Snowflake)

| Graph | Build | Neighbourhood (depth 3, ≤ 200 nodes) | Shortest path | Cycle scan |
|---|---|---|---|---|
| 2,020 nodes / 3,999 edges | 22 ms | median 0.57 ms | median 0.43 ms | 2 ms |
| 20,200 nodes / 39,999 edges | 240 ms | median 0.88 ms | median 5.9 ms, max 46 ms | 25 ms |

No bottleneck was found worth optimising; the stable-order change and the cycle scan stay well
inside these numbers.

## What this does not prove

- **No live Snowflake query ran.** The truncation and ordering SQL has only met the test fake.
  Batch 003 V02 is still blocked by a role privilege.
- **No model ran.** The tools are deterministic; the assistant itself does not exist.
- **The proposal log is a development store.** Tamper-evident, not tamper-proof; one process.
- **Rate limiting behind the web proxy** still keys every browser on the proxy's address (F-05).
  Trusting `X-Forwarded-For` safely depends on the hosting layer appending it, which was not
  verified, so it was left open rather than weakened.
- **WCAG**: automated checks only; no human screen-reader pass. Chrome only.

## Owner actions

1. Create a read-only Snowflake service user and run the live read path (`docs/DEPLOYMENT.md`).
2. Choose an identity provider for browser sign-in.
3. Decide on a production store for proposals.
