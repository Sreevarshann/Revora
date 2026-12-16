# Supabase authentication and persistence

Status: **implemented and tested locally against test doubles only.** No Supabase project is
connected yet, and no Revora table exists in Supabase. The steps to connect one are in
`docs/USER_ACTIONS.md`.

## Design

| Concern | How Revora handles it |
|---|---|
| Sign-in | Email one-time link (magic link, PKCE). The form posts to `/auth/signin` on the Next.js server; the browser never calls Supabase. CSP stays `connect-src 'self'` |
| Session | httpOnly cookies set by `@supabase/ssr` on the server. `src/proxy.ts` refreshes them on navigation; the API proxy refreshes them before forwarding |
| Sign-out | `POST /auth/signout` (origin-checked), local scope |
| Protected routes | `/account` redirects signed-out visitors to `/signin?next=/account`. `next` accepts same-site relative paths only |
| Backend verification | `OidcAuthenticator`: signature against the project JWKS, algorithm allow-list (ES256 / RS256, never HMAC or `none`), `iss`, `aud=authenticated`, `exp`, `iat`, `sub` |
| JWKS caching | The JWK set is cached for `REVORA_OIDC_JWKS_CACHE_SECONDS` (default 300, maximum 600). Individual keys are **not** memoised: PyJWT's `cache_keys=True` keeps keys by `kid` with no expiry, so a revoked key would be trusted until restart |
| Roles | `revora_roles`, a top-level claim added by the Custom Access Token Hook from `public.user_roles`. No client role can read or write that table. `user_metadata` is never a role source: the setting refuses such a claim path |
| No role row | The hook issues `["viewer"]` |
| Public demo | `REVORA_ANONYMOUS_ACCESS=viewer`: a request **without** a token is an anonymous viewer. A request with an invalid token is still refused (401), never downgraded to anonymous. Anonymous visitors cannot validate, compare, propose, review, dry-run, read metrics or store preferences |
| Persistence | `public.proposals` (immutable), `public.proposal_reviews` (append-only), `public.user_preferences` (own row only). Row-level security on every table; no UPDATE/DELETE policies on proposals or reviews |
| Writes | The backend forwards the caller's own access token to PostgREST, so RLS sees the real user. `author_id` / `reviewer_id` must equal `auth.uid()`; an administrator cannot review their own proposal |
| Keys | Only the publishable key is used, by the backend and the web server. **No secret or service-role key exists in Revora.** The web server refuses a key that starts with `sb_secret_` |

## Workflow: Draft → Validate → Compare → Propose → Review

1. **Draft** in Ossie Studio (any visitor; nothing is stored).
2. **Validate** and **Compare** (analyst and above): `POST /api/v1/semantic/validate`, `/compare`.
3. **Propose** (semantic_model_editor and above): `POST /api/v1/semantic/proposals` stores an
   immutable version with its parent, hashes and validation report.
4. **Review** (administrator, not the author): `POST /api/v1/semantic/proposals/{id}/reviews`
   with `approved`, `changes_requested` or `rejected`. The latest review is the state.
   `GET …/reviews` returns the history.

Nothing in this workflow changes Snowflake. Promotion into Snowflake stays a separate, reviewed
worksheet run by a human (as Mission 9 was).

## Files

- `supabase/migrations/0001_revora_core.sql`: tables, RLS policies, the access-token hook.
  Static checks: `backend/tests/test_supabase_migration.py`.
- `backend/src/revora_api/ossie/proposals_supabase.py`: PostgREST client. It passes the same
  repository contract as the memory and local-log stores
  (`backend/tests/test_proposal_repository_contract.py`, with `backend/tests/fake_postgrest.py`).
- `backend/src/revora_api/services/preferences.py`, `api/me.py`: preferences.
- `web/src/lib/auth/*`, `web/src/app/auth/*`, `web/src/app/signin`, `web/src/app/account`,
  `web/src/proxy.ts`: sign-in flow.

## Environment

Backend (Render): `REVORA_AUTH_MODE=oidc`, `REVORA_OIDC_ISSUER=https://<ref>.supabase.co/auth/v1`,
`REVORA_OIDC_AUDIENCE=authenticated`, `REVORA_OIDC_JWKS_URL=https://<ref>.supabase.co/auth/v1/.well-known/jwks.json`,
`REVORA_OIDC_ALGORITHMS=["ES256","RS256"]`, `REVORA_ANONYMOUS_ACCESS=viewer`,
`REVORA_SUPABASE_URL`, `REVORA_SUPABASE_PUBLISHABLE_KEY`.

Web (Vercel, server-only, no `NEXT_PUBLIC_` prefix): `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`,
`REVORA_SITE_URL`, `REVORA_API_URL`.

## Live project status (2026-12-15)

You created the project (free plan) and ran the migration, then enabled the access-token hook,
set an ES256 signing key, and configured the Site URL and redirect URL. Checks Claude made:

| Check | Result |
|---|---|
| JWKS (`/auth/v1/.well-known/jwks.json`) | One key: ES256, EC P-256 |
| Anonymous key, `GET /rest/v1/proposals` | 200 (public read, as designed) |
| Anonymous key, `GET /rest/v1/user_roles` | 42501 permission denied (as designed) |
| Local backend, no token | Anonymous viewer (`method: anonymous`) |
| Local backend, forged token | 401 |
| Local backend, anonymous POST to proposals or preferences | 403 |
| Local backend, proposal storage label | "Supabase Postgres (durable …)" |
| Web `/account` without a session | Redirects to `/signin?next=/account` |

Local configuration lives only in gitignored files: `backend/.env` (`REVORA_AUTH_MODE=oidc`,
issuer, JWKS, audience, `REVORA_SUPABASE_*`) and `web/.env.local` (`SUPABASE_URL`,
`SUPABASE_PUBLISHABLE_KEY`, `REVORA_SITE_URL`).

## Sign-in form and the Referrer-Policy (fixed 2026-12-16)

`/auth/signin` and `/auth/signout` accept a form POST only when its `Origin` header equals
`REVORA_SITE_URL` (a CSRF check on top of SameSite=Lax cookies). The web app used to send
`Referrer-Policy: no-referrer`. Under that policy browsers send `Origin: null` even on this
site's own form POSTs, so every genuine sign-in was refused with `?error=origin`. This was
reproduced in Chromium and confirmed with a header probe. The web app now sends
`Referrer-Policy: same-origin`: other sites still receive no referrer, and same-site POSTs carry
their real origin. The check itself is unchanged and still refuses foreign and `null` origins.
Regression tests: `web/e2e/signin.spec.ts`, which submits the real form in a browser and fails
with `Origin: "null"` under the old header, plus the `sameOrigin` unit test.

Sign-out (2026-12-16) uses the same check. A refused sign-out used to redirect home silently,
which looked like success while the session stayed. It now returns to
`/account?error=signout_origin`, where the page says so. An accepted sign-out uses
`scope: "local"`: `@supabase/auth-js` removes the session cookies before asking Supabase to
revoke the refresh token, so it never depends on the network. `web/e2e/signin.spec.ts` covers the
lifecycle against a local stand-in for Supabase Auth (`web/e2e/fake-gotrue.mjs`):

- signed in, then sign out with the real button;
- the cookies are cleared;
- the revocation request is sent;
- `/account` is protected again.

Open the site at exactly the `REVORA_SITE_URL` origin. Locally that is `http://localhost:3000`,
not `127.0.0.1:3000`; the email link and the session cookies are also bound to that origin.

## What is not verified

- **A real signed-in session.** It needs your inbox: request the link and open it in the same
  browser, because the sign-in uses PKCE. Still unverified until then:
  - the hook's `revora_roles` claim in a real token;
  - the role-gated writes;
  - the `author_id = auth.uid()` RLS check on insert;
  - preference persistence.
- Supabase's built-in email sender has low hourly limits; it is suitable for a demo only.
