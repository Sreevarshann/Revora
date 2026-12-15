"""Which address a request is rate-limited by.

Revora's browser traffic reaches the backend through the Next.js proxy (Vercel), so the TCP peer
is a Vercel server, not the visitor. Two configurable sources of truth, in order:

1. A trusted proxy: when REVORA_PROXY_SHARED_SECRET is set and the request carries the same value
   in X-Revora-Proxy-Auth (compared in constant time), X-Revora-Client-IP names the visitor. The
   header is ignored without the secret, so a direct caller cannot choose its own address.
2. Hosting load balancers: REVORA_TRUSTED_PROXY_HOPS = n takes the n-th address from the right of
   X-Forwarded-For (each trusted hop appends the address it saw). 0 uses the TCP peer.

Anything unparsable falls back to the TCP peer."""

from __future__ import annotations

import hmac
import ipaddress

from starlette.requests import Request

from .settings import Settings


def _ip(value: str | None) -> str | None:
    if not value:
        return None
    try:
        return str(ipaddress.ip_address(value.strip()))
    except ValueError:
        return None


def client_ip(request: Request, settings: Settings) -> str:
    peer = request.client.host if request.client else "unknown"
    secret = settings.proxy_shared_secret
    if secret is not None:
        presented = request.headers.get("x-revora-proxy-auth", "")
        if presented and hmac.compare_digest(presented.encode(), secret.get_secret_value().encode()):
            forwarded = _ip(request.headers.get("x-revora-client-ip"))
            if forwarded:
                return forwarded
    hops = settings.trusted_proxy_hops
    if hops > 0:
        chain = [p for p in request.headers.get("x-forwarded-for", "").split(",") if p.strip()]
        if len(chain) >= hops:
            candidate = _ip(chain[-hops])
            if candidate:
                return candidate
    return peer
