"""M6: immutable proposed versions of Ossie models (validated, in-memory, never applied)."""

from __future__ import annotations

import logging

import pytest
from fastapi.testclient import TestClient

from revora_api.auth.model import Role
from revora_api.data.fixture import FixtureRepository
from revora_api.main import create_app
from revora_api.ossie.library import ModelEntry
from revora_api.ossie.proposals import sha256
from revora_api.settings import Settings

BASE = "git:semantic/service_health_v2.ossie.yaml"
OLD = "Incident identifier."
P = "/api/v1/semantic/proposals"


def make(settings: Settings, role: Role = Role.EDITOR, **extra) -> TestClient:
    s = settings.model_copy(update={"dev_role": role, **extra})
    return TestClient(create_app(s, FixtureRepository(), graph_ttl_seconds=0))


@pytest.fixture
def editor(settings: Settings) -> TestClient:
    return make(settings)


@pytest.fixture
def base_text(editor: TestClient) -> str:
    return str(editor.get(f"/api/v1/semantic/models/{BASE}").json()["yaml"])


def propose(c: TestClient, base_id: str, text: str, message: str = "") -> tuple[int, dict]:
    r = c.post(P, json={"base_id": base_id, "yaml": text, "message": message})
    return r.status_code, r.json()


def test_editor_creates_an_immutable_validated_proposal(editor, base_text, caplog):
    edited = base_text.replace(OLD, "Unique incident identifier.")
    with caplog.at_level(logging.INFO, logger="revora.audit"):
        status, body = propose(editor, BASE, edited, "clarify incident id")
    assert status == 201, body
    assert body["id"].startswith("prop_") and body["created"] is True
    assert body["parent_id"] == BASE and body["root_model_id"] == BASE and body["generation"] == 1
    assert body["sha256"] == sha256(edited) and body["parent_sha256"] == sha256(base_text)
    assert body["author"] == "local-developer" and body["validation"]["error_count"] == 0
    assert "memory" in body["storage"]
    assert any(getattr(r, "fields", {}).get("proposal") == body["id"] for r in caplog.records)
    # immutable: no mutating verbs exist on the resource
    for verb in ("put", "patch", "delete"):
        assert getattr(editor, verb)(f"{P}/{body['id']}").status_code == 405
    detail = editor.get(f"{P}/{body['id']}").json()
    assert detail["yaml"] == edited and detail["validation_report"]["status"] == "pass"


def test_identical_resubmission_returns_the_existing_proposal(editor, base_text):
    edited = base_text.replace(OLD, "Same edit.")
    s1, b1 = propose(editor, BASE, edited)
    s2, b2 = propose(editor, BASE, edited)
    assert (s1, s2) == (201, 200) and b1["id"] == b2["id"] and b2["created"] is False


def test_lineage_history_and_structural_diff(editor, base_text):
    _, first = propose(editor, BASE, base_text.replace(OLD, "First edit."))
    second_text = base_text.replace(OLD, "Second edit.")
    status, second = propose(editor, first["id"], second_text)
    assert status == 201 and second["parent_id"] == first["id"] and second["generation"] == 2
    assert second["root_model_id"] == BASE
    hist = editor.get(P, params={"model": BASE}).json()
    assert [p["id"] for p in hist["proposals"]] == [first["id"], second["id"]]
    assert hist["used"] == 2 and hist["capacity"] == 500
    assert editor.get(P, params={"model": "git:other"}).json()["proposals"] == []
    diff = editor.get(f"{P}/{second['id']}/diff").json()
    assert diff["parent_id"] == first["id"] and not diff["identical_text"]
    changed = [c for pair in diff["pairs"] for c in pair["changes"]]
    assert changed and any("incident_id" in c["path"] for c in changed)
    assert sum(diff["totals"].values()) == len(changed)
    assert diff["totals"]["documentation"] >= 1 and diff["totals"]["semantic"] == 0


def test_export_is_the_exact_text_with_safe_headers(editor, base_text):
    edited = base_text.replace(OLD, "Exported edit.")
    _, body = propose(editor, BASE, edited)
    r = editor.get(f"{P}/{body['id']}/export")
    assert r.status_code == 200 and r.text == edited
    assert r.headers["content-type"].startswith("application/yaml")
    assert r.headers["x-content-sha256"] == sha256(edited) and r.headers["cache-control"] == "no-store"
    assert r.headers["content-disposition"] == f'attachment; filename="service_health_v2.ossie.{body["id"]}.yaml"'


@pytest.mark.parametrize(
    ("mutate", "status", "code"),
    [
        (lambda t: t, 400, "BAD_REQUEST"),  # identical to parent
        (lambda t: t.replace("name: SERVICE_HEALTH_V2", "name: [broken"), 422, None),  # not YAML / not valid
        (lambda t: "a: &x [1]\nb: *x\n", 400, "BAD_REQUEST"),  # alias: refused by the pre-scan
        (lambda t: t.replace("semantic_model:", "semantic_modelz:"), 422, "PROPOSAL_INVALID"),
    ],
    ids=["unchanged", "broken-yaml", "yaml-alias", "schema-invalid"],
)
def test_invalid_submissions_are_not_stored(editor, base_text, mutate, status, code):
    r = editor.post(P, json={"base_id": BASE, "yaml": mutate(base_text)})
    assert r.status_code == status, r.json()
    if code:
        assert r.json()["error"]["code"] == code
    assert editor.get(P).json()["used"] == 0


def test_unknown_parents_and_ids_are_404(editor, base_text):
    assert propose(editor, "git:nope.yaml", base_text)[0] == 404
    assert propose(editor, "prop_0000000000000000", base_text)[0] == 404
    for path in ("prop_0000000000000000", "prop_0000000000000000/diff", "prop_0000000000000000/export", "../x"):
        assert editor.get(f"{P}/{path}").status_code == 404


@pytest.mark.parametrize("role", [Role.VIEWER, Role.ANALYST])
def test_only_editors_may_propose_but_viewers_may_read(settings, base_text, role):
    c = make(settings, role)
    r = c.post(P, json={"base_id": BASE, "yaml": base_text.replace(OLD, "x")})
    assert r.status_code == 403 and r.json()["error"]["details"]["required_role"] == "semantic_model_editor"
    assert c.get(P).status_code == 200


def test_message_rejects_control_characters(editor, base_text):
    r = editor.post(P, json={"base_id": BASE, "yaml": base_text.replace(OLD, "y"), "message": "a\x1b[31mred"})
    assert r.status_code == 422


def test_store_is_bounded_and_never_evicts(settings, base_text):
    c = make(settings, max_proposals=2)
    for i in range(2):
        assert propose(c, BASE, base_text.replace(OLD, f"edit {i}"))[0] == 201
    status, body = propose(c, BASE, base_text.replace(OLD, "edit 3"))
    assert status == 503 and body["error"]["code"] == "PROPOSAL_STORE_FULL"
    assert c.get(P).json()["used"] == 2


def test_diff_refuses_when_the_library_parent_changed(editor, base_text, monkeypatch):
    _, body = propose(editor, BASE, base_text.replace(OLD, "Edit before the parent moved."))
    library = editor.app.state.ctx.library  # type: ignore[attr-defined]
    entry = library.get(BASE)
    moved = ModelEntry(entry.id, entry.origin, entry.location, entry.text + "\n# changed upstream\n")
    monkeypatch.setattr(library, "get", lambda model_id: moved)
    r = editor.get(f"{P}/{body['id']}/diff")
    assert r.status_code == 409 and r.json()["error"]["code"] == "PARENT_CHANGED"
    assert r.json()["error"]["details"]["recorded_sha256"] == sha256(base_text)
    assert editor.get(f"{P}/{body['id']}/export").status_code == 200  # the proposal itself is still intact


def test_a_proposal_on_a_base_that_moved_while_editing_is_refused(editor, base_text, monkeypatch):
    edited = base_text.replace(OLD, "Edited against the version I loaded.")
    library = editor.app.state.ctx.library  # type: ignore[attr-defined]
    entry = library.get(BASE)
    moved = ModelEntry(entry.id, entry.origin, entry.location, entry.text + "\n# changed upstream\n")
    monkeypatch.setattr(library, "get", lambda model_id: moved)
    r = editor.post(P, json={"base_id": BASE, "yaml": edited, "base_sha256": sha256(base_text)})
    assert r.status_code == 409, r.text
    err = r.json()["error"]
    assert err["code"] == "BASE_CHANGED"
    assert err["details"]["expected_sha256"] == sha256(base_text)
    assert err["details"]["current_sha256"] == sha256(moved.text)
    assert editor.get(P).json()["used"] == 0  # nothing stored


def test_a_matching_base_hash_is_accepted_and_the_hash_is_optional(editor, base_text):
    first = base_text.replace(OLD, "With a base hash.")
    r = editor.post(P, json={"base_id": BASE, "yaml": first, "base_sha256": sha256(base_text)})
    assert r.status_code == 201 and r.json()["parent_sha256"] == sha256(base_text)
    # Building on a proposal: the base is that proposal's text.
    second = first.replace("With a base hash.", "On top of the proposal.")
    r2 = editor.post(P, json={"base_id": r.json()["id"], "yaml": second, "base_sha256": sha256(first)})
    assert r2.status_code == 201 and r2.json()["generation"] == 2
    assert propose(editor, BASE, base_text.replace(OLD, "Without a base hash."))[0] == 201


@pytest.mark.parametrize("bad", ["ABC", "0" * 63, "g" * 64, "A" * 64])
def test_a_malformed_base_hash_is_rejected_before_anything_runs(editor, base_text, bad):
    r = editor.post(P, json={"base_id": BASE, "yaml": base_text + "\n", "base_sha256": bad})
    assert r.status_code == 422


# ---------------------------------------------------------------- optional local log
def test_proposals_survive_an_api_restart_when_a_log_is_configured(settings, base_text, tmp_path):
    log = tmp_path / "proposals.jsonl"
    first = make(settings, proposals_path=log)
    status, body = propose(first, BASE, base_text.replace(OLD, "Persisted identifier."), "persist me")
    assert status == 201
    assert "append-only log" in body["storage"] and str(tmp_path) not in body["storage"]

    restarted = make(settings, proposals_path=log)
    history = restarted.get(P).json()
    assert [p["id"] for p in history["proposals"]] == [body["id"]]
    assert "append-only log" in history["storage"]
    assert restarted.get(f"{P}/{body['id']}/export").text == base_text.replace(OLD, "Persisted identifier.")
    # A further edit on the restarted API builds on the persisted proposal.
    status, child = propose(
        restarted, body["id"], base_text.replace(OLD, "Persisted identifier, again."), "second generation"
    )
    assert status == 201 and child["generation"] == 2


def test_a_tampered_log_stops_the_api_from_starting(settings, base_text, tmp_path):
    from revora_api.ossie.proposals import ProposalLogCorrupt

    log = tmp_path / "proposals.jsonl"
    propose(make(settings, proposals_path=log), BASE, base_text.replace(OLD, "Original."))
    log.write_text(log.read_text().replace("Original.", "Rewritten."))
    with pytest.raises(ProposalLogCorrupt):
        make(settings, proposals_path=log)


def test_production_refuses_the_local_proposal_log(tmp_path):
    from pydantic import ValidationError

    with pytest.raises(ValidationError, match="REVORA_PROPOSALS_PATH"):
        Settings(
            env="production",
            data_source="snowflake",
            auth_mode="oidc",
            oidc_issuer="https://idp.example",
            oidc_jwks_url="https://idp.example/jwks",
            oidc_audience="revora",
            cors_origins=["https://revora.example"],
            proposals_path=tmp_path / "p.jsonl",
            _env_file=None,
        )  # type: ignore[call-arg]
