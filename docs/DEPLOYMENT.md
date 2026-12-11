# Deployment artifacts (not deployed)

Nothing has been deployed, no image has been pushed, and no cloud resource exists. This
describes the artifacts and what a real deployment would still need.

| File | Purpose |
|---|---|
| `backend/Dockerfile` | Multi-stage uv build (`ghcr.io/astral-sh/uv:0.13.1`, `python:3.13-slim`), no dev dependencies, non-root uid 10001, `/health` healthcheck, one worker. It defaults to `REVORA_ENV=production`, `REVORA_DATA_SOURCE=snowflake` and `REVORA_AUTH_MODE=oidc`. Build context: the repository root |
| `web/Dockerfile` | Next.js standalone output (`NEXT_STANDALONE=1`), `node:24-slim`, runs as `node`, healthcheck on `/` |
| `deploy/compose.yaml` | Local production-like run: read-only root filesystems, `cap_drop: ALL`, `no-new-privileges`, ports bound to 127.0.0.1 |
| `.dockerignore`, `web/.dockerignore` | Keep `.env*`, keys, virtualenvs, node_modules and build output out of the build context |

## Verification status

- **Images were not built.** The Docker CLI is installed, but no daemon was running (Colima was
  stopped), and starting one was not part of this step.
- The web **standalone build** was built locally and its `server.js` was started. `/` and the
  proxied `/api/revora/health` returned 200, and the production CSP and `X-Frame-Options: DENY`
  were served, with no `X-Powered-By`.
- The backend's production guards are covered by tests. Production refuses to start with fixture
  data, disabled auth, non-https OIDC URLs, a missing audience, wildcard or non-https CORS, or
  rate limiting turned off.

## Required environment (API, production)

`REVORA_ENV=production`, `REVORA_AUTH_MODE=oidc`, `REVORA_OIDC_ISSUER` (https),
`REVORA_OIDC_AUDIENCE`, `REVORA_OIDC_JWKS_URL` (https), `REVORA_CORS_ORIGINS` (https only), and
the Snowflake connection settings in `backend/.env.example` (key-pair auth, read-only role).
Secrets come from the platform's secret store, never from the image or Git.

## Before a real deployment

1. **Identity provider.** Choose one and build the browser sign-in flow (BFF with Authorization
   Code + PKCE; `docs/security/AUTH.md`). Today only bearer tokens work.
2. **TLS** terminates at a load balancer or ingress. HSTS goes there.
3. **Proxy headers.** The API trusts `X-Forwarded-*` only from 127.0.0.1. Set
   `--forwarded-allow-ips` to the real proxy addresses, or the per-client rate limit keys on the
   proxy (`docs/OBSERVABILITY.md`).
4. **Gateway rate limits** or a shared store. The in-app limits are per process.
5. **Pin base images by digest** and scan the built images.
6. **Persistence.** Ossie proposals live in memory (`docs/OSSIE_PROPOSALS.md`).
7. **Snowflake.** A dedicated service user with a read-only role. Live verification is still
   outstanding (`PROJECT_STATE.md`).
8. **Branch protection** on `main`: Enabled on 2026-12-11: the `backend`, `web`, `secrets` and `e2e` checks must pass on an up-to-date branch, changes land through pull requests, admins are included, conversations must be resolved, and force pushes and deletion are blocked.
