"""Duplicate YAML mapping keys in submitted models (Mission 7, M7-009).

`yaml.safe_load` keeps the last of two equal keys without a word, so a document can show a
reviewer one definition while every parser uses another. Submitted YAML with a duplicate key is
refused on every endpoint that accepts it."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from revora_api.auth.model import Role
from revora_api.data.fixture import FixtureRepository
from revora_api.errors import BadRequest
from revora_api.main import create_app
from revora_api.ossie.untrusted import check_untrusted_yaml
from revora_api.settings import Settings

BASE_ID = "git:semantic/service_health_v2.ossie.yaml"
NEEDLE = "      - name: total_incidents\n        description: Number of incidents.\n"


@pytest.fixture
def c() -> TestClient:
    s = Settings(_env_file=None, data_source="fixture", dev_role=Role.EDITOR)
    return TestClient(create_app(s, FixtureRepository(), graph_ttl_seconds=0))


@pytest.fixture
def evil(c: TestClient) -> str:
    base = c.get(f"/api/v1/semantic/models/{BASE_ID}").json()["yaml"]
    assert NEEDLE in base
    return base.replace(NEEDLE, NEEDLE + "        description: The value every parser would use.\n", 1)


def test_a_proposal_with_a_duplicate_key_is_refused_and_not_stored(c, evil):
    r = c.post("/api/v1/semantic/proposals", json={"base_id": BASE_ID, "yaml": evil})
    assert r.status_code == 400, r.text
    d = r.json()["error"]["details"]
    assert d["key"].endswith("/description") and d["line"] > 1
    assert c.get("/api/v1/semantic/proposals").json()["used"] == 0


def test_validate_and_compare_refuse_duplicate_keys(c, evil):
    assert c.post("/api/v1/semantic/validate", json={"yaml": evil}).status_code == 400
    r = c.post("/api/v1/semantic/compare", json={"a_id": BASE_ID, "b_yaml": evil})
    assert r.status_code == 400 and r.json()["error"]["details"]["field"] == "b_yaml"


@pytest.mark.parametrize(
    "text",
    [
        "a: 1\na: 2\n",
        "top:\n  x: 1\n  x: 1\n",  # equal values are still ambiguous to a reader of the diff
        "list:\n  - name: m\n    name: n\n",
        "{a: 1, a: 2}\n",
        "'a': 1\n\"a\": 2\n",  # quoting doesn't make them different keys
    ],
)
def test_duplicate_keys_are_found_at_any_depth_and_style(text):
    with pytest.raises(BadRequest):
        check_untrusted_yaml(text)


@pytest.mark.parametrize("text", ["a: 1\nb: 2\n", "list:\n  - name: m\n  - name: m\n", "a: {x: 1}\nb: {x: 1}\n", ""])
def test_equal_keys_in_different_mappings_are_fine(text):
    check_untrusted_yaml(text)
