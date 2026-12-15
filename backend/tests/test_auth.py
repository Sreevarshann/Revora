"""Authentication and authorization. Tokens are really signed (RSA) and verified; only the JWKS
download is replaced, through the authenticator's constructor (test-only dependency injection)."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import re
import time
from typing import Any

import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from pydantic import ValidationError

from revora_api.auth.authenticators import DevAuthenticator, OidcAuthenticator
from revora_api.auth.model import Principal, Role
from revora_api.data.fixture import FixtureRepository
from revora_api.main import create_app
from revora_api.settings import Settings

ISSUER = "https://idp.example.test/realms/revora"
AUDIENCE = "revora-api"
KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
PUBLIC_PEM = KEY.public_key().public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)


class FakeJwks:
    """Stands in for PyJWKClient: returns the issuer's public key for kid 'k1'."""

    def get_signing_key_from_jwt(self, token: str) -> Any:
        kid = jwt.get_unverified_header(token).get("kid")
        if kid != "k1":
            raise jwt.PyJWKClientError("unknown kid")
        return jwt.PyJWK.from_dict(json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(KEY.public_key())) | {"kid": "k1"})


def oidc_settings(**kw: Any) -> Settings:
    base: dict[str, Any] = {
        "env": "test",
        "data_source": "fixture",
        "auth_mode": "oidc",
        "oidc_issuer": ISSUER,
        "oidc_audience": AUDIENCE,
        "oidc_jwks_url": f"{ISSUER}/protocol/openid-connect/certs",
        "_env_file": None,
    }
    return Settings(**(base | kw))


def token(
    revora_roles: Any = ("viewer",), *, key: Any = KEY, alg: str = "RS256", kid: str = "k1", **claims: Any
) -> str:
    now = int(time.time())
    granted = revora_roles if isinstance(revora_roles, str) else list(revora_roles)
    body = {"iss": ISSUER, "aud": AUDIENCE, "sub": "user-1", "iat": now, "exp": now + 300, "revora_roles": granted}
    body.update(claims)
    body = {k: v for k, v in body.items() if v is not None}
    return jwt.encode(body, key, algorithm=alg, headers={"kid": kid})


@pytest.fixture
def oidc_client() -> TestClient:
    s = oidc_settings()
    return TestClient(
        create_app(s, FixtureRepository(), graph_ttl_seconds=0, authenticator=OidcAuthenticator(s, FakeJwks()))
    )


def auth(t: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {t}"}


VALID_YAML = "version: '0.1.1'\nsemantic_model:\n  - name: m\n"


# ---------------------------------------------------------------- authentication
def test_missing_token_is_401_with_challenge(oidc_client: TestClient) -> None:
    r = oidc_client.get("/api/v1/graph")
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "UNAUTHENTICATED"
    assert r.headers["www-authenticate"].startswith("Bearer")


@pytest.mark.parametrize(
    "header",
    ["Basic dXNlcjpwYXNz", "Bearer", "Bearer not.a.jwt", "Bearer " + "a" * 9000, "token abc"],
    ids=["basic", "empty", "garbage", "oversized", "wrong-scheme"],
)
def test_malformed_credentials_are_401(oidc_client: TestClient, header: str) -> None:
    assert oidc_client.get("/api/v1/graph", headers={"Authorization": header}).status_code == 401


@pytest.mark.parametrize(
    ("label", "make"),
    [
        ("expired", lambda: token(exp=int(time.time()) - 3600, iat=int(time.time()) - 7200)),
        ("not-yet-valid", lambda: token(nbf=int(time.time()) + 3600)),
        ("wrong-audience", lambda: token(aud="someone-else")),
        ("wrong-issuer", lambda: token(iss="https://evil.example.test")),
        ("no-subject", lambda: token(sub=None)),
        ("no-expiry", lambda: token(exp=None)),
        ("wrong-signing-key", lambda: token(key=OTHER_KEY)),
        ("unknown-kid", lambda: token(kid="k2")),
    ],
)
def test_invalid_tokens_are_rejected(oidc_client: TestClient, label: str, make: Any) -> None:
    # No skip path: a token that can't be built would let this test pass without checking anything.
    r = oidc_client.get("/api/v1/graph", headers=auth(make()))
    assert r.status_code == 401, label


def test_alg_none_token_is_rejected(oidc_client: TestClient) -> None:
    def b64(d: dict[str, Any]) -> str:
        return base64.urlsafe_b64encode(json.dumps(d).encode()).rstrip(b"=").decode()

    now = int(time.time())
    claims = {
        "iss": ISSUER,
        "aud": AUDIENCE,
        "sub": "x",
        "iat": now,
        "exp": now + 60,
        "revora_roles": ["administrator"],
    }
    unsigned = f"{b64({'alg': 'none', 'typ': 'JWT', 'kid': 'k1'})}.{b64(claims)}."
    assert oidc_client.get("/api/v1/graph", headers=auth(unsigned)).status_code == 401


def test_hs256_signed_with_the_public_key_is_rejected(oidc_client: TestClient) -> None:
    """Algorithm confusion: an attacker signs with HMAC using the (public) RSA key as the secret."""

    def b64(b: bytes) -> str:
        return base64.urlsafe_b64encode(b).rstrip(b"=").decode()

    now = int(time.time())
    claims = {
        "iss": ISSUER,
        "aud": AUDIENCE,
        "sub": "x",
        "iat": now,
        "exp": now + 60,
        "revora_roles": ["administrator"],
    }
    signing_input = (
        f"{b64(json.dumps({'alg': 'HS256', 'typ': 'JWT', 'kid': 'k1'}).encode())}.{b64(json.dumps(claims).encode())}"
    )
    sig = hmac.new(PUBLIC_PEM, signing_input.encode(), hashlib.sha256).digest()
    assert oidc_client.get("/api/v1/graph", headers=auth(f"{signing_input}.{b64(sig)}")).status_code == 401


def test_error_messages_do_not_echo_token_contents(oidc_client: TestClient) -> None:
    t = token(aud="secret-audience-value")
    body = oidc_client.get("/api/v1/graph", headers=auth(t)).text
    assert "secret-audience-value" not in body and t not in body


def test_valid_token_and_whoami(oidc_client: TestClient) -> None:
    r = oidc_client.get("/api/v1/system/whoami", headers=auth(token(["analyst"], name="Ana Lyst"))).json()
    assert r["subject"] == "user-1" and r["method"] == "oidc" and r["roles"] == ["analyst"]
    assert r["highest_role"] == "analyst" and r["auth_mode"] == "oidc"


# ---------------------------------------------------------------- authorization
@pytest.mark.parametrize(
    ("roles", "read", "compute"),
    [
        ([], 403, 403),
        (["unknown-role"], 403, 403),
        (["viewer"], 200, 403),
        (["analyst"], 200, 200),
        (["semantic_model_editor"], 200, 200),
        (["administrator"], 200, 200),
        ("viewer analyst", 200, 200),
    ],
)
def test_role_matrix(oidc_client: TestClient, roles: Any, read: int, compute: int) -> None:
    h = auth(token(roles))
    assert oidc_client.get("/api/v1/graph", headers=h).status_code == read
    r = oidc_client.post("/api/v1/semantic/validate", json={"yaml": VALID_YAML}, headers=h)
    assert r.status_code == compute
    if compute == 403:
        assert r.json()["error"]["code"] == "FORBIDDEN"
        # the router's viewer check runs before the endpoint's analyst check
        assert r.json()["error"]["details"]["required_role"] == ("analyst" if read == 200 else "viewer")


def test_whoami_works_without_roles_so_the_ui_can_explain_no_access(oidc_client: TestClient) -> None:
    r = oidc_client.get("/api/v1/system/whoami", headers=auth(token([])))
    assert r.status_code == 200 and r.json()["roles"] == []


def test_privilege_claims_outside_the_roles_claim_are_ignored(oidc_client: TestClient) -> None:
    t = token([], role="administrator", roles=["administrator"], groups=["administrator"], scope="administrator")
    assert oidc_client.get("/api/v1/graph", headers=auth(t)).status_code == 403


def test_every_api_route_requires_authentication(oidc_client: TestClient) -> None:
    public = {"/health", "/health/ready"}
    checked = 0
    for raw, ops in oidc_client.app.openapi()["paths"].items():  # type: ignore[attr-defined]
        if raw in public:
            continue
        path = re.sub(r"\{[^}]+\}", "x", raw)
        for method in ops:
            r = oidc_client.request(method.upper(), path, json={} if method == "post" else None)
            assert r.status_code == 401, f"{method.upper()} {raw} answered {r.status_code} without a token"
            checked += 1
    assert checked >= 20


def test_health_endpoints_stay_public(oidc_client: TestClient) -> None:
    assert oidc_client.get("/health").status_code == 200
    assert oidc_client.get("/health/ready").status_code == 200


# ---------------------------------------------------------------- configuration guards
PROD = {
    "env": "production",
    "data_source": "snowflake",
    "cors_origins": ["https://revora.example.test"],
    "_env_file": None,
}


def test_production_refuses_disabled_auth() -> None:
    with pytest.raises(ValidationError, match="authentication cannot be disabled"):
        Settings(**PROD, auth_mode="disabled")


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("oidc_issuer", "http://idp.example.test"),
        ("oidc_jwks_url", "http://idp.example.test/certs"),
        ("oidc_audience", None),
    ],
)
def test_production_requires_https_oidc_settings(field: str, value: Any) -> None:
    good = {"auth_mode": "oidc", "oidc_issuer": ISSUER, "oidc_audience": AUDIENCE, "oidc_jwks_url": ISSUER + "/certs"}
    with pytest.raises(ValidationError):
        Settings(**PROD, **(good | {field: value}))


def test_production_refuses_http_cors_origins() -> None:
    with pytest.raises(ValidationError, match="https"):
        Settings(
            **(PROD | {"cors_origins": ["http://revora.example.test"]}),
            auth_mode="oidc",
            oidc_issuer=ISSUER,
            oidc_audience=AUDIENCE,
            oidc_jwks_url=ISSUER + "/certs",
        )


class _TestIdentity:
    method = "development"

    def authenticate(self, authorization: str | None) -> Principal:
        return Principal(subject="test", roles=frozenset({Role.ADMIN}), method="development")


def test_production_app_refuses_a_test_identity() -> None:
    s = Settings(**PROD, auth_mode="oidc", oidc_issuer=ISSUER, oidc_audience=AUDIENCE, oidc_jwks_url=ISSUER + "/certs")
    with pytest.raises(RuntimeError, match="only accepts the OIDC authenticator"):
        create_app(s, FixtureRepository(), authenticator=_TestIdentity())


def test_dev_authenticator_cannot_be_built_for_production() -> None:
    s = Settings(**PROD, auth_mode="oidc", oidc_issuer=ISSUER, oidc_audience=AUDIENCE, oidc_jwks_url=ISSUER + "/certs")
    with pytest.raises(ValueError, match="cannot be disabled in production"):
        DevAuthenticator(s)


def test_oidc_refuses_hmac_or_none_algorithms() -> None:
    for algs in (["HS256"], ["none"], []):
        with pytest.raises(ValueError):
            OidcAuthenticator(oidc_settings(oidc_algorithms=algs), FakeJwks())


def test_disabled_mode_is_a_labelled_development_principal(client: TestClient) -> None:
    r = client.get("/api/v1/system/whoami").json()
    assert r["method"] == "development" and r["auth_mode"] == "disabled" and r["roles"] == ["analyst"]


def test_dev_role_viewer_cannot_compute(settings: Settings) -> None:
    s = settings.model_copy(update={"dev_role": Role.VIEWER})
    c = TestClient(create_app(s, FixtureRepository(), graph_ttl_seconds=0))
    assert c.post("/api/v1/semantic/validate", json={"yaml": VALID_YAML}).status_code == 403


def test_dev_role_accepts_names() -> None:
    assert Settings(env="test", dev_role="viewer", _env_file=None).dev_role is Role.VIEWER
    with pytest.raises(ValidationError):
        Settings(env="test", dev_role="superuser", _env_file=None)


def test_authorization_denials_are_audited_without_tokens(
    oidc_client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    t = token(["viewer"])
    with caplog.at_level("INFO", logger="revora.audit"):
        oidc_client.post("/api/v1/semantic/validate", json={"yaml": VALID_YAML}, headers=auth(t))
        oidc_client.get("/api/v1/graph", headers=auth("garbage"))
    events = [getattr(r, "fields", {}) for r in caplog.records if r.name == "revora.audit"]
    assert {"event": "authorization_denied", "required": "analyst"}.items() <= events[0].items()
    assert events[1]["event"] == "authentication_failed" and events[1]["reason"] == "UNAUTHENTICATED"
    assert all(t not in json.dumps(e) for e in events)


def test_production_does_not_publish_the_api_schema_or_docs() -> None:
    s = Settings(**PROD, auth_mode="oidc", oidc_issuer=ISSUER, oidc_audience=AUDIENCE, oidc_jwks_url=ISSUER + "/certs")
    app = create_app(s, FixtureRepository())
    c = TestClient(app)
    for path in ("/openapi.json", "/docs", "/redoc"):
        r = c.get(path)
        assert r.status_code == 404, path
        assert r.json()["error"]["code"] == "NOT_FOUND"
    # The schema can still be generated offline for docs/openapi.json.
    assert app.openapi()["info"]["title"] == "Revora API"


def test_development_still_publishes_the_api_schema(client: TestClient) -> None:
    assert client.get("/openapi.json").status_code == 200


# ---------------------------------------------------------------- route-level coverage
PUBLIC_ROUTES = {"/health", "/health/ready", "/openapi.json", "/docs", "/docs/oauth2-redirect"}


def _routes(app: Any) -> list[tuple[str, str]]:
    # The generated schema lists every API route with its full path, however routers are nested.
    paths: dict[str, dict[str, Any]] = app.openapi()["paths"]
    return sorted((m.upper(), p) for p, ops in paths.items() for m in ops)


def test_every_non_public_route_requires_authentication(oidc_client: TestClient) -> None:
    """A new router or endpoint that forgets its auth dependency fails here, whatever the UI shows."""
    routes = [(m, p) for m, p in _routes(oidc_client.app) if p not in PUBLIC_ROUTES]
    assert len(routes) > 30
    for method, path in routes:
        url = re.sub(r"\{[^}]+\}", "x", path)
        r = oidc_client.request(method, url, json={})
        assert r.status_code == 401, f"{method} {path} answered {r.status_code} without a token"
        assert r.json()["error"]["code"] == "UNAUTHENTICATED"


def test_public_routes_are_only_liveness_readiness_and_dev_docs(oidc_client: TestClient) -> None:
    public = {p for _, p in _routes(oidc_client.app)} & PUBLIC_ROUTES
    assert public <= PUBLIC_ROUTES
    assert {"/health", "/health/ready"} <= public


# Minimum role per route. Everything not listed needs viewer. Lowering an entry is a security
# decision and must be made here on purpose, not by editing a router.
MINIMUM_ROLE = {
    ("GET", "/api/v1/system/metrics"): Role.ADMIN,
    ("GET", "/api/v1/system/whoami"): None,  # any authenticated caller, even with no Revora role
    ("GET", "/api/v1/me/preferences"): None,  # signed-in callers only (anonymous is refused)
    ("POST", "/api/v1/me/preferences"): None,
    ("POST", "/api/v1/ai/tools/{name}"): Role.ANALYST,
    ("POST", "/api/v1/data/dry-run"): Role.ANALYST,
    ("POST", "/api/v1/semantic/compare"): Role.ANALYST,
    ("POST", "/api/v1/semantic/validate"): Role.ANALYST,
    ("POST", "/api/v1/semantic/proposals"): Role.EDITOR,
    ("POST", "/api/v1/semantic/proposals/{proposal_id}/reviews"): Role.ADMIN,
}


def test_every_route_enforces_its_minimum_role() -> None:
    s = oidc_settings(rate_limit_enabled=False)
    c = TestClient(
        create_app(s, FixtureRepository(), graph_ttl_seconds=0, authenticator=OidcAuthenticator(s, FakeJwks()))
    )
    seen = set()
    for method, path in _routes(c.app):
        if path in PUBLIC_ROUTES:
            continue
        seen.add((method, path))
        need = MINIMUM_ROLE.get((method, path), Role.VIEWER)
        url = re.sub(r"\{[^}]+\}", "x", path)
        roleless = c.request(method, url, json={}, headers=auth(token(())))
        assert (roleless.status_code == 403) is (need is not None), f"{method} {path} without a role"
        for role in Role:
            r = c.request(method, url, json={}, headers=auth(token((role.label,))))
            denied = r.status_code == 403
            assert denied is (need is not None and role < need), f"{method} {path} as {role.label}: {r.status_code}"
            if denied:
                assert r.json()["error"]["details"]["required_role"] == need.label  # type: ignore[union-attr]
    assert set(MINIMUM_ROLE) <= seen, "MINIMUM_ROLE names a route that no longer exists"
