# Revora threat model (M0, 2026-12-11)

**Scope:** the code at `05bdcad`, including the FastAPI backend, the Next.js frontend and its server-side proxy, the Ossie checker, the ontology, SHACL and R2RML artefacts, and CI.

**References:**
- OWASP ASVS 5.0.0 (May 2025, the current stable release; <https://asvs.owasp.org/>).
- OWASP API Security Top 10 2023 (<https://owasp.org/API-Security/editions/2023/en/0x11-t10/>).

These are used as review checklists. This is **not** a compliance assessment.

## System and trust boundaries

```
Browser ──(1)──▶ Next.js server (proxy /api/revora/*) ──(2)──▶ FastAPI ──(3)──▶ Snowflake | fixture JSON
                                                                │
                                                                └──(4)──▶ repo files (ontology, shapes, mappings, semantic/*.yaml)
CI runner ──(5)──▶ GitHub (read-only token) + gitleaks download
```

| # | Boundary | Trust change |
|---|---|---|
| 1 | Browser → Next.js | Anything from the browser is attacker-controlled: paths, query strings, bodies, headers. |
| 2 | Next.js → FastAPI | The proxy forwards only allow-listed paths. FastAPI must still treat every input as untrusted, because it can be reached directly when it's network-exposed. |
| 3 | FastAPI → Snowflake | Key-pair auth with a read role. Rows coming back (labels, YAML in the registry) are untrusted *data*. |
| 4 | FastAPI → repo files | Paths come from settings, never from requests. Model ids are resolved by exact match against an enumerated list (no path joins). |
| 5 | CI | `pull_request` (not `pull_request_target`), `contents: read`. Third-party actions are referenced by tag. |

**Assets:**
- Snowflake credentials (private key and passphrase).
- Data integrity and the truthfulness of provenance (fixture vs live).
- Service availability.
- The repository and its supply chain.
- Future: user identities and roles.

## Threats

Severity is the impact if the threat is realised in the **current** deployment posture (local, unauthenticated, read-only). Where a deployed system would score higher, the table says so.

| ID | Actor / entry point | Asset | Exploit scenario | Existing control | Mitigation (milestone) | Verification | Residual |
|---|---|---|---|---|---|---|---|
| T1 | Anonymous user, any route | All data; future write paths | There is no authentication, so anyone who can reach the API reads everything. Future editor/admin routes would be open. | Read-only API; local-only by default. | OIDC-compatible authN and server-side role checks (M2) | Negative tests per role (M2) | **High once deployed.** Fine on localhost |
| T2 | Anonymous user, `POST /semantic/validate`, `/compare` | Availability | Wrong-typed Ossie values crash the lint and diff with 500s (**72 crash cases found by fuzzing**) | Pydantic 256 KiB field cap | Type guards in the checker, diff and summary (M1) | Parametrised fuzz regression test | Low |
| T3 | Anonymous user, any POST | Availability (memory) | A multi-MB body is read and parsed in full before validation (measured: a 5 MB body → 422 *after* it was read) | Proxy 300 kB cap (only when going through Next.js) | ASGI body-size limit in the backend (M1) | Test: oversized body → 413 without parsing | Low |
| T4 | Anonymous user, inline YAML | Availability | YAML anchors and aliases ("billion laughs") and deep nesting. *Measured:* 10⁵ expansions finish in 0.03 s because no walker descends into them today. That could change with any new walker. | `yaml.safe_load` (no object construction) | Reject anchors and aliases and nesting deeper than 64 in untrusted YAML (M1, defence in depth) | Tests: alias doc → 400; deep doc → 400 | Low |
| T5 | Anonymous user, `/validate` | Information disclosure | Validation messages contain the server temp path (`/var/folders/.../model.yaml`) | `compare` already rewrites paths | Strip temp paths in `validate` too (M1) | Test: no `/var/`, `/tmp` or temp dir in messages | Low |
| T6 | Browser → Next.js pages | Clickjacking; XSS impact | No CSP, `frame-ancestors`, `X-Content-Type-Options`, `Referrer-Policy` or `Permissions-Policy` on the web app | React escaping; no `dangerouslySetInnerHTML` (to be checked in M1) | Security headers incl. CSP in `next.config.ts` (M1) | Browser check: headers present, no CSP violations on any route | Medium until verified with a nonce-based CSP |
| T7 | Browser → proxy | Availability | The proxy reads the whole body, then compares the UTF-16 *length* with a byte cap | Timeout 35 s | Check `Content-Length` first; count bytes (M1) | Unit test of the size check | Low |
| T8 | Anonymous user, graph routes | Availability (CPU) | Large `limit`/`depth`/`max_nodes` values | Server clamps to settings (depth ≤ 3, nodes ≤ 200); FastAPI bounds | Add `max_length` on free-text list params (`classes`, `relationships`, ids) (M1) | Test: long params → 422 | Low |
| T9 | Anonymous user, `/semantic/views/{schema}/{name}` | Availability / error hygiene | A view present in `DESCRIBE` but absent from the listing raises `StopIteration` → 500 | Allow-list of known views before `DESCRIBE` | Return 404 (M1) | Unit test with a fake repository | Low |
| T10 | Any client, high request rate | Availability | No rate limiting | None | Per-client token bucket for expensive POSTs (M11). Gateway limits at deploy time (M15) | Test: burst → 429 | Medium once deployed |
| T11 | Malicious or compromised Snowflake row (registry YAML, labels) | Integrity of the UI; future AI prompts | Labels or YAML carry instructions or markup | React escaping; YAML is parsed safely and treated as data | Treat as untrusted in the AI/MCP layers: tool outputs are never instructions (M9/M10) | Prompt-injection tests (M9/M10) | Medium for AI features |
| T12 | SQL injection via filters | Snowflake data | Incident filters or view names flow into SQL | Values bound as parameters; identifiers are constants or allow-listed; view names must match `SHOW` output and are quoted | Keep; add property tests (M12) | Existing tests + M12 | Low |
| T13 | Misconfiguration in production | Data truthfulness; access | Fixture data served as live; wildcard CORS; admin role | Settings refuse fixture data in production, wildcard CORS in production and admin roles | Also refuse production without auth configured, and require TLS-only origins (M2/M15) | Settings tests | Low |
| T14 | Credential leakage | Snowflake account | Secrets in logs, errors or the repo | `SecretStr`; error classifier hides driver text; gitleaks in CI; `.env` ignored | Structured-log redaction test (M11) | gitleaks green on full history | Low |
| T15 | Supply chain (actions, packages) | Repository, CI | Tag-referenced actions are moved; malicious dependency release | `uv.lock` and `package-lock.json` with `--locked`/`ci`; pip-audit and npm audit | Pin actions by SHA, `persist-credentials: false`, job timeouts (M14); SBOM (M14) | Workflow review | Medium |
| T16 | SSRF | Internal network | A feature that fetches URLs | **No feature fetches user-supplied URLs.** `BACKEND_URL` comes from the environment only. The proxy path is allow-listed and re-encoded | Keep remote fetching out of scope. Any future fetcher must use an allow-list (M9) | Grep audit: no `requests`/`httpx`/`urllib` on user input | Low |
| T17 | XXE / remote contexts in RDF | Files, network | Turtle and RDF parsing of untrusted input | RDF parsing happens **only** on repo files (ontology, shapes, mappings), never on request bodies. rdflib's Turtle parser has no external entity expansion | If RDF upload is added: size limit, Turtle/N-Triples only, no `owl:imports` resolution (M4) | n/a today | Low |
| T18 | Arbitrary code execution | Host | The checker is loaded with `importlib` from a fixed repo path. DuckDB `simulate` runs SQL built from repo YAML | Paths are fixed. `simulate` is CLI-only and not exposed by the API | Keep `simulate` out of the API; assert this in a test (M1) | Route inventory test | Low |
| T20 | Editor, `POST /semantic/proposals` | Availability (memory); integrity of history | Unbounded or duplicated proposals; tampering with history | Bounded store (503 when full, no eviction), idempotent on (parent, text), immutable (no PUT/PATCH/DELETE), SHA-256 of text and parent, 409 when the parent changed | Implemented (M6) | `test_proposals.py` | In memory only; lost on restart |
| T21 | Analyst, `POST /data/dry-run` | Availability; CSV injection downstream | Huge or ragged CSV, nested or deep JSON, formula cells | 1 MB body, 10k rows, 64 columns, 4 KiB cells, strict CSV, flat JSON only, Q013 flags formula cells, writes nothing | Implemented (M7) | `test_quality.py`, `test_properties.py` | Formula detection is advisory |
| T22 | Hostile text in source data → future model | Integrity of AI answers; data exfiltration | Prompt injection through labels, titles or YAML descriptions | No provider enabled; read-only typed tools with roles; untrusted-data envelope; hidden characters stripped; signals flagged; size cap; argument keys only in audit | Implemented (M9) | `test_ai.py` (hostile fixture) | Detection is heuristic; the defence is structural |
| T23 | Local process, MCP stdio | Data exposure | A local client calls tools above its trust level | Stdio only, fixed role capped at analyst, tools above the role neither listed nor callable, Revora-side validation | Implemented (M10) | `test_mcp.py` (in-process + stdio) | Anyone who can run the process can read what the role allows |
| T24 | Authenticated user, SHACL or reasoner routes | Availability (CPU) | Repeated expensive validation | SHACL triple cap + single-flight deadline, reasoner fact/round/time budgets, per-subject rate limit | Implemented (M4, M11, M13) | `test_shacl.py`, `test_reasoner.py`, `test_ratelimit.py`, `test_perf_smoke.py` | Per-process limits |
| T19 | Cross-tenant access | Data | n/a: single-tenant by design | — | No tenant claims will be made | — | n/a |

## Explicitly out of scope today
File uploads, archives, remote MCP transport, AI providers. None of these exist yet. Each gets its own threat entry when it is built.

## Mission 7 update (2026-12-14)

Mission 7 re-checked every boundary above against `main` after Mission 6 (`2813c83`…`9fb7a7e`).
Findings, reproductions and fixes are in [`THREAT_REGISTER.md`](THREAT_REGISTER.md). What changed
for each boundary:

| # | Boundary | Mission 7 change |
|---|---|---|
| 1 | Browser → Next.js | The proxy's body cap now holds for streamed (chunked) bodies, which it did not before (M7-001). Bodies are forwarded byte for byte (M7-002) and redirects are not followed (M7-003) |
| 2 | Next.js → FastAPI | Unchanged. The backend still counts streamed bytes itself, so direct exposure is covered too |
| 3 | FastAPI → Snowflake | Unchanged in Mission 7. Mission 6 added a read-only statement guard and refuses truncated metadata reads. See [`SNOWFLAKE_SECURITY.md`](SNOWFLAKE_SECURITY.md) |
| 3a | Source rows → AI/MCP clients | Unicode tag smuggling is now stripped and flagged (M7-006). Key collisions created by stripping are kept and signalled (M7-007). Unexpected tool errors no longer leak their text (M7-004). See [`AI_MCP_SECURITY.md`](AI_MCP_SECURITY.md) |
| 4 | Request YAML → Ossie | Duplicate mapping keys are refused (M7-009) |
| 5 | CI | The gitleaks binary is checked against a digest pinned in the workflow (M7-008). Workflow policy is asserted by tests |
| — | Process-wide state | Metric labels are bounded (M7-010). Checker stdout redirection is serialised (M7-011) |

New threats recorded:

| ID | Threat | Status |
|---|---|---|
| T25 | Streamed request bodies bypass a size check that only reads `Content-Length` | Fixed (M7-001) |
| T26 | Invisible instructions (tag characters, bidi controls, variation selectors) in source text reach an external model | Mitigated (M7-006). Detection stays heuristic; the defence is structural (typed read-only tools, data envelope) |
| T27 | A reviewer and the parser disagree about a model's content (duplicate keys) | Fixed for request YAML (M7-009); CLI gap recorded as OS-1 |
| T28 | Attacker-chosen values become unbounded metric or log keys | Fixed for HTTP methods (M7-010). Route labels already use the route template |

**Testing method:** local only. That means unit, property and contract tests; an in-process
adversarial probe of every OpenAPI route; and route-handler tests for the proxy. No penetration
test was performed. No external system, deployed service or live Snowflake account was tested.
