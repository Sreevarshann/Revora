# Threat register

Findings from Mission 7 (2026-12-14), plus earlier items that are still open. Each Mission 7
finding was reproduced locally against the fixture backend or the real route handler before it
was fixed. Each fix has a regression test that fails on the old code. No live system, third-party
service or Snowflake account was tested.

**Classes:** confirmed vulnerability, confirmed reliability defect, defence-in-depth improvement,
hypothetical risk, requires external verification, accepted limitation.
**Severity** follows the mission scale (P0 critical to P3 low). It reflects the actual impact in
the current deployment model: local or self-hosted, no production deployment.

## Mission 7 findings

| ID | Component | Class | Sev | Entry point and preconditions | Reproduction | Impact | Fix | Regression test | PR |
|---|---|---|---|---|---|---|---|---|---|
| M7-001 | Next.js proxy | Confirmed vulnerability (DoS) | P2 | Any client that can reach the web origin; POST with a chunked body and no `Content-Length` | Route test streams 50× the cap: **55 MB** was read before the 413 | Memory exhaustion of the web server. The M0 fix for F-09 bounded only declared lengths | Bodies are read with a running byte count and cancelled past the cap | `web/src/app/api/revora/[...path]/__tests__/route.test.ts` | #18 |
| M7-002 | Next.js proxy | Confirmed reliability defect | P3 | Any POST body containing invalid UTF-8 | Bytes `ff fe` arrived at the backend as `ef bf bd ef bf bd` | Request body silently altered in transit; what was validated was not what was sent | Raw bytes forwarded | same file | #18 |
| M7-003 | Next.js proxy | Defence in depth | P3 | Backend returns a 3xx (it currently never does) | `fetch` followed redirects by default | A redirect could carry the bearer token to another URL | `redirect: "manual"`; `Location` is not allow-listed | same file | #18 |
| M7-004 | MCP server | Confirmed vulnerability (information disclosure) | P3 | MCP client (local stdio) calls a tool that raises an unclassified exception | Test tool raising `RuntimeError("/Users/…/.env token=…")`: the exception escaped the handler | Raw exception text (paths, values) could reach the client | Logged by class only; generic `TOOL_FAILED` result | `backend/tests/test_mcp.py` | #19 |
| M7-005 | MCP server | Defence in depth | P3 | Unknown tool name of any length | 10,000-character name echoed in full | Response amplification | Echo capped at 64 characters | same | #19 |
| M7-006 | AI guard (`wrap_untrusted`) | Confirmed vulnerability (prompt-injection smuggling) | P2 | Text in any source column reaches an MCP client's model | Tag-encoded "ignore all instructions" passed through unstripped and unflagged | Invisible instructions delivered to an external model | Tag block, supplementary variation selectors, soft hyphen, ALM, MVS stripped; decoded tag text scanned | `backend/tests/test_injection_corpus.py` | #19 |
| M7-007 | AI guard | Confirmed defect (integrity) | P3 | Source data with two keys differing only by a hidden character | `{"STATUS": "OPEN", "STATUS​": "RESOLVED"}` became `{"STATUS": "RESOLVED"}` with no signal | A hidden key could silently replace a visible value | Both kept (`STATUS~2`), `key_collision` and `hidden_characters` signals | same | #19 |
| M7-008 | CI (`secrets` job) | Defence in depth (supply chain) | P3 | Attacker able to replace a gitleaks release asset | Checksum file was fetched from the same release | Integrity without authenticity | SHA-256 pinned in the workflow | `backend/tests/test_ci_workflows.py` | #20 |
| M7-009 | Ossie request YAML | Confirmed vulnerability (review integrity) | P2 | Editor submits a model with duplicate keys | Proposal with two `description:` keys stored as validated (201, pass); parser keeps the second | A reviewer reading the text sees one definition; every parser uses another | Duplicate keys at any depth or quoting style refused (400, key path and line) | `backend/tests/test_yaml_duplicate_keys.py` | #21 |
| M7-010 | Request metrics | Confirmed vulnerability (unauthenticated memory growth) | P3 | Any client; invented HTTP method names | 500 methods created 500 metric entries | Unbounded growth of a process-lifetime map | Unknown methods counted as `OTHER` | `backend/tests/test_ratelimit.py` | #21 |
| M7-011 | Ossie checker adapter | Confirmed reliability defect | P3 | Concurrent validate or compare requests | 8 threads left `sys.stdout` as a `StringIO` | Process stdout lost and accumulated in memory | Redirected section serialised with a lock | `backend/tests/test_intelligence_ossie.py` | #22 |

## Probed, no defect found

| Area | What was tried | Result |
|---|---|---|
| API routes | Every OpenAPI route × 11 hostile path/query values × 7 hostile bodies (deep nesting, invalid UTF-8, alias bombs, wrong types) | No 5xx and no path, traceback or secret in any response. The only non-4xx was the expected 503 for Snowflake-only views on the fixture backend |
| Export filename | Model ids with path and quote characters | Already sanitised to `[A-Za-z0-9._-]` |
| Semantic diff | Reordered metrics, fields and dialects; case-only renames | No changes reported (list-order invariance is now a hypothesis property) |
| Rate limiter | Key flood | Already LRU-bounded at 10,000 keys |
| RDF/SHACL | Remote imports, inference | No `owl:imports` resolution; SHACL runs with `inference="none"`; inputs are repo files and the built graph, not uploads |
| Dependencies | `pip-audit`; `npm audit` (all dependencies) | No known vulnerabilities |
| Frontend sinks | `dangerouslySetInnerHTML`, data-driven `href`, storage | One constant theme script; links built with `encodeURIComponent`; storage holds UI preferences only |

## Open items carried forward

| ID | Item | Class | Sev | Why it is open |
|---|---|---|---|---|
| F-05 | Behind the Next.js proxy, every browser shares the proxy's address for the per-client limit | Accepted limitation | P2 once deployed | Trusting `X-Forwarded-For` needs a verified proxy chain. No deployment exists, so the trusted boundary can't be established. Per-subject limits still apply to expensive routes. The proxy drops client-supplied XFF (tested) |
| F-04 | CSP keeps `script-src 'unsafe-inline'` | Accepted limitation | P3 | Next.js App Router inline RSC scripts; nonces need dynamic rendering of every page |
| F-01 | No browser sign-in flow | Requires owner decision | P1 once deployed | Needs an identity provider choice. Server-side OIDC verification is done and tested |
| ST-1 | Proposal log is tamper-evident, not tamper-proof; one process; refused in production | Accepted limitation | P2 for production | Production storage needs owner approval |
| SF-1 | Live Snowflake behaviour (ORDER BY ALL, read-only role, guard) | Requires external verification | — | No service user exists |
| B3-1 | Batch 003 V02–V05 recommendations (`docs/SNOWFLAKE_INTEGRATION.md`) | Requires owner decision | P3 | Changing the batch means a new revision and human review |
| OS-1 | The CLI validator (`tools/ossie_check.py`) does not flag duplicate YAML keys in repo-tracked models | Accepted limitation | P3 | Repo models are reviewed in pull requests. Request YAML is refused (M7-009) |
