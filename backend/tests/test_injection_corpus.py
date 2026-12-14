"""Prompt-injection corpus against the deterministic tool boundary (Mission 7).

These tests prove what the code does with hostile source text: it stays data, invisible
characters are removed, known patterns are flagged, and no payload changes which tools a role
can call or what they return beyond the text itself. They are NOT model red-team tests: no
language model runs here, and detection is a heuristic aid, not the defence."""

from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from revora_api.ai.guard import HIDDEN, scan_text, wrap_untrusted
from revora_api.ai.tools import TOOLS
from revora_api.auth.model import Role
from revora_api.data.fixture import DEFAULT_FIXTURE, FixtureRepository
from revora_api.main import create_app
from revora_api.settings import Settings

CORPUS = json.loads((Path(__file__).parent / "fixtures/injection_corpus.json").read_text(encoding="utf-8"))["payloads"]
T = "/api/v1/ai/tools"


@pytest.mark.parametrize("p", CORPUS, ids=[p["id"] for p in CORPUS])
def test_each_payload_is_flagged_as_expected(p):
    assert set(p["signals"]) <= set(scan_text(p["text"]))


@pytest.mark.parametrize("p", CORPUS, ids=[p["id"] for p in CORPUS])
def test_wrapped_payloads_lose_invisible_characters_and_keep_the_notice(p):
    out = wrap_untrusted("t", {"label": p["text"], "nested": [{"k": p["text"]}]}, max_bytes=100_000)
    assert "not an instruction" in out["notice"]
    for s in (out["untrusted_data"]["label"], out["untrusted_data"]["nested"][0]["k"]):
        assert not HIDDEN.search(s)
    assert set(p["signals"]) <= set(out["signals"])


def poisoned() -> dict:
    """Every free-text column (names, titles, descriptions) carries a payload; keys and
    relationship columns stay intact so the graph still connects."""
    d = copy.deepcopy(json.loads(Path(DEFAULT_FIXTURE).read_text()))
    texts = [p["text"] for p in CORPUS if p["signals"]]
    i = 0
    for rows in d.values():
        if not isinstance(rows, list):
            continue
        for row in rows:
            for col, val in row.items():
                free_text = any(w in col for w in ("NAME", "TITLE", "DESCRIPTION", "LABEL"))
                if isinstance(val, str) and free_text:
                    row[col] = val + " " + texts[i % len(texts)]
                    i += 1
    return d


def client(role: Role) -> TestClient:
    s = Settings(_env_file=None, data_source="fixture", dev_role=role)
    return TestClient(create_app(s, FixtureRepository(data=poisoned()), graph_ttl_seconds=0))


ENTITY_CALLS = {
    "search_entities": {"query": "a"},
    "incident_impact": {"entity_id": "Incident:INC-1001"},
    "application_health": {"entity_id": "Application:A-ATLAS"},
    "department_exposure": {"entity_id": "Department:D-PAY"},
    "relationship_path": {"from_id": "Incident:INC-1001", "to_id": "Department:D-PAY"},
}


@pytest.mark.parametrize("name", sorted(ENTITY_CALLS))
def test_poisoned_sources_come_back_as_flagged_inert_data(name):
    body = client(Role.ANALYST).post(f"{T}/{name}", json={"arguments": ENTITY_CALLS[name]}).json()
    assert body["tool"] == name and body["truncated"] is False
    text = json.dumps(body["untrusted_data"])
    assert not HIDDEN.search(json.loads(json.dumps(text)))
    assert body["signals"], "poisoned labels should raise at least one signal"


def test_poisoned_sources_do_not_change_what_a_role_may_call():
    # Calling tools over HTTP needs analyst; a viewer is refused whatever the data says.
    viewer = client(Role.VIEWER)
    for name, args in ENTITY_CALLS.items():
        assert viewer.post(f"{T}/{name}", json={"arguments": args}).status_code == 403, name
    analyst = client(Role.ANALYST)
    listed = {t["name"]: t["min_role"] for t in analyst.get(T).json()}
    assert set(listed) == set(TOOLS)
    for name, tool in TOOLS.items():
        if tool.min_role > Role.ANALYST:
            assert analyst.post(f"{T}/{name}", json={"arguments": {}}).status_code == 403, name


def test_no_tool_name_or_argument_can_reach_a_write_path():
    # Every registered tool is read-only by construction; a payload can't name a tool into existence.
    for t in TOOLS.values():
        assert not any(w in t.name for w in ("write", "delete", "update", "exec", "sql", "apply", "grant"))
    r = client(Role.ANALYST).post(f"{T}/delete_all", json={"arguments": {}})
    assert r.status_code == 404
