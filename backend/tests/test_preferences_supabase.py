"""SupabasePreferenceStore against the fake PostgREST, which applies the migration's own column
grants and row-level security for public.user_preferences.

Regression: a signed-in administrator's first "Save preferences" returned 403. The store used a
PostgREST upsert (on_conflict=user_id, resolution=merge-duplicates), which PostgREST turns into
INSERT ... ON CONFLICT DO UPDATE SET user_id = EXCLUDED.user_id, ... . The migration grants UPDATE
only on (theme, explorer_mode, updated_at), so Postgres refused the statement with 42501 for every
user and role. The fix stays inside the existing grants; it does not widen them."""

from __future__ import annotations

import base64
import json
import logging
from dataclasses import replace

import httpx
import pytest
from fake_postgrest import FakePostgrest, preference_update_columns
from fastapi.testclient import TestClient
from test_auth import FakeJwks, auth, oidc_settings, token

from revora_api.auth.authenticators import OidcAuthenticator, Unauthenticated
from revora_api.data.fixture import FixtureRepository
from revora_api.main import create_app
from revora_api.ossie.proposals import ProposalStorageFailed
from revora_api.services.preferences import Preferences, SupabasePreferenceStore

URL = "https://ref.supabase.co"


def store(fake: FakePostgrest, transport: httpx.BaseTransport | None = None) -> SupabasePreferenceStore:
    return SupabasePreferenceStore(URL, fake.key, transport=transport or fake.transport())


def writes(fake: FakePostgrest) -> list[httpx.Request]:
    return [r for r in fake.requests if r.method in ("POST", "PATCH")]


def test_the_migration_grants_update_on_preference_values_only() -> None:
    # Pins least privilege: the fix must never be "grant update (user_id)".
    assert preference_update_columns() == {"theme", "explorer_mode", "updated_at"}


def test_the_fake_refuses_the_former_upsert_exactly_as_postgres_did() -> None:
    fake = FakePostgrest()
    res = httpx.Client(transport=fake.transport()).post(
        f"{URL}/rest/v1/user_preferences",
        params={"on_conflict": "user_id"},
        headers={
            "apikey": fake.key,
            "Authorization": "Bearer u1:administrator",
            "Prefer": "resolution=merge-duplicates",
        },
        json={"user_id": "u1", "theme": "dark", "explorer_mode": "expert"},
    )
    assert res.status_code == 403 and res.json()["code"] == "42501"


@pytest.mark.parametrize("role", ["viewer", "analyst", "semantic_model_editor", "administrator"])
def test_a_first_save_succeeds_for_every_signed_in_role(role: str) -> None:
    fake = FakePostgrest()
    s = store(fake)
    saved = s.put("u1", Preferences("dark", "expert"), f"u1:{role}")
    assert saved == Preferences("dark", "expert")
    assert s.get("u1", f"u1:{role}") == Preferences("dark", "expert")
    assert len(fake.tables["user_preferences"]) == 1


def test_a_later_save_updates_the_one_row_and_its_timestamp() -> None:
    fake = FakePostgrest()
    s = store(fake)
    s.put("u1", Preferences("dark", "expert"), "u1:administrator")
    first = fake.tables["user_preferences"][0]["updated_at"]
    assert s.put("u1", Preferences("light", "simple"), "u1:administrator") == Preferences("light", "simple")
    rows = fake.tables["user_preferences"]
    assert len(rows) == 1 and rows[0]["theme"] == "light" and rows[0]["updated_at"] >= first


def test_writes_stay_inside_the_grants_and_never_upsert() -> None:
    fake = FakePostgrest()
    s = store(fake)
    s.put("u1", Preferences("dark", "expert"), "u1:administrator")
    s.put("u1", Preferences("light", "explore"), "u1:administrator")
    for r in writes(fake):
        assert "on_conflict" not in r.url.params
        assert "merge-duplicates" not in r.headers.get("prefer", "")
        assert r.headers["authorization"] == "Bearer u1:administrator"
        if r.method == "PATCH":
            assert set(json.loads(r.content)) <= preference_update_columns()
            assert r.url.params["user_id"] == "eq.u1"


def test_each_user_reads_and_changes_only_their_own_row() -> None:
    fake = FakePostgrest()
    s = store(fake)
    s.put("u1", Preferences("dark", "expert"), "u1:administrator")
    assert s.get("u1", "u2:viewer") == Preferences()  # RLS hides another user's row
    s.put("u2", Preferences("light", "simple"), "u2:viewer")
    assert s.get("u1", "u1:administrator") == Preferences("dark", "expert")
    with pytest.raises(ProposalStorageFailed):  # writing a row under someone else's id is refused
        s.put("u1", Preferences("light", "simple"), "u2:viewer")
    assert s.get("u1", "u1:administrator") == Preferences("dark", "expert")


def test_a_missing_token_is_unauthenticated() -> None:
    s = store(FakePostgrest())
    with pytest.raises(Unauthenticated):
        s.put("u1", Preferences("dark", "expert"), None)
    with pytest.raises(Unauthenticated):
        s.get("u1", None)


def test_a_storage_refusal_is_reported_as_storage_not_as_a_missing_role(caplog: pytest.LogCaptureFixture) -> None:
    fake = FakePostgrest()
    s = store(fake)
    fake.pref_update_columns = frozenset()  # simulate grants that do not allow the write
    with caplog.at_level(logging.WARNING, logger="revora.preferences"), pytest.raises(ProposalStorageFailed) as e:
        s.put("u1", Preferences("light", "simple"), "u1:administrator")
    assert e.value.status_code == 503 and "configuration" in str(e.value)
    logged = [getattr(r, "fields", {}) for r in caplog.records]
    assert {"method": "PATCH", "status": 403, "code": "42501"} in logged


def test_a_concurrent_first_save_falls_back_to_an_update() -> None:
    fake = FakePostgrest()
    inner = fake.transport()

    def racing(req: httpx.Request) -> httpx.Response:
        if req.method == "POST" and not fake.tables["user_preferences"]:
            # Another tab saves first, between this request's update and its insert.
            fake.tables["user_preferences"].append({"user_id": "u1", "theme": "system", "explorer_mode": "simple"})
        return inner.handle_request(req)

    s = store(fake, httpx.MockTransport(racing))
    assert s.put("u1", Preferences("dark", "expert"), "u1:administrator") == Preferences("dark", "expert")
    assert [r.method for r in writes(fake)] == ["PATCH", "POST", "PATCH"]
    assert len(fake.tables["user_preferences"]) == 1


def _sub_from_jwt(header: str) -> str:
    payload = header.split(".")[1]
    claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    return f"{claims['sub']}:signed-in"


def test_the_endpoint_saves_through_supabase_for_a_signed_in_administrator() -> None:
    """The full request path: verified JWT -> principal -> endpoint -> PostgREST with the caller's token."""
    fake = FakePostgrest()
    inner = fake.transport()

    def as_fake_token(req: httpx.Request) -> httpx.Response:
        # The fake keys rows on "<uid>:<role>"; derive it from the real (locally signed) JWT.
        req.headers["authorization"] = "Bearer " + _sub_from_jwt(req.headers["authorization"][7:])
        return inner.handle_request(req)

    s = oidc_settings(rate_limit_enabled=False, anonymous_access="viewer")
    app = create_app(s, FixtureRepository(), graph_ttl_seconds=0, authenticator=OidcAuthenticator(s, FakeJwks()))
    app.state.ctx = replace(app.state.ctx, preferences=store(fake, httpx.MockTransport(as_fake_token)))
    c = TestClient(app)
    admin = auth(token(("administrator",), sub="admin-1"))
    body = {"theme": "dark", "explorer_mode": "expert"}
    assert c.post("/api/v1/me/preferences", json=body, headers=admin).json() == body
    assert c.get("/api/v1/me/preferences", headers=admin).json() == body
    assert (
        c.post("/api/v1/me/preferences", json={"theme": "light", "explorer_mode": "simple"}, headers=admin).status_code
        == 200
    )
    assert c.get("/api/v1/me/preferences", headers=admin).json() == {"theme": "light", "explorer_mode": "simple"}
    assert c.post("/api/v1/me/preferences", json=body).status_code == 403  # anonymous visitors store nothing
