from __future__ import annotations

import logging
from typing import Any, Literal, Protocol

import jwt

from ..errors import ApiError
from ..logging_setup import log
from ..settings import Settings
from .model import Principal, Role, claim_at, roles_from_claim

logger = logging.getLogger("revora.auth")


class Unauthenticated(ApiError):
    status_code = 401
    code = "UNAUTHENTICATED"


class Forbidden(ApiError):
    status_code = 403
    code = "FORBIDDEN"


class IdentityProviderUnavailable(ApiError):
    """The issuer's signing keys could not be fetched. Access is still refused (fail closed),
    but the client is told it is an outage, not that its token is bad."""

    status_code = 503
    code = "IDENTITY_PROVIDER_UNAVAILABLE"


# OpenID Connect Core 1.0 section 2: `sub` "MUST NOT exceed 255 ASCII characters in length".
MAX_SUBJECT_LENGTH = 255


class Authenticator(Protocol):
    method: Literal["oidc", "development", "anonymous"]

    def authenticate(self, authorization: str | None) -> Principal: ...


def _bearer(authorization: str | None) -> str:
    if not authorization:
        raise Unauthenticated("Sign in to use Revora.")
    scheme, _, token = authorization.partition(" ")
    token = token.strip()
    if scheme.lower() != "bearer" or not token or len(token) > 8192:
        raise Unauthenticated("Expected a bearer token.")
    return token


class _JwksSource(Protocol):
    def get_signing_key_from_jwt(self, token: str) -> Any: ...


class OidcAuthenticator:
    """Verifies RS/ES/PS-signed JWT access tokens from one configured issuer.

    Checks: signature against the issuer's JWKS, algorithm allow-list (never 'none' or HMAC,
    which would let a public key be used as a shared secret), `iss`, `aud`, `exp`, `nbf`, `iat`,
    and a non-empty `sub`. The JWKS URL comes from settings only, never from the token."""

    method: Literal["oidc", "development", "anonymous"] = "oidc"
    ALLOWED_ALGORITHMS = frozenset({"RS256", "RS384", "RS512", "PS256", "PS384", "PS512", "ES256", "ES384"})

    def __init__(self, settings: Settings, jwks: _JwksSource | None = None) -> None:
        if not (settings.oidc_issuer and settings.oidc_audience and settings.oidc_jwks_url):
            raise ValueError("OIDC auth needs REVORA_OIDC_ISSUER, REVORA_OIDC_AUDIENCE and REVORA_OIDC_JWKS_URL")
        algs = set(settings.oidc_algorithms)
        if not algs or not algs <= self.ALLOWED_ALGORITHMS:
            raise ValueError(f"REVORA_OIDC_ALGORITHMS must be a subset of {sorted(self.ALLOWED_ALGORITHMS)}")
        self.issuer = settings.oidc_issuer
        self.audience = settings.oidc_audience
        self.algorithms = sorted(algs)
        self.roles_claim = settings.oidc_roles_claim
        self.leeway = settings.oidc_leeway_seconds
        self.anonymous = settings.anonymous_access == "viewer"
        # Only the JWK *set* is cached, and it expires after `lifespan`. `cache_keys` stays off:
        # PyJWT memoises keys by kid with no expiry, so a revoked key that keeps its kid would be
        # trusted until the process restarts.
        self.jwks: _JwksSource = jwks or jwt.PyJWKClient(
            settings.oidc_jwks_url,
            cache_jwk_set=True,
            cache_keys=False,
            lifespan=settings.oidc_jwks_cache_seconds,
            timeout=5,
        )

    def authenticate(self, authorization: str | None) -> Principal:
        if not authorization and self.anonymous:
            # The public demo: no token at all means an anonymous viewer. A token that is present
            # but invalid is still refused below; it never falls back to anonymous.
            return ANONYMOUS
        token = _bearer(authorization)
        try:
            header = jwt.get_unverified_header(token)
            if header.get("alg") not in self.algorithms:
                raise Unauthenticated("The token is signed with an algorithm Revora does not accept.")
            key = self.jwks.get_signing_key_from_jwt(token)
            claims = jwt.decode(
                token,
                key=key.key,
                algorithms=self.algorithms,
                audience=self.audience,
                issuer=self.issuer,
                leeway=self.leeway,
                options={"require": ["exp", "iat", "sub", "iss", "aud"]},
            )
        except Unauthenticated:
            raise
        except jwt.ExpiredSignatureError as exc:
            raise Unauthenticated("Your session has expired. Sign in again.") from exc
        except jwt.PyJWKClientConnectionError as exc:
            log(logger, logging.WARNING, "jwks_unavailable", reason=type(exc.__cause__ or exc).__name__)
            raise IdentityProviderUnavailable("Sign-in is temporarily unavailable. Try again shortly.") from exc
        except (jwt.PyJWTError, ValueError, KeyError) as exc:
            # The reason is logged by class name only; token contents never reach logs.
            log(logger, logging.INFO, "token_rejected", reason=type(exc).__name__)
            raise Unauthenticated("The access token is not valid.") from exc
        sub = claims.get("sub")
        if not isinstance(sub, str) or not sub.strip() or len(sub) > MAX_SUBJECT_LENGTH:
            raise Unauthenticated("The access token has no valid subject.")
        roles, unknown = roles_from_claim(claim_at(claims, self.roles_claim))
        name = claims.get("name") if isinstance(claims.get("name"), str) else None
        return Principal(
            subject=sub,
            roles=roles,
            method=self.method,
            issuer=self.issuer,
            expires_at=int(claims["exp"]),
            display_name=name,
            unknown_roles=unknown,
        )


ANONYMOUS = Principal(
    subject="anonymous",
    roles=frozenset({Role.VIEWER}),
    method="anonymous",
    display_name="Public demo visitor",
)


class DevAuthenticator:
    """REVORA_AUTH_MODE=disabled, development and test only. Every request acts as one local
    principal with REVORA_DEV_ROLE. It is labelled 'development' wherever the principal is shown."""

    method: Literal["oidc", "development", "anonymous"] = "development"

    def __init__(self, settings: Settings) -> None:
        if settings.env.value == "production":
            raise ValueError("authentication cannot be disabled in production")
        self.principal = Principal(
            subject="local-developer",
            roles=frozenset({settings.dev_role}),
            method=self.method,
            display_name="Local developer (auth disabled)",
        )

    def authenticate(self, authorization: str | None) -> Principal:
        return self.principal


def build_authenticator(settings: Settings) -> Authenticator:
    if settings.auth_mode == "oidc":
        return OidcAuthenticator(settings)
    return DevAuthenticator(settings)


__all__ = [
    "Authenticator",
    "DevAuthenticator",
    "Forbidden",
    "IdentityProviderUnavailable",
    "OidcAuthenticator",
    "Role",
    "Unauthenticated",
]
