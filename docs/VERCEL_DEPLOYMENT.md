# Vercel deployment (Vercel Services, Hobby)

Status: **deployed on 2026-12-16 at https://revora-ivory-seven.vercel.app** (project
`srees-projects-a57138cd/revora`, Production, from `main`). The 20 checks below pass against the
live site; signing in on the deployed site is still to be confirmed by the owner. One Vercel project (`revora`) built
from `main` with Root Directory `./` and the **Services** preset. It needs no Render, no paid plan,
no new database and no Snowflake object other than one service user (script 013).

Sources (read 2026-12-16): [Services](https://vercel.com/docs/services),
[configuration reference](https://vercel.com/docs/services/config-reference),
[routing](https://vercel.com/docs/services/routing), [bindings](https://vercel.com/docs/services/bindings),
[pricing](https://vercel.com/docs/services/pricing), [FastAPI](https://vercel.com/docs/frameworks/backend/fastapi),
[Python runtime](https://vercel.com/docs/functions/runtimes/python) and
[function limits](https://vercel.com/docs/functions/limitations). Services are in **Beta on all
plans**, Hobby included.

## Architecture

```
browser ──https──▶ web (Next.js, public) ──binding REVORA_API_URL──▶ backend (FastAPI, private) ──key pair──▶ Snowflake
                    │  /api/revora/* proxy: token forwarding,            │
                    │  path allow-list, body cap, client address         └──caller's token, RLS──▶ Supabase
                    └──httpOnly cookies──▶ Supabase Auth
```

| Service | Root | Public? | Reached by |
|---|---|---|---|
| `web` | `web/` | Yes: the only top-level rewrite, `/(.*)` → `web` | Visitors |
| `backend` | `backend/` | **No.** No rewrite names it, and Vercel keeps such a service internal | `web` only, through the binding |

The browser keeps talking to one origin, as it does locally. Every backend call still goes
through `web/src/app/api/revora/[...path]/route.ts`. That route:
- forwards the Supabase token as a bearer token;
- allow-lists paths and rejects dot segments;
- caps request bodies at 1.1 MB;
- names the visitor's address, signed with `REVORA_PROXY_SHARED_SECRET`.

The backend repeats every check of its own: JWT verification, roles, RLS, rate limits and body
limits. Vercel says a binding "does not authenticate or authorize the call", so nothing relies on
the binding for security.

Because the backend has no public route, it can't be called directly from the internet. There is
no public `/api` rewrite that would bypass the proxy.

### Final `vercel.json`

```json
{
  "services": {
    "web": {
      "root": "web/",
      "framework": "nextjs",
      "bindings": [
        { "type": "service", "service": "backend", "format": "url", "env": "REVORA_API_URL" }
      ]
    },
    "backend": {
      "root": "backend/",
      "framework": "fastapi",
      "entrypoint": "app:app",
      "functions": {
        "app.py": {
          "maxDuration": 60,
          "excludeFiles": "{tests/**,.venv/**,.data/**,.hypothesis/**,.pytest_cache/**,.mypy_cache/**,.ruff_cache/**,**/__pycache__/**,scripts/bench.py,Dockerfile,.env*,*.p8,*.pem}"
        }
      }
    }
  },
  "rewrites": [
    { "source": "/(.*)", "destination": { "service": "web" } }
  ]
}
```

`backend/tests/test_vercel_deployment.py` checks the following:
- the backend stays private;
- the binding name matches what the proxy reads;
- the entry point exists;
- the duration stays within Hobby limits;
- secrets and tests are excluded from the bundle.

## How the backend runs serverless

| Concern | How it is handled |
|---|---|
| Entry point | `backend/app.py` exposes `app = create_app()`. Local `make dev` and `make demo` still use `uvicorn --factory revora_api.main:app_factory` and never import it |
| Fail closed | On Vercel (`VERCEL=1`), `app.py` refuses to start unless `REVORA_ENV=production`. The production settings validator then requires OIDC, `https://` issuer and CORS origins, rate limiting, and no fixture data. A deployment whose variables are missing serves errors, never a development-mode API |
| Repository artefacts | The API reads `ontology/` (OWL, SHACL, both R2RML mappings), `semantic/` (Ossie models), `vendor/ossie-0.1.1/` (schema), `tools/ossie_check.py` and `snowflake/captures/` (captured evidence). A service bundle holds only `backend/`. The build step `backend/scripts/vercel_bundle.py` (`[tool.vercel.scripts] build`) copies those files into `backend/bundle/` with the same layout, and `revora_api.settings` finds them there. Model ids such as `git:semantic/service_health_v2.ossie.yaml` are unchanged. The step fails the build if any artefact is missing |
| Python and dependencies | Python 3.13 (`backend/.python-version`, matching CI and the Dockerfile), installed from `uv.lock`. The Linux dependency set measures 122 MB, against Vercel's 500 MB uncompressed Python limit |
| Snowflake key | `REVORA_SNOWFLAKE_PRIVATE_KEY` holds the **encrypted** PKCS#8 key, base64-encoded (PEM text is accepted too). `REVORA_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE` holds its passphrase. Both are Sensitive variables, server-only, and never visible to the browser. The key is decrypted once per warm instance. The path setting stays for local development, and the two settings may not both be set |
| Connections | One short Snowflake connection per query, closed afterwards. No pool or keep-alive, so a frozen or recycled instance leaks nothing. `STATEMENT_TIMEOUT_IN_SECONDS` is 30 and the login timeout is 15 s |
| Timeouts | Backend function `maxDuration` is 60 s, above the 30 s statement timeout plus login. The web proxy waits 35 s and returns a labelled `BACKEND_TIMEOUT` |
| Caching | The aggregate reads (incident summary, native Semantic View metrics) are cached in memory per instance for `REVORA_QUERY_CACHE_SECONDS` = 300. Fluid compute reuses instances, so most page loads don't resume the warehouse. A cold instance queries again |
| Local storage | None needed. Proposals and preferences live in Supabase. The append-only file log is refused in production. Temporary files for the Ossie checker go to the system temp directory and are deleted at once |
| Always-on process | None needed. No background jobs, schedulers or startup work beyond loading the ontology |

### Distributed rate limiting: a known limitation

The rate limiters (`ratelimit.py`) are in memory, **per function instance**:
- per client: 120 requests a minute with a burst of 60 in production;
- for expensive work: 30 a minute with a burst of 10.

Fluid compute may run several instances, so the effective limit is "per client, per instance".
Making it exact would need a shared store such as Redis, which is a new service and is out of
scope.

Snowflake spend stays bounded anyway:
1. Anonymous visitors are viewers. They can't validate, compare, propose or review.
2. Aggregate reads are cached for 5 minutes.
3. Every statement times out after 30 s.
4. `REVORA_DEV_WH` keeps its **five-credit resource monitor**, which is the hard ceiling. This
   deployment doesn't touch it.

## Environment variables (Production)

Set these with `tools/vercel_deploy_setup.sh env <site-url>` (below), or by hand in Vercel
under Project → Settings → Environment Variables → Production. Vercel shares project variables
across services. None of them starts with `NEXT_PUBLIC_`, so Next.js never sends one to the browser.

| Variable | Value | Used by | Type |
|---|---|---|---|
| `REVORA_API_URL` | **Do not set.** The binding supplies it | web | (generated) |
| `REVORA_ENV` | `production` | backend | Plain |
| `REVORA_DATA_SOURCE` | `snowflake` | backend | Plain |
| `REVORA_SNOWFLAKE_ACCOUNT` | Your account identifier (orgname-accountname) | backend | Plain |
| `REVORA_SNOWFLAKE_USER` | `REVORA_API_VERCEL_SVC` | backend | Plain |
| `REVORA_SNOWFLAKE_ROLE` | `REVORA_API_READER` | backend | Plain |
| `REVORA_SNOWFLAKE_WAREHOUSE` | `REVORA_DEV_WH` | backend | Plain |
| `REVORA_SNOWFLAKE_DATABASE` | `REVORA_DB` | backend | Plain |
| `REVORA_SNOWFLAKE_PRIVATE_KEY` | base64 of `~/.revora/keys/revora_api_vercel_svc.p8` (still encrypted) | backend | **Sensitive** |
| `REVORA_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE` | From the Keychain (`revora-snowflake-key` / `revora-api-vercel-svc`) | backend | **Sensitive** |
| `REVORA_AUTH_MODE` | `oidc` | backend | Plain |
| `REVORA_OIDC_ISSUER` | `https://<project-ref>.supabase.co/auth/v1` | backend | Plain |
| `REVORA_OIDC_AUDIENCE` | `authenticated` | backend | Plain |
| `REVORA_OIDC_JWKS_URL` | `https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json` | backend | Plain |
| `REVORA_OIDC_ALGORITHMS` | `["ES256","RS256"]` | backend | Plain |
| `REVORA_ANONYMOUS_ACCESS` | `viewer` (public read-only demo) | backend | Plain |
| `REVORA_SUPABASE_URL` | `https://<project-ref>.supabase.co` | backend | Plain |
| `REVORA_SUPABASE_PUBLISHABLE_KEY` | The publishable key (`sb_publishable_…`), never a secret key | backend | Plain |
| `REVORA_CORS_ORIGINS` | `["https://<site>"]` | backend | Plain |
| `REVORA_QUERY_CACHE_SECONDS` | `300` | backend | Plain |
| `REVORA_RATE_LIMIT_IP_PER_MINUTE` | `120` | backend | Plain |
| `REVORA_RATE_LIMIT_IP_BURST` | `60` | backend | Plain |
| `REVORA_PROXY_SHARED_SECRET` | 64 random hex characters (generated) | web and backend | **Sensitive** |
| `SUPABASE_URL` | Same as `REVORA_SUPABASE_URL` | web | Plain |
| `SUPABASE_PUBLISHABLE_KEY` | Same as `REVORA_SUPABASE_PUBLISHABLE_KEY` | web | Plain |
| `REVORA_SITE_URL` | `https://<site>` (no trailing slash) | web | Plain |

Never set these:
- `REVORA_SNOWFLAKE_PRIVATE_KEY_PATH` or `REVORA_PROPOSALS_PATH`;
- any Supabase secret or service-role key;
- the development identity's key.

## Snowflake deployment identity (one-time, needs your approval)

Script `snowflake/admin/013_revora_api_vercel_service_user.sql` does exactly one thing:
- it creates `REVORA_API_VERCEL_SVC` (`TYPE = SERVICE`, key-pair only, no secondary roles);
- it grants it the **existing** `REVORA_API_READER` role, and nothing else.

It runs as USERADMIN. It creates no role, grant, warehouse or monitor, and it doesn't touch the
disabled `REVORA_API_SVC` or the development `REVORA_API_DEV_SVC`. To stop the deployment's data
access at any time, run `ALTER USER REVORA_API_VERCEL_SVC SET DISABLED = TRUE;`.

```bash
tools/vercel_deploy_setup.sh key
```

That command:
- generates the encrypted key in `~/.revora/keys/`;
- stores the passphrase in the Keychain;
- writes the filled script 013 to `~/.revora/013_revora_api_vercel_svc.sql`;
- copies the script to the clipboard and prints the key fingerprint.

Then paste the script into a new Snowsight worksheet and click **Run All**. `RSA_PUBLIC_KEY_FP`
must equal the printed fingerprint.

## Supabase redirect configuration

In Supabase → Authentication → URL Configuration:
- **Site URL:** `https://<site>`
- **Redirect URLs:** add `https://<site>/auth/callback`. Keep `http://localhost:3000/auth/callback`
  so `make dev` continues to work.

The magic-link redirect is built from `REVORA_SITE_URL` (`web/src/app/auth/signin/route.ts`), so
sign-in returns to the production URL even when it starts on a preview deployment.

## Deployment steps

1. **Merge** this configuration into `main`; the Vercel import reads the root `vercel.json`.
2. **Import:** in the Vercel import screen you already have open (project `revora`, branch `main`,
   Root Directory `./`, preset Services), click **Deploy**.
   - The first deployment builds both services.
   - Until step 5, the backend refuses to start (it fails closed) and the site shows "backend not
     reachable" errors. That is expected.
   - Note the assigned domain. It is `https://revora.vercel.app` if that name is free.
3. **Snowflake identity:** run `tools/vercel_deploy_setup.sh key`, then script 013 in Snowsight.
4. **Link the CLI:** run `npx vercel@69.4.0 login`, then `npx vercel@69.4.0 link` in the
   repository root, and pick the `revora` project. No global install or sudo is needed. CLI 69
   links the Git repository and writes `.vercel/repo.json`, which lists projects by directory;
   older CLIs write `.vercel/project.json`. The tool accepts both. It requires exactly one
   project named `revora` with Root Directory `.`, and passes `--project` and `--scope`
   explicitly on every write. The sign-in token stays in your user config, and `.vercel/` is
   gitignored.
5. **Variables:** run `tools/vercel_deploy_setup.sh env https://<site>`. It sets all 25 variables
   for Production, with values passed on stdin. Nothing is printed or committed.
6. **Supabase:** set the redirect URLs as shown above.
7. **Redeploy:** in Vercel, open Deployments, then ⋯, then Redeploy, for Production.
8. **Verify:**
   - `https://<site>/` shows the Overview with the *Live · Snowflake* chip.
   - `https://<site>/api/revora/health/ready` returns `"data_source":"snowflake"`.
   - Signing in by magic link shows Account with your roles.

Preview deployments get no variables: Production only. A preview's backend therefore refuses to
start, and no preview can reach Snowflake.

## Verified locally (2026-12-16)

Run with Vercel CLI 69.4.0 (`vercel build`), on a scratch copy of the working tree without any
`.env` file:

- **Build:** both services built. Python 3.13 came from `.python-version`, dependencies from
  `uv.lock`, and the bundle step copied 15 files.
- **Routing output:** a single route, `^(?:/(.*))$` → service `web`. The backend received no
  public route.
- **Backend function contents:**
  - `app.py`, `src/`, the 15 bundled artefacts and the vendored dependencies;
  - no `tests/`, no `.env`, no key.
- **Production-mode run of the backend bundle:**
  - set up exactly as the function would be: production settings, the key passed through
    `REVORA_SNOWFLAKE_PRIVATE_KEY` (base64), live Snowflake and Supabase;
  - fronted by the production Next.js build with `REVORA_API_URL` pointing at it, as the binding
    will;
  - 20 of 20 checks passed (table below).
- **Broken key** (wrong passphrase): `/health/ready` returned 503 `DATA_SOURCE_NOT_CONFIGURED`,
  and data endpoints returned 503 with the same code. No fixture data was served.
- **Backend suite:** 810 passed, 11 skipped (opt-in live tests). Ruff and mypy clean; no OpenAPI drift.

| Check | Result |
|---|---|
| Proxy → backend readiness | `data_source: snowflake` |
| Semantic View native metrics | All eight from `REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2` (live values, with query id) |
| Semantic views list, graph from Snowflake | 200 |
| OWL reasoning, SHACL validation (pySHACL), R2RML mapping (Turtle) | 200 |
| Ossie library | git, capture and registry models, with ids unchanged |
| Ossie round-trip evidence | 200, read from `GOVERNANCE.OSSIE_RT_TEST_LOG` |
| Supabase proposals read | 200 (`prop_f1b7b2babb6335fc` listed) |
| Anonymous validate, proposal, preference writes | 403 `FORBIDDEN` |
| Forged bearer token | 401 `UNAUTHENTICATED` |
| `/api/revora/docs` and dot segments | 404 |
| `/docs`, `/openapi.json` on the backend | 404 in production |
| Page security headers | CSP, `X-Frame-Options: DENY`, nosniff, `Referrer-Policy`, `Permissions-Policy`, COOP; no `X-Powered-By` |
| API responses | `Cache-Control: no-store`, `X-Request-ID`, CSP |

**Not verifiable before deployment:**
- the binding's generated URL and internal transport on Vercel itself;
- magic-link sign-in on the production domain (it needs the Supabase redirect configuration);
- an authenticated write from the deployed site;
- cold-start time.

Check these after step 8. Authenticated preference and proposal writes were verified on
2026-12-16 locally, against the same Supabase project and code paths.

## Verified live (2026-12-16)

After the variables were set and Production was redeployed:
- The same 20 checks passed against `https://revora-ivory-seven.vercel.app`:
  - live Snowflake through `REVORA_API_VERCEL_SVC`, with all eight Semantic View metrics;
  - OWL, SHACL, R2RML, the Ossie library and round trip;
  - the Supabase proposals read;
  - 403 for anonymous writes, 401 for a forged token, 404 for `/docs` and dot segments;
  - the security headers.
- The backend is private. `/health`, `/api/v1/*`, `/docs` and `/openapi.json` on the public domain
  return the Next.js 404 page; only `/api/revora/*` reaches FastAPI, through the binding.
- HSTS is set by Vercel (`max-age=63072000; includeSubDomains; preload`).
- Before the variables existed, the backend refused to start and the proxy returned a 500. That is
  the fail-closed behaviour, and it also confirmed the binding was in place.
- Production has 25 variables (3 Sensitive). Preview has none.

## Limitations

- **Services is Beta.** Behaviour may change.
- **Rate limits are per instance**, as explained above.
- **Shared variables.** Environment variables are project-wide, so the web service's runtime
  can also read the Snowflake key variables. They are server-only and never sent to the browser,
  but Vercel doesn't document per-service scoping.
- **No Snowflake network policy.** Vercel Hobby has no static egress addresses. Protection comes
  from key-pair authentication, the read-only role and the resource monitor.
- **Cold starts.** The first request to a cold backend instance loads the ontology and then opens
  a Snowflake connection, which may resume the warehouse.
- **Hobby terms.** Hobby is for non-commercial use, which fits this synthetic demonstration.
