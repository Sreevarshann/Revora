# Read-only MCP server

`backend/src/revora_api/mcp_server.py` exposes the M9 tool registry (`docs/AI_ARCHITECTURE.md`)
over the Model Context Protocol, using the official Python SDK `mcp==2.3.0` (an optional extra).
Tests: `backend/tests/test_mcp.py`, which includes a real stdio subprocess round trip.

## Run

```bash
cd backend && uv sync --extra mcp && uv run python -m revora_api.mcp_server
```

Settings come from the same `REVORA_*` environment as the API. With `REVORA_DATA_SOURCE=fixture`,
results are synthetic fixture data, and every result says so in its provenance where the
underlying service provides one.

## Boundaries

- **Stdio only.** Nothing listens on a network port. The local client that launches the process
  is the trust boundary. There is no HTTP or SSE transport, and adding one needs auth design first.
- **One fixed role:** `REVORA_MCP_ROLE`, viewer by default. Values above analyst are rejected at
  startup. Tools above the role are neither listed nor callable.
- **Read-only.** Every tool is annotated `read_only_hint=true` and `destructive_hint=false`.
  There are no write, SQL or network tools.
- **Validation is Revora's.** SDK 2.x does not check arguments against the advertised schema, so
  each call is validated with the tool's Pydantic model, and unknown keys are rejected.
- **Readable errors.** Unknown tools, bad arguments, role refusals and not-found errors come back
  as `is_error` tool results with a client-safe message. They never include stack traces.
- **Untrusted output.** Results use the same envelope as `POST /api/v1/ai/tools/{name}`: hidden
  characters stripped, instruction-like text flagged, size-capped.
- **Logs go to stderr**, because stdout is the protocol channel. Each call is audited with the
  tool, the role and the argument keys only.

## Not verified

The server has not been tried with a third-party MCP client application. It was exercised only with the SDK's own
`Client`, both in-process and over a stdio subprocess.
