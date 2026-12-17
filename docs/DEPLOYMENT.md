# Deployment configuration

> **Superseded for hosting (2026-12-16):** the public deployment is one Vercel project using
> Vercel Services; see [VERCEL_DEPLOYMENT.md](VERCEL_DEPLOYMENT.md). The Render material below is
> kept for reference only.

Status: **prepared, not deployed.** No Render, Vercel or Supabase resource has been created from
this repository yet. The one-time account steps are listed in `docs/USER_ACTIONS.md`. A
deployment counts as successful only after the production checks in
`docs/LIVE_DEPLOYMENT_SEQUENCE.md` stage 7 pass. A finished build is not enough.

| File | Purpose |
|---|---|
| `render.yaml` | Render Blueprint: one free Docker web service (`revora-api`), Oregon, `/health` check, manual deploys. Every credential is `sync: false` or a Secret File |
| `backend/Dockerfile` | Multi-stage uv build, no dev dependencies, non-root uid 10001, `/health` healthcheck, one worker, `REVORA_ENV=production` by default. Build context: the repository root |
| `web/Dockerfile` | Next.js standalone output, `node:24-slim`, runs as `node`. Vercel does not use it |
| `deploy/compose.yaml` | Local production-like run with read-only filesystems, `cap_drop: ALL` and ports bound to 127.0.0.1 |
| `.dockerignore`, `web/.dockerignore` | Keep `.env*`, `*.p8`, virtualenvs and build output out of the build context |

`backend/tests/test_deployment_config.py` keeps the Blueprint honest. It checks that:

- every variable is a real setting;
- nothing secret has a literal value;
- production essentials are pinned;
- the image cannot contain a key.

## Topology

```
browser ──https──▶ Vercel (Next.js, root `web`) ──https──▶ Render (FastAPI) ──key pair──▶ Snowflake
                    │  /api/revora/* proxy:                    │ verifies the Supabase JWT (JWKS)
                    │  attaches the session's access token,    │ reads/writes proposals via
                    │  X-Revora-Proxy-Auth + X-Revora-Client-IP │ Supabase PostgREST + RLS
                    └─ Supabase Auth (server-side only, httpOnly cookies)
```

The browser talks only to the Vercel origin. It never sees the backend URL, the Supabase keys or
an access token.

## Client addresses and rate limiting

The per-client rate limit needs the visitor's address. Behind Vercel and Render's load balancer,
the TCP peer is neither. `backend/src/revora_api/clientip.py` decides which address to use, in
this order:

1. **Trusted proxy (shared secret).**
   - The Next.js proxy sends `X-Revora-Proxy-Auth: <REVORA_PROXY_SHARED_SECRET>` and
     `X-Revora-Client-IP`, taken from Vercel's `x-real-ip` (or the first `x-forwarded-for` entry)
     and validated as an IP address.
   - The backend accepts that header only when the secret matches, compared in constant time.
     Anyone else who sends it is ignored.
   - Production refuses to start unless the secret is at least 32 characters.
2. **`REVORA_TRUSTED_PROXY_HOPS = n`** (0–5). Takes the n-th `X-Forwarded-For` entry from the
   right. The default is 0, because Render does not document how many hops it adds. Measure it
   after the first deploy before setting it.
3. Otherwise, the TCP peer. Direct callers that bypass Vercel then share one bucket per
   load-balancer address. That is stricter, never looser.

Uvicorn still runs with `--forwarded-allow-ips 127.0.0.1`, so a forged `X-Forwarded-For` header
never changes `request.client`.

## Production guards (enforced at start-up and covered by tests)

Production refuses:

- fixture data;
- disabled authentication;
- non-https OIDC or Supabase URLs, or a missing audience;
- HS256;
- a roles claim read from user-editable metadata;
- wildcard or non-https CORS;
- disabled rate limits;
- ACCOUNTADMIN or SYSADMIN as the Snowflake role;
- a missing or short proxy secret.

`/docs`, `/redoc` and `/openapi.json` return 404 in production.

## Environment

**Render (backend).** See `render.yaml` for the full list. You enter these in the dashboard:

- `REVORA_SNOWFLAKE_ACCOUNT`;
- `REVORA_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE`;
- `REVORA_OIDC_ISSUER` and `REVORA_OIDC_JWKS_URL`;
- `REVORA_SUPABASE_URL` and `REVORA_SUPABASE_PUBLISHABLE_KEY`;
- `REVORA_CORS_ORIGINS`;
- `REVORA_PROXY_SHARED_SECRET`;
- the Secret File `revora_api_svc.p8`.

**Vercel (web, root directory `web`).** All of these are server-only (no `NEXT_PUBLIC_`
prefix), so none is inlined into the browser bundle:

| Variable | Value |
|---|---|
| `REVORA_API_URL` | The Render service URL |
| `REVORA_PROXY_SHARED_SECRET` | The same value as on Render |
| `SUPABASE_URL` | `https://<ref>.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` (the app refuses `sb_secret_…`) |
| `REVORA_SITE_URL` | The Vercel production URL, used for magic-link redirects |

## Known limits

- Render's free plan spins down after 15 minutes idle. The first request afterwards waits for a
  cold start, about a minute.
- Rate limits are per process, and there is one worker. A shared store would be needed to scale
  out.
- Base images are pinned by tag, not digest.
- Branch protection on `main` (enabled 2026-12-11) requires the `backend`, `web`, `secrets` and
  `e2e` checks.
