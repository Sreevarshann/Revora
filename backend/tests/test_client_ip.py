"""Client address resolution for rate limiting (clientip.py)."""

from __future__ import annotations

from typing import Any

import pytest
from starlette.requests import Request

from revora_api.clientip import client_ip
from revora_api.settings import Settings

SECRET = "s" * 40


def req(headers: dict[str, str], peer: str = "10.0.0.9") -> Request:
    scope: dict[str, Any] = {
        "type": "http",
        "headers": [(k.lower().encode(), v.encode()) for k, v in headers.items()],
        "client": (peer, 1234),
    }
    return Request(scope)


def s(**kw: Any) -> Settings:
    return Settings(_env_file=None, env="test", **kw)  # type: ignore[call-arg]


def test_default_is_the_tcp_peer_and_forwarded_headers_are_ignored() -> None:
    r = req({"x-forwarded-for": "1.2.3.4", "x-revora-client-ip": "5.6.7.8"})
    assert client_ip(r, s()) == "10.0.0.9"


def test_the_trusted_proxy_names_the_client_only_with_the_secret() -> None:
    cfg = s(proxy_shared_secret=SECRET)
    good = req({"x-revora-proxy-auth": SECRET, "x-revora-client-ip": "203.0.113.7"})
    assert client_ip(good, cfg) == "203.0.113.7"
    for bad in (
        {"x-revora-client-ip": "203.0.113.7"},
        {"x-revora-proxy-auth": "wrong", "x-revora-client-ip": "203.0.113.7"},
    ):
        assert client_ip(req(bad), cfg) == "10.0.0.9"


def test_an_unparsable_forwarded_address_falls_back() -> None:
    cfg = s(proxy_shared_secret=SECRET)
    assert client_ip(req({"x-revora-proxy-auth": SECRET, "x-revora-client-ip": "evil, 1.1.1.1"}), cfg) == "10.0.0.9"


@pytest.mark.parametrize(
    ("hops", "xff", "expected"),
    [
        (1, "198.51.100.1, 203.0.113.9", "203.0.113.9"),  # the client cannot pick the rightmost entry
        (2, "spoofed, 198.51.100.1, 203.0.113.9", "198.51.100.1"),
        (2, "203.0.113.9", "10.0.0.9"),  # shorter chain than configured: peer
        (1, "", "10.0.0.9"),
        (1, "not-an-ip", "10.0.0.9"),
    ],
)
def test_hops_take_the_nth_address_from_the_right(hops: int, xff: str, expected: str) -> None:
    assert client_ip(req({"x-forwarded-for": xff}), s(trusted_proxy_hops=hops)) == expected


def test_a_short_secret_is_refused_in_production() -> None:
    from pydantic import ValidationError

    with pytest.raises(ValidationError, match="32 characters"):
        Settings(
            _env_file=None,
            env="production",
            auth_mode="oidc",
            oidc_issuer="https://x/auth/v1",
            oidc_audience="authenticated",
            oidc_jwks_url="https://x/jwks",
            cors_origins=["https://revora.example"],
            proxy_shared_secret="short",
        )  # type: ignore[call-arg]
