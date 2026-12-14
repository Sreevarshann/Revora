"""Provider-neutral token contract. Real RSA-signed tokens; only the JWKS download is replaced.
These tests fix what Revora accepts from any OIDC issuer. They don't choose an issuer and don't
prove behaviour against a real identity provider."""

from __future__ import annotations

import json
import time
from typing import Any

import jwt
import pytest
from fastapi.testclient import TestClient
from test_auth import AUDIENCE, ISSUER, KEY, FakeJwks, auth, oidc_settings, token

from revora_api.auth.authenticators import OidcAuthenticator
from revora_api.data.fixture import FixtureRepository
from revora_api.main import create_app


def raw_token(**claims: Any) -> str:
    """Like test_auth.token, but every claim value is passed through unchanged (None drops it)."""
    now = int(time.time())
    body = {"iss": ISSUER, "aud": AUDIENCE, "sub": "user-1", "iat": now, "exp": now + 300} | claims
    return jwt.encode({k: v for k, v in body.items() if v is not None}, KEY, algorithm="RS256", headers={"kid": "k1"})


def client_with(jwks: Any = None, **settings: Any) -> TestClient:
    s = oidc_settings(**settings)
    return TestClient(
        create_app(s, FixtureRepository(), graph_ttl_seconds=0, authenticator=OidcAuthenticator(s, jwks or FakeJwks()))
    )


@pytest.fixture
def client() -> TestClient:
    return client_with()


NOW = int(time.time())


@pytest.mark.parametrize(
    ("label", "claims"),
    [
        ("issued-in-the-future", {"iat": NOW + 3600}),
        ("no-issued-at", {"iat": None}),
        ("no-audience", {"aud": None}),
        ("no-issuer", {"iss": None}),
        ("audience-list-without-revora", {"aud": ["other-api", "another"]}),
        ("empty-subject", {"sub": ""}),
        ("blank-subject", {"sub": "   "}),
        ("numeric-subject", {"sub": 12345}),
        ("oversized-subject", {"sub": "u" * 256}),
        ("expired-beyond-leeway", {"exp": NOW - 120, "iat": NOW - 600}),
    ],
)
def test_tokens_outside_the_contract_are_401(client: TestClient, label: str, claims: dict[str, Any]) -> None:
    r = client.get("/api/v1/graph", headers=auth(token(**claims)))
    assert r.status_code == 401, (label, r.text)
    assert r.json()["error"]["code"] == "UNAUTHENTICATED"


@pytest.mark.parametrize(
    ("label", "claims"),
    [
        ("audience-list-with-revora", {"aud": ["other-api", AUDIENCE]}),
        ("expired-within-leeway", {"exp": NOW - 5, "iat": NOW - 600}),
        ("subject-at-the-limit", {"sub": "u" * 255}),
    ],
)
def test_tokens_inside_the_contract_are_accepted(client: TestClient, label: str, claims: dict[str, Any]) -> None:
    assert client.get("/api/v1/graph", headers=auth(token(**claims))).status_code == 200, label


@pytest.mark.parametrize(
    "roles_claim",
    [{"viewer": True}, 10, None, ["superuser", "root"], "", [None, 3]],
    ids=["object", "number", "absent", "unknown-names", "empty-string", "non-strings"],
)
def test_unusable_role_claims_grant_nothing(client: TestClient, roles_claim: Any) -> None:
    t = raw_token(revora_roles=roles_claim)
    assert client.get("/api/v1/graph", headers=auth(t)).status_code == 403
    me = client.get("/api/v1/system/whoami", headers=auth(t)).json()
    assert me["roles"] == []


def test_role_names_are_case_insensitive_but_exact(client: TestClient) -> None:
    assert client.get("/api/v1/graph", headers=auth(token(revora_roles="Viewer"))).status_code == 200
    # Near-misses are not roles.
    for near in ("viewers", "view", "admin-ish", " administrator_"):
        assert client.get("/api/v1/graph", headers=auth(token(revora_roles=[near]))).status_code == 403, near


def test_a_configured_roles_claim_ignores_the_default_claim_name() -> None:
    c = client_with(oidc_roles_claim="groups")
    assert c.get("/api/v1/graph", headers=auth(token(revora_roles=["administrator"]))).status_code == 403
    assert c.get("/api/v1/graph", headers=auth(raw_token(groups=["viewer"]))).status_code == 200


class DownJwks:
    def get_signing_key_from_jwt(self, token: str) -> Any:
        raise jwt.PyJWKClientConnectionError("Fail to fetch data from the url")


def test_identity_provider_outage_is_503_not_an_invalid_token() -> None:
    r = client_with(DownJwks()).get("/api/v1/graph", headers=auth(token()))
    assert r.status_code == 503
    body = r.json()["error"]
    assert body["code"] == "IDENTITY_PROVIDER_UNAVAILABLE" and "url" not in body["message"].lower()
    assert "www-authenticate" not in r.headers  # the token was not judged


def test_unknown_kid_does_not_refetch_the_key_set_during_the_cooldown(monkeypatch: pytest.MonkeyPatch) -> None:
    # Random `kid` values must not turn every request into an outbound JWKS fetch (PyJWT >= 2.11
    # refresh cooldown, relied on by OidcAuthenticator's default PyJWKClient).
    jwk = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(KEY.public_key())) | {"kid": "k1", "use": "sig"}
    fetches: list[int] = []

    def fake_fetch(self: jwt.PyJWKClient) -> Any:
        fetches.append(1)
        data = {"keys": [jwk]}
        if self.jwk_set_cache is not None:
            self.jwk_set_cache.put(data)
        self._last_successful_fetch = time.monotonic()
        return data

    monkeypatch.setattr(jwt.PyJWKClient, "fetch_data", fake_fetch)
    s = oidc_settings()
    authn = OidcAuthenticator(s)
    c = TestClient(create_app(s, FixtureRepository(), graph_ttl_seconds=0, authenticator=authn))
    assert c.get("/api/v1/graph", headers=auth(token())).status_code == 200
    for i in range(25):
        assert c.get("/api/v1/graph", headers=auth(token(kid=f"random-{i}"))).status_code == 401
    assert len(fetches) <= 2
