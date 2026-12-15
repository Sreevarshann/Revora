"""Supabase-facing authentication rules: anonymous public demo access, server-controlled role
claims, the JWKS cache bound, and review authorisation. Tokens are signed locally; nothing
contacts Supabase."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from test_auth import VALID_YAML, FakeJwks, auth, oidc_settings, token

from revora_api.auth.authenticators import OidcAuthenticator
from revora_api.auth.model import Role, claim_at
from revora_api.data.fixture import FixtureRepository
from revora_api.main import create_app
from revora_api.settings import Settings


def client(**kw: Any) -> TestClient:
    s = oidc_settings(rate_limit_enabled=False, **kw)
    return TestClient(
        create_app(s, FixtureRepository(), graph_ttl_seconds=0, authenticator=OidcAuthenticator(s, FakeJwks()))
    )


# ---------------------------------------------------------------- anonymous demo access
def test_anonymous_viewer_reads_the_demo_but_nothing_more() -> None:
    c = client(anonymous_access="viewer")
    who = c.get("/api/v1/system/whoami").json()
    assert who["method"] == "anonymous" and who["roles"] == ["viewer"]
    assert c.get("/api/v1/graph").status_code == 200
    for method, path, body in (
        ("POST", "/api/v1/semantic/validate", {"yaml": VALID_YAML}),
        ("POST", "/api/v1/semantic/proposals", {"base_id": "x", "yaml": VALID_YAML}),
        ("POST", "/api/v1/data/dry-run", {}),
        ("GET", "/api/v1/system/metrics", None),
    ):
        r = c.request(method, path, json=body)
        assert r.status_code == 403, f"{method} {path}: {r.status_code}"


def test_an_invalid_token_is_refused_even_when_anonymous_access_is_on() -> None:
    c = client(anonymous_access="viewer")
    assert c.get("/api/v1/graph", headers={"Authorization": "Bearer not-a-jwt"}).status_code == 401
    assert c.get("/api/v1/graph", headers=auth(token(exp=1))).status_code == 401


def test_anonymous_access_is_off_by_default() -> None:
    assert client().get("/api/v1/graph").status_code == 401


# ---------------------------------------------------------------- role claims
def test_roles_can_come_from_a_server_controlled_nested_claim() -> None:
    c = client(oidc_roles_claim="app_metadata.revora_roles")
    t = token((), app_metadata={"revora_roles": ["semantic_model_editor"]})
    assert c.get("/api/v1/system/whoami", headers=auth(t)).json()["roles"] == ["semantic_model_editor"]


@pytest.mark.parametrize("path", ["user_metadata.revora_roles", "user_metadata", "raw_user_meta_data.roles"])
def test_user_editable_metadata_is_never_a_role_source(path: str) -> None:
    with pytest.raises(ValidationError, match="server-controlled"):
        oidc_settings(oidc_roles_claim=path)


def test_user_metadata_roles_grant_nothing_with_the_default_claim() -> None:
    c = client()
    t = token((), user_metadata={"revora_roles": ["administrator"]})
    assert c.get("/api/v1/system/whoami", headers=auth(t)).json()["roles"] == []


@pytest.mark.parametrize("bad", ["a..b", ".a", "a.", "a-b", "a.b.c.d.e"])
def test_malformed_claim_paths_are_refused(bad: str) -> None:
    with pytest.raises(ValidationError):
        oidc_settings(oidc_roles_claim=bad)


def test_claim_at_follows_objects_only() -> None:
    claims: dict[str, object] = {"a": {"b": ["x"]}, "s": "str"}
    assert claim_at(claims, "a.b") == ["x"]
    assert claim_at(claims, "s.b") is None and claim_at(claims, "missing.b") is None


# ---------------------------------------------------------------- JWKS cache
def test_jwks_keys_are_cached_for_at_most_ten_minutes_and_never_forever() -> None:
    a = OidcAuthenticator(oidc_settings())
    assert 0 < a.jwks.jwk_set_cache.lifespan <= 600  # type: ignore[attr-defined]
    # cache_keys=True would wrap get_signing_key in an lru_cache with no expiry (a revoked key
    # keeping its kid would stay trusted until restart).
    assert not hasattr(a.jwks.get_signing_key, "cache_info")  # type: ignore[attr-defined]
    with pytest.raises(ValidationError):
        oidc_settings(oidc_jwks_cache_seconds=3600)


# ---------------------------------------------------------------- settings coherence
def test_supabase_storage_needs_both_settings_and_oidc() -> None:
    with pytest.raises(ValidationError, match="set together"):
        oidc_settings(supabase_url="https://x.supabase.co")
    with pytest.raises(ValidationError, match="oidc"):
        Settings(_env_file=None, env="test", supabase_url="https://x.supabase.co", supabase_publishable_key="k")  # type: ignore[call-arg]


# ---------------------------------------------------------------- reviews
def _proposal(c: TestClient, sub: str) -> str:
    base = c.get("/api/v1/semantic/models", headers=auth(token(("viewer",)))).json()["models"][0]
    text = c.get(f"/api/v1/semantic/models/{base['id']}", headers=auth(token(("viewer",)))).json()["yaml"]
    r = c.post(
        "/api/v1/semantic/proposals",
        json={"base_id": base["id"], "yaml": text + "\n# reviewed edit\n", "message": "m"},
        headers=auth(token(("semantic_model_editor",), sub=sub)),
    )
    assert r.status_code == 201, r.text
    return str(r.json()["id"])


def test_an_administrator_reviews_and_the_latest_decision_is_the_state() -> None:
    c = client()
    pid = _proposal(c, "editor-1")
    assert c.get(f"/api/v1/semantic/proposals/{pid}/reviews", headers=auth(token())).json()["state"] == "pending"
    admin = auth(token(("administrator",), sub="admin-1"))
    r = c.post(f"/api/v1/semantic/proposals/{pid}/reviews", json={"decision": "changes_requested"}, headers=admin)
    assert r.status_code == 201 and r.json()["reviewer"] == "admin-1"
    c.post(f"/api/v1/semantic/proposals/{pid}/reviews", json={"decision": "approved", "comment": "ok"}, headers=admin)
    hist = c.get(f"/api/v1/semantic/proposals/{pid}/reviews", headers=auth(token())).json()
    assert hist["state"] == "approved" and [x["decision"] for x in hist["reviews"]] == ["changes_requested", "approved"]


def test_nobody_reviews_their_own_proposal_and_editors_cannot_review() -> None:
    c = client()
    pid = _proposal(c, "admin-1")
    own = c.post(
        f"/api/v1/semantic/proposals/{pid}/reviews",
        json={"decision": "approved"},
        headers=auth(token(("administrator",), sub="admin-1")),
    )
    assert own.status_code == 403 and own.json()["error"]["code"] == "SELF_REVIEW"
    editor = c.post(
        f"/api/v1/semantic/proposals/{pid}/reviews",
        json={"decision": "approved"},
        headers=auth(token(("semantic_model_editor",), sub="editor-2")),
    )
    assert editor.status_code == 403 and editor.json()["error"]["details"]["required_role"] == Role.ADMIN.label


def test_unknown_review_decisions_are_rejected() -> None:
    c = client()
    pid = _proposal(c, "editor-1")
    r = c.post(
        f"/api/v1/semantic/proposals/{pid}/reviews",
        json={"decision": "merged"},
        headers=auth(token(("administrator",), sub="admin-1")),
    )
    assert r.status_code == 422


# ---------------------------------------------------------------- preferences
def test_preferences_are_per_user_and_refused_to_anonymous_visitors() -> None:
    c = client(anonymous_access="viewer")
    assert c.get("/api/v1/me/preferences").status_code == 403
    a, b = auth(token(sub="user-a")), auth(token(sub="user-b"))
    assert (
        c.post("/api/v1/me/preferences", json={"theme": "dark", "explorer_mode": "expert"}, headers=a).status_code
        == 200
    )
    assert c.get("/api/v1/me/preferences", headers=a).json() == {"theme": "dark", "explorer_mode": "expert"}
    assert c.get("/api/v1/me/preferences", headers=b).json() == {"theme": "system", "explorer_mode": "simple"}
    assert c.post("/api/v1/me/preferences", json={"theme": "neon"}, headers=a).status_code == 422
