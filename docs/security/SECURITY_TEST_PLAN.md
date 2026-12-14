# Security test plan

What the security tests cover, how to run them, and what they cannot show. Every test here runs
locally or in CI against fixture data. None of them contacts Snowflake, an identity provider, an
AI model or a deployed service.

## How to run

```bash
cd backend && uv run pytest -q          # full backend suite, security tests included
cd web && npm test                      # vitest, including proxy route tests
cd web && npx playwright test           # browser tests (via `make e2e`)
cd backend && uv run pip-audit          # Python dependency advisories
cd web && npm audit                     # npm dependency advisories
```

## Test inventory by threat

| Threat | Test file | What it shows |
|---|---|---|
| Authn/authz, token validation (T1, Mission 6) | `backend/tests/test_auth.py`, `test_auth_contracts.py` | Every protected route rejects anonymous calls and lower roles. Unsigned, expired, wrong-audience and wrong-issuer tokens fail. `alg=none` fails. An IdP outage gives 503, not 401 |
| Fuzzed Ossie input (T2) | `test_properties.py`, `test_security_inputs.py` | Wrong-typed values never cause 5xx |
| Body size (T3, T7, M7-001) | `test_security_inputs.py`, `web/src/app/api/revora/[...path]/__tests__/route.test.ts` | Declared *and* streamed bodies over the cap are refused before full read. The proxy stops reading at the cap |
| Proxy fidelity (M7-002, M7-003) | `route.test.ts` | Invalid UTF-8 bytes arrive unchanged. 3xx responses are returned, not followed. Cookies and arbitrary headers (client `X-Forwarded-For` included) are dropped; only a well-formed bearer token passes; only allow-listed response headers return |
| Untrusted YAML (T4, M7-009) | `test_security_inputs.py`, `test_yaml_duplicate_keys.py` | Aliases, deep nesting and duplicate keys (any depth, any quoting) refused with 400 and a location |
| Path disclosure (T5) | `test_security_inputs.py` | No temp paths in validation output |
| Rate limits, metrics (T10, M7-010) | `test_ratelimit.py` | Bursts give 429. The limiter is bounded. Invented HTTP methods collapse to `OTHER` |
| SQL safety (T12, Mission 6) | `test_snowflake_repository.py`, `test_batch_003_static.py` | Values are bound as parameters. Only `SELECT/WITH/SHOW/DESCRIBE` reach the driver. Stacked statements are refused. Truncated metadata reads fail closed |
| Production misconfiguration (T13) | `test_settings_contracts.py`, `test_auth.py`, `test_proposals.py` | Production refuses fixture data, wildcard CORS, disabled or dev auth, plain-HTTP OIDC and the local proposal log |
| Proposal integrity (T20, Mission 6) | `test_proposal_log.py`, `test_proposal_repository_contract.py` | Chain tampering detected. Torn tail recovered into a sidecar. Concurrent writers serialised. Stale base gives 409 |
| Prompt injection at the tool boundary (T22, T26, M7-006/007) | `test_ai.py`, `test_injection_corpus.py` (fixture `injection_corpus.json`) | 11 hostile payloads in 29 tests (bidi, zero-width, tag smuggling, role switch, fake tool calls, markup) stay inside the data envelope, flagged and stripped. Tools stay read-only whatever the data says |
| MCP (T23, M7-004/005) | `test_mcp.py` | Tools above the role are neither listed nor callable. Unexpected exceptions give `TOOL_FAILED` without their text. Echoed names are bounded |
| Concurrency (M7-011) | `test_intelligence_ossie.py` | `sys.stdout` is restored after concurrent checker calls |
| Security properties | `test_security_properties.py` (hypothesis, derandomised) | Diff ignores list order and labels every change with a known compatibility. Untrusted-YAML checks accept or refuse cleanly with no other error. The read-only guard refuses every non-read and stacked statement |
| CI policy (T15, M7-008) | `test_ci_workflows.py` | Actions pinned to full SHAs. Read-only tokens and no privileged triggers. No untrusted event data in shell. Timeouts set and checkout credentials dropped. Downloaded binaries checked against a pinned digest. No repository secrets used |
| Browser (T6) | `web/e2e/journeys.spec.ts` | CSP present with `frame-ancestors 'none'` and without `unsafe-eval` |

## Adversarial probe (manual, repeatable)

The Mission 7 probe enumerates `app.openapi()["paths"]` and sends hostile path, query and body
values to each route in-process, with the development role set to admin so that every route is reachable. The values include traversal, NUL, long
strings, invalid UTF-8, deep JSON, YAML alias bombs and wrong types. It checks:

- No 5xx.
- No filesystem path, traceback, driver module name, `SECRET` marker or private-key header in any response.

Result on 2026-12-14: no defect. This is a scripted local probe. It is **not** a penetration test.

## What these tests cannot show

- Behaviour against live Snowflake: the read-only role, `ORDER BY ALL` and real error text.
  The live harness `tests/test_snowflake_live.py` is opt-in and has not been run.
- Behaviour of a real AI model given hostile data. The tests prove what the *tool boundary* does.
  They are not a model red-team.
- Deployed concerns: TLS, gateway limits, real client IPs (F-05), identity-provider configuration.
- Completeness: passing tests show that the listed cases are handled, not that there are no other
  vulnerabilities.
