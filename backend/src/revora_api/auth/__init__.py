"""Authentication (who is calling) and authorization (what they may do).

Authentication is pluggable behind `Authenticator`:
- `OidcAuthenticator` verifies bearer JWTs issued by a configured OpenID Connect provider.
- `DevAuthenticator` is used only when REVORA_AUTH_MODE=disabled. Settings refuse that mode
  in production, and `create_app` refuses any non-OIDC authenticator in production.

Authorization is role-based and enforced server-side by `require(...)` dependencies on every
router. Hiding a button in the UI is never the control.

This package __init__ imports nothing, so `settings` can import `auth.model` without a cycle."""
