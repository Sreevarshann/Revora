# Rate limiting and observability

Code: `backend/src/revora_api/ratelimit.py` and the request middleware in `main.py`.
Tests: `backend/tests/test_ratelimit.py`. This closes audit finding F-05 at the application
level. It has not been checked under load.

## Rate limits

| Bucket | Key | Default | Applies to |
|---|---|---|---|
| client | client IP from the socket | 600 / min, burst 120 | every route except `/health*` |
| expensive | authenticated principal (`method:subject`) | 30 / min, burst 10 | `POST /semantic/validate`, `/semantic/compare`, `/semantic/proposals`, `/data/dry-run`, `/ai/tools/{name}`, `GET /ontology/shacl`, `/ontology/inferences` |

When a limit is hit, the API returns 429 `RATE_LIMITED` with a `Retry-After` header and
`details.retry_after_seconds`/`scope`. Buckets refill continuously, and a refused call spends
nothing. At most 10,000 keys are kept, least recently used first out, so a flood of distinct
keys cannot exhaust memory.

Settings: `REVORA_RATE_LIMIT_ENABLED` (production refuses `false`),
`REVORA_RATE_LIMIT_IP_PER_MINUTE`/`_IP_BURST` and
`REVORA_RATE_LIMIT_EXPENSIVE_PER_MINUTE`/`_EXPENSIVE_BURST`. The general test suite turns
limiting off; `test_ratelimit.py` turns it on.

**Limits of this design:**
- The buckets are **per process**. With N workers or instances, the effective limit is N times
  higher. Use a shared store or a gateway limit before relying on these numbers (M15).
- **Behind the web proxy, every browser user shares the proxy's IP** for the client bucket.
  `X-Forwarded-For` is deliberately not trusted, because doing that safely needs a configured
  list of trusted proxies. The per-subject bucket still separates authenticated users.

## Metrics

`GET /api/v1/system/metrics` (administrator) returns, per `METHOD route-template`: the count,
status classes, latency buckets (≤ 5, 10, 25, 50, 100, 250, 500, 1000, 2500 and 5000 ms, plus
> 5000) and the mean. Route **templates** are used (`/api/v1/graph/entities/{entity_id}`), so
entity ids never become labels. Unmatched paths share the label `unmatched`. Counters are per
process and reset on restart. No Prometheus endpoint is added, which keeps the dependencies
unchanged.

## Logs

Each request logs one JSON line with the method, route template, path, status, duration in ms
and request id. Query strings, bodies and headers are never logged. Audit events
(`authentication_failed`, `authorization_denied`, `proposal_created`, `ai_tool_called` and
`mcp_tool_called`) go to the `revora.audit` logger. Tool calls record argument keys only.
