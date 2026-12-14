# Authentication and authorization (M2)

## What is implemented
- **Principal and roles** (`backend/src/revora_api/auth/model.py`). Revora application roles, which are **not** Snowflake roles, in increasing order:

  | Role | Claim value | Allows |
  |---|---|---|
  | Viewer | `viewer` | Read entities, the graph, models, evidence and system info |
  | Analyst | `analyst` | + validate and compare submitted Ossie documents (`POST /semantic/validate`, `/compare`) |
  | Semantic model editor | `semantic_model_editor` | + propose model versions (no routes yet; M6) |
  | Administrator | `administrator` | + administrative operations (none yet) |

  Higher roles include lower ones. Unknown role names are ignored and reported, never mapped. Only the configured roles claim (`REVORA_OIDC_ROLES_CLAIM`, default `revora_roles`) is read. `role`, `roles`, `groups` and `scope` claims are ignored (tested).
- **OIDC bearer verification** (`OidcAuthenticator`), using PyJWT 2.15.
  - The signature is verified against the configured issuer's JWKS. The JWKS URL comes from settings, never from the token.
  - Algorithm allow-list of RS/PS/ES only; `none` and HMAC are refused, both at configuration time and per token.
  - Required claims: `iss`, `aud`, `exp`, `iat` and `sub`. `nbf` is honoured, with 30 s clock leeway.
  - Rejections return `401 UNAUTHENTICATED` with `WWW-Authenticate: Bearer`. The reason is logged by exception class only; token contents never are.
  - `sub` must be a non-blank string of at most 255 characters (OpenID Connect Core 1.0 §2). `aud` may be a list; it must contain the configured audience.
  - The roles claim (`REVORA_OIDC_ROLES_CLAIM`) is the only source of roles. Unknown names, objects, numbers and empty values grant nothing; there is no default role.
  - If the issuer's JWKS cannot be fetched, the request is refused with `503 IDENTITY_PROVIDER_UNAVAILABLE` (fail closed, but not reported as a bad token). Unknown `kid` values refetch the key set at most once per PyJWT's refresh cooldown, so random key ids can't turn requests into outbound fetches.
  - Contract tests: `backend/tests/test_auth_contracts.py`. They fix what any issuer must send; no identity provider has been chosen or tested.
- **Server-side enforcement** (`auth/policy.py`):
  - Every `/api/v1/*` router depends on `require(Role.VIEWER)`, and compute endpoints on `require(Role.ANALYST)`.
  - `/health` and `/health/ready` are public. Readiness hides Snowflake role and warehouse details in production.
  - `GET /api/v1/system/whoami` needs authentication but no role, so the UI can explain "signed in, no access".
- **Audit events:** `authentication_failed` and `authorization_denied` go to the `revora.audit` logger with path, subject, required and held role, and request id. They contain no tokens.
- **Development mode:** `REVORA_AUTH_MODE=disabled` (the default outside production). Every request acts as `local-developer` with `REVORA_DEV_ROLE`, and the principal is labelled `development` in `/whoami`.
- **Production guards:**
  - Settings refuse `auth_mode=disabled` in production.
  - Production requires https issuer and JWKS URLs, an audience, and https CORS origins.
  - `create_app` refuses any injected authenticator other than `OidcAuthenticator` in production.
  - `DevAuthenticator` refuses to construct for production.
- **Test identities** exist only in `backend/tests/test_auth.py`. There, tokens are really RSA-signed, and only the JWKS download is replaced (constructor injection).
- **The proxy** (`web/src/app/api/revora/[...path]/route.ts`) forwards a well-formed `Authorization: Bearer …` header and the backend's `WWW-Authenticate` challenge. The UI explains 401 and 403 errors, including the required role.

## Tests (`backend/tests/test_auth.py`, 41 tests)
- **Missing or malformed credentials:** a missing header, the wrong scheme, an empty or oversized token, garbage.
- **Invalid tokens:** expired, not yet valid, wrong audience, wrong issuer, no subject, no expiry, the wrong signing key, an unknown key id, `alg=none`, and HS256 signed with the RSA public key (algorithm confusion).
- **Role matrix:** none, unknown, viewer, analyst, editor, administrator, and multiple roles in a space-separated string.
- **Coverage:** every OpenAPI operation except health returns 401 without a token. Privilege-looking claims outside the roles claim are ignored.
- **Production configuration refusals:** six cases.
- **Development principal:** labelling and the `dev_role` restrictions.
- **Audit events:** emitted, and they contain no token.

## Not implemented yet (do not assume)
- **Browser sign-in flow.** There is no login page or session yet. Production needs a backend-for-frontend flow: Authorization Code + PKCE at the Next.js server, a session in an `HttpOnly; Secure; SameSite=Lax` cookie, and the access token attached server-side by the proxy. That requires choosing an identity provider, which is a deployment decision (M15). Until then a deployed UI could only reach a backend in `disabled` mode, and production refuses that.
- **Logout and revocation:** the contract is RP-initiated logout at the identity provider, plus short-lived access tokens (`exp`). Revocation lists are not checked.
- **Object-level authorization:** there are no per-object ownership rules yet, because all current objects are shared read-only. Model versions (M6) will carry an author, and edit and revert will check it.
- **Multi-tenancy:** single tenant. No tenant isolation is claimed.
- **Rate limiting:** M11.
