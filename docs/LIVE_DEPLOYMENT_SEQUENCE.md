# Revora: remaining integration and deployment sequence

**Prepared 2026-12-14, after the Mission 8 rehearsal was verified in Snowflake.** This is the
ordered plan from the current state to a verified production deployment. Each stage lists:

- what you do by hand (kept to a minimum);
- what Claude prepares and verifies;
- the approval the stage needs.

Nothing in it has been executed. Platform facts are cited from official documentation (links
inline); anything the docs do not state is marked as unverified.

## Where things stand

| Item | Status |
|---|---|
| Batch 002 round trip | Verified in Snowflake (11/11) |
| Batch 003 rehearsal (`QUALITY.OSSIE_RT_SERVICE_HEALTH_V2`) | **Verified in Snowflake**, 9/9, 2026-12-14 (`docs/SNOWFLAKE_RECONCILIATION.md` §6) |
| Section D promotion worksheet (m9-r1) | Locally tested; awaiting approval (`docs/SECTION_D_PROMOTION_AUDIT.md`) |
| Backend read-only role and service user (script 010) | Locally tested; awaiting approval |
| FastAPI on live data | Never run |
| Supabase, Render, Vercel | Nothing exists. No code for browser sign-in yet |

## Order and dependencies

```
1 Section D promotion ──┐
                        ├──> 3 Live FastAPI (local) ──┐
2 Service user + key ───┘                             ├──> 5 Render API ──> 6 Vercel web ──> 7 Production E2E
4 Supabase auth (code + project) ─────────────────────┘
```

Stages 1, 2 and 4 are independent and can proceed in parallel.

| # | Stage | Your approval | Your manual operations | Claude |
|---|---|---|---|---|
| 1 | `SERVICE_HEALTH_V2` promotion | Section D | 1: Run All in Snowsight, paste the report | Verify read-only, record query IDs |
| 2 | Snowflake service authentication | Creating the service credential | 2: one terminal command, then one Run All | Run the live harness; prepare the cleanup of the temporary inspection access |
| 3 | Live FastAPI integration (local) | None | 0 | Run the backend on Snowflake, smoke-test every endpoint, record evidence |
| 4 | Supabase auth | Creating the Supabase project; the code changes go through PRs | 3: create the project, choose asymmetric signing keys, enable the access-token hook | Build sign-in, JWKS and claim changes with tests |
| 5 | Render backend | Creating the Render service (billable plan choice is yours) | 2: connect the repo, enter secrets | Prepare the configuration; verify `/health` and live reads |
| 6 | Vercel frontend | Creating the Vercel project | 2: import the repo, enter env vars | Prepare the configuration; verify headers and the proxy |
| 7 | Production end-to-end | None | 1: sign in once in a browser | Run the production smoke suite; update `PROJECT_STATE.md` |

## Stage 1: promote SERVICE_HEALTH_V2

See `docs/SECTION_D_PROMOTION_AUDIT.md`.

```bash
pbcopy < ~/Revora/snowflake/worksheets/mission9_service_health_v2_promotion.sql
```

Paste it into Snowsight, click **Run All**, and paste back the last grid. The expected verdict is
`PROMOTED`, 13/13.

**Read-only verification:** the temporary inspection key expires on **2026-12-21**. Its
`REFERENCES` grant predates both the rehearsal view and `SERVICE_HEALTH_V2`. So it can read
the log rows and the `ACCOUNT_USAGE` metadata (up to 2 h behind), but it cannot describe either
view. After stage 2, the backend role can describe every existing Revora semantic view and query
`SERVICE_HEALTH_V2` through script 010's explicit per-view grants (no ALL or FUTURE grants).

## Stage 2: Snowflake service authentication

1. In your terminal, with your account identifier (`orgname-accountname`):

   ```bash
   ~/Revora/tools/snowflake_service_user_setup.sh ORGNAME-ACCOUNTNAME
   ```

   The script:
   - generates two encrypted key pairs in `~/.revora/keys`, one for production
     (`REVORA_API_SVC`, uploaded only to Render) and one for local development
     (`REVORA_API_DEV_SVC`), and refuses to overwrite an existing key;
   - stores the production passphrase in the macOS Keychain (service `revora-snowflake-key`,
     account `revora-api-svc`), passed on stdin, never on a command line;
   - writes a filled copy of script 010, containing only the two public keys, outside the
     repository and copies it to your clipboard;
   - writes `backend/.env` (mode 600, gitignored) for the development identity if it does not exist;
   - prints both key fingerprints.

   **Done on 2026-12-15** (authorised in the final execution prompt): both keys exist, encrypted,
   mode 600; the Keychain passphrase was checked to open the production key; `backend/.env`
   was written; the filled worksheet `~/.revora/010_revora_api_svc.sql` has no placeholders.

   Tests: `backend/tests/test_service_user_setup_script.py`.
2. Paste the clipboard into a new Snowsight worksheet and click **Run All**. `RSA_PUBLIC_KEY_FP`
   of each user must equal its printed fingerprint.

The role gets only USAGE, SELECT on the 7 contract objects, SELECT on the one semantic view
`SEMANTICS.SERVICE_HEALTH_V2` (the native metric path), and REFERENCES on each of the six
existing semantic views, named one by one.
It gets no ACCOUNTADMIN or other admin role, no writes and no secondary roles (`docs/SNOWFLAKE_LIVE_INTEGRATION.md`
step 3). Claude then runs:

```bash
cd backend && REVORA_SNOWFLAKE_IT=1 uv run pytest -m snowflake tests/test_snowflake_live.py -v
```

**Then remove the temporary inspection access.** This is prepared, needs your approval, and is
run in Snowsight. It removes only the restricted key named `REVORA_RECON_KEY` and its role:

```sql
USE ROLE ACCOUNTADMIN;
EXECUTE IMMEDIATE $$
DECLARE stmt VARCHAR;
BEGIN
  stmt := 'ALTER USER "' || REPLACE(CURRENT_USER(), '"', '""') || '" REMOVE KEY PAIR REVORA_RECON_KEY';
  EXECUTE IMMEDIATE :stmt;
  RETURN 'removed REVORA_RECON_KEY';
END;
$$;
DROP ROLE IF EXISTS REVORA_RECON_RO;
```

Claude then deletes the local inspection key files and their Keychain entry.

## Stage 3: live FastAPI integration (local)

No approval needed beyond stage 2. Claude will:

- start the backend on `backend/.env` (`REVORA_DATA_SOURCE=snowflake`);
- exercise every read endpoint: health, entities, relationships, incidents, summary, columns,
  registry, round-trip log, semantic views;
- check the incident summary against the verified vector 5/4/1/2/1/1/1/2;
- record the evidence in `PROJECT_STATE.md`.

The promotion was verified on 2026-12-14 and the "view not yet promoted" text in
`backend/src/revora_api/services/intelligence.py` was updated in the Mission 9 closeout PR.

## Stage 4: Supabase authentication

The backend already verifies OIDC bearer tokens from one issuer, with JWKS, RS256 or ES256, and
`iss`, `aud` and a roles claim. Production refuses to start without OIDC.

**Supabase facts** (official docs):

| Item | Value | Source |
|---|---|---|
| Algorithms | ES256 (recommended) or RS256 through asymmetric JWT signing keys. HS256 is "not recommended for production", and the backend refuses it | [signing keys](https://supabase.com/docs/guides/auth/signing-keys) |
| Issuer | `https://<project-ref>.supabase.co/auth/v1` | [JWT fields](https://supabase.com/docs/guides/auth/jwt-fields) |
| JWKS | `https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json`. Empty unless asymmetric keys are used | [JWTs](https://supabase.com/docs/guides/auth/jwts) |
| Audience | `authenticated` for signed-in users | [JWT fields](https://supabase.com/docs/guides/auth/jwt-fields) |
| Roles claim | Custom Access Token Hook (Free and Pro plans). The required claims must stay | [hook](https://supabase.com/docs/guides/auth/auth-hooks/custom-access-token-hook) |
| JWKS caching | Supabase caches 10 min, and clients may cache another 10. Do not cache longer, or revocation becomes difficult | [signing keys](https://supabase.com/docs/guides/auth/signing-keys) |
| Next.js | `@supabase/ssr` with `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. The publishable key is safe in the browser; the secret and service-role keys never are | [Next.js SSR](https://supabase.com/docs/guides/auth/server-side/nextjs), [API keys](https://supabase.com/docs/guides/api/api-keys) |

The docs contradict each other on whether new projects default to asymmetric keys. Check the
project's signing-key page and make ES256 the current key.

**Your manual steps:**
1. Create the project (choose the region and plan).
2. Set ES256 as the current signing key.
3. Enable the access-token hook that Claude prepares.

**Code changes: all four are done** (PR #28, merged 2026-12-15; `docs/SUPABASE_AUTH.md`). The JWKS cache is configurable up to 600 s (default 300) and no longer memoises keys. The roles claim accepts a dotted path and refuses user metadata. Sign-in is server-side with `@supabase/ssr`; the browser never contacts Supabase, so the CSP needs no change. The hook is in `supabase/migrations/0001_revora_core.sql`. The original list follows:

1. **JWKS cache:** `auth/authenticators.py` caches the JWKS for 3600 s. Lower it to 600 s or
   less, per Supabase's revocation guidance.
2. **Roles claim location:** the backend reads a top-level `revora_roles` claim. The docs'
   example places custom data under `app_metadata` and does not say whether new top-level claims
   are allowed. Verify on the real project. If they are not allowed, support a dotted claim path
   such as `app_metadata.revora_roles`.
3. **Browser sign-in:** this is the missing piece from `docs/DEPLOYMENT.md` item 1. It means
   Supabase sign-in with `@supabase/ssr`, a server-side session, and the access token attached
   as `Authorization: Bearer` by the existing Next.js proxy, which already forwards bearer
   tokens. The CSP `connect-src` must also allow the Supabase URL.
4. **Access-token hook:** a SQL function that maps a user to Revora roles (`viewer`, `analyst`,
   `editor`, `admin`), deny by default.

Backend environment: `REVORA_AUTH_MODE=oidc`,
`REVORA_OIDC_ISSUER=https://<ref>.supabase.co/auth/v1`, `REVORA_OIDC_AUDIENCE=authenticated`,
`REVORA_OIDC_JWKS_URL=https://<ref>.supabase.co/auth/v1/.well-known/jwks.json`,
`REVORA_OIDC_ALGORITHMS=["ES256"]`.

## Stage 5: Render backend

| Setting | Value | Source |
|---|---|---|
| Service | Web service, runtime Docker, from the GitHub repo | [Docker](https://render.com/docs/docker) |
| Root directory / Dockerfile / context | repo root / `./backend/Dockerfile` / `.` (the image builds from the repo root) | [monorepo](https://render.com/docs/monorepo-support) |
| Port | The container listens on 8000; Render defaults `PORT` to 10000. **Set `PORT=8000`** | [web services](https://render.com/docs/web-services) |
| Health check | `/health` (2xx within 5 s) | [health checks](https://render.com/docs/health-checks) |
| Private key | Secret File `revora_api_svc.p8`, mounted at `/etc/secrets/revora_api_svc.p8`, so `REVORA_SNOWFLAKE_PRIVATE_KEY_PATH=/etc/secrets/revora_api_svc.p8`. Render also copies secret files into the Docker build context; `.dockerignore` already excludes `**/*.p8`, so the key never enters the image | [secret files](https://render.com/docs/configure-environment-variables), [Docker secrets](https://render.com/docs/docker-secrets) |
| Secrets | `REVORA_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE` and the OIDC values as environment variables | [env vars](https://render.com/docs/environment-variables) |
| Region | Oregon (the default, and the same AWS region as the Snowflake account, `us-west-2`). It cannot be changed later | [blueprint spec](https://render.com/docs/blueprint-spec) |
| Free plan | Spins down after 15 min idle; the cold start takes about a minute | [free](https://render.com/docs/free) |

**Recommended:** a **separate key pair** for Render in `RSA_PUBLIC_KEY_2`, so the laptop key and
the production key can be revoked independently.

**Done (2026-12-15):** client addresses now come from a trusted proxy (`docs/DEPLOYMENT.md`, *Client addresses*), and the Blueprint is `render.yaml`. Original note: the image trusts `X-Forwarded-*` only from 127.0.0.1. Behind
Render's proxy, per-client rate limits would then key on the proxy address. Make the trusted
proxy list configurable (`docs/DEPLOYMENT.md` item 3). Render's proxy addresses are not stated in
its docs.

**Optional:** a network policy for `REVORA_API_SVC`. Render publishes shared outbound IP ranges
per region; static exclusive IPs are a paid add-on
([docs](https://render.com/docs/outbound-ip-addresses)).

**Cost note:** backend queries run on `REVORA_DEV_WH`. That warehouse is covered by
`REVORA_DEV_MONITOR` (5 credits monthly, SUSPEND_IMMEDIATE at 100 %), so production traffic
counts against the same quota.

## Stage 6: Vercel frontend

| Setting | Value | Source |
|---|---|---|
| Root directory | `web` | [monorepos](https://vercel.com/docs/monorepos) |
| `REVORA_API_URL` | The Render service URL. Server-only: it has no `NEXT_PUBLIC_` prefix, so it is not inlined into the browser bundle | [env vars](https://vercel.com/docs/environment-variables) |
| Supabase | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `REVORA_SITE_URL`, `REVORA_PROXY_SHARED_SECRET`. All server-only: sign-in runs on the server (`docs/DEPLOYMENT.md`) | as above |
| Scope | Production first. Preview deployments get no backend until decided | [env vars](https://vercel.com/docs/environment-variables) |

Backend: `REVORA_CORS_ORIGINS=["https://<vercel-domain>"]`. Production refuses wildcard and
non-https origins.

## Stage 7: production end-to-end verification

Claude runs a production smoke suite against the deployed URLs. It checks:

- `/health`;
- 401 without a token, 403 for an insufficient role, 200 for an analyst;
- live incident summary 5/4/1/2/1/1/1/2;
- the semantic-view listing includes `SERVICE_HEALTH_V2`;
- security headers (CSP, `X-Frame-Options`, no `X-Powered-By`);
- the proxy's path allow-list;
- cold-start behaviour.

The evidence goes into `PROJECT_STATE.md` with each status label. Signing in once in a browser
is your step.

## Constraints kept throughout

- The backend never gets ACCOUNTADMIN or any admin role; the settings validator refuses them.
- No credential, key, passphrase or account identifier is committed. Keys live outside the
  repository; platforms get them through their secret stores.
- Every change lands through a PR with the four required checks.
- Every billable resource (Render, Vercel or Supabase plan, Snowflake usage) is created by you or
  with your explicit approval.
