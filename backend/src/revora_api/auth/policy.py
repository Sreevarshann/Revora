from __future__ import annotations

import logging
from collections.abc import Callable

from fastapi import Depends, Request

from ..logging_setup import log
from .authenticators import Authenticator, Forbidden
from .model import Principal, Role

audit = logging.getLogger("revora.audit")


def current_principal(request: Request) -> Principal:
    """Authenticates once per request and caches the principal on request.state."""
    cached: Principal | None = getattr(request.state, "principal", None)
    if cached is not None:
        return cached
    auth: Authenticator = request.app.state.authenticator
    try:
        principal = auth.authenticate(request.headers.get("authorization"))
    except Exception as exc:
        log(
            audit,
            logging.INFO,
            "authentication_failed",
            event="authentication_failed",
            path=request.url.path,
            reason=getattr(exc, "code", type(exc).__name__),
            request_id=getattr(request.state, "request_id", None),
        )
        raise
    request.state.principal = principal
    if principal.method == "oidc":
        # Kept for storage that enforces row-level security with the caller's own token
        # (Supabase). Never logged and never returned.
        request.state.bearer_token = request.headers.get("authorization", "").partition(" ")[2].strip()
    return principal


def bearer_token(request: Request) -> str | None:
    token: str | None = getattr(request.state, "bearer_token", None)
    return token or None


def require(role: Role) -> Callable[..., Principal]:
    def dependency(request: Request, principal: Principal = Depends(current_principal)) -> Principal:
        if not principal.has(role):
            log(
                audit,
                logging.INFO,
                "authorization_denied",
                event="authorization_denied",
                path=request.url.path,
                subject=principal.subject,
                required=role.label,
                held=[r.label for r in sorted(principal.roles)],
                request_id=getattr(request.state, "request_id", None),
            )
            raise Forbidden(
                "Your role does not allow this action.",
                details={"required_role": role.label},
            )
        return principal

    dependency.__name__ = f"require_{role.name.lower()}"
    return dependency
