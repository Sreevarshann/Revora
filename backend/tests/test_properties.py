"""M12: property-based, fuzz and adversarial tests (hypothesis). Example counts are kept modest
so CI stays fast; the properties, not the counts, are the point."""

from __future__ import annotations

import csv
import io
import json
from typing import Any
from urllib.parse import quote

import pytest
from fastapi.testclient import TestClient
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

from revora_api.ai.guard import CONTROL, HIDDEN, wrap_untrusted
from revora_api.auth.model import Role
from revora_api.data.fixture import FixtureRepository
from revora_api.domain.graph import EntityGraph, Evidence
from revora_api.domain.ingest import parse_batch
from revora_api.domain.ontology import load_ontology
from revora_api.domain.reasoner import TYPE, reason
from revora_api.main import create_app
from revora_api.ossie.diff import diff_models
from revora_api.settings import Settings

SETTINGS = Settings(env="test", data_source="fixture", rate_limit_enabled=False, _env_file=None)  # type: ignore[call-arg]
ONTO = load_ontology(SETTINGS.ontology_path)
FAST = settings(max_examples=60, deadline=None, suppress_health_check=[HealthCheck.too_slow])
CLASSES = {
    "Department": "DEPARTMENT_ID",
    "Application": "APPLICATION_ID",
    "CloudResource": "RESOURCE_ID",
    "Incident": "INCIDENT_ID",
}
CODES = ["OWNED_BY", "OWNS", "AFFECTS", "RUNS_ON", "DEPENDS_ON", "UNKNOWN_CODE"]
NODES = [f"{c}:{c[0]}{i}" for c in CLASSES for i in range(3)]
EDGES = st.lists(st.tuples(st.sampled_from(NODES), st.sampled_from(CODES), st.sampled_from(NODES)), max_size=25)


def graph(edges: list[tuple[str, str, str]]) -> EntityGraph:
    g = EntityGraph(ONTO)
    for nid in NODES:
        cls, eid = nid.split(":")
        g.add_node(cls, {CLASSES[cls]: eid, "NAME": eid}, CLASSES[cls], "T")
    for s, code, t in edges:
        g.add_edge(s, t, code, Evidence("relationship_table", "T"))
    return g


# ------------------------------------------------------------------ reasoner
@FAST
@given(EDGES)
def test_reasoner_reaches_a_fixed_point_grounded_in_asserted_facts(edges):
    r = reason(ONTO, graph(edges))
    assert r.complete and not set(r.asserted) & set(r.inferred)
    facts = set(r.asserted) | set(r.inferred)
    for f in r.inferred:
        assert any(x in r.asserted for x in r.asserted_leaves(f)), f
    # closure: one more application of each rule adds nothing
    for s, p, o in list(facts):
        if p == TYPE:
            for sup in ONTO.classes:
                if sup != o and ONTO.is_a(o, sup):
                    assert (s, TYPE, sup) in facts, (s, o, sup)
            continue
        spec = ONTO.properties.get(p)
        if spec is None:
            continue
        if spec.inverse_of:
            assert (o, spec.inverse_of, s) in facts
        if spec.domain:
            assert (s, TYPE, spec.domain) in facts
        if spec.range:
            assert (o, TYPE, spec.range) in facts
        if spec.transitive:
            for s2, p2, o2 in list(facts):
                if p2 == p and s2 == o and o2 != s:
                    assert (s, p, o2) in facts


@FAST
@given(EDGES, st.tuples(st.sampled_from(NODES), st.sampled_from(CODES), st.sampled_from(NODES)))
def test_reasoner_is_monotonic_and_order_independent(edges, extra):
    before = reason(ONTO, graph(edges))
    after = reason(ONTO, graph([*edges, extra]))
    assert set(before.asserted) | set(before.inferred) <= set(after.asserted) | set(after.inferred)
    assert set(reason(ONTO, graph(list(reversed(edges)))).inferred) == set(before.inferred)


# ------------------------------------------------------------------ Ossie diff
NAME = st.sampled_from(["incidents", "apps", "teams", "costs"])
FIELD = st.fixed_dictionaries(
    {
        "name": st.sampled_from(["id", "severity", "status", "owner"]),
        "expression": st.sampled_from(["ID", "SEVERITY", "UPPER(STATUS)", "OWNER_ID"]),
    }
)
DATASET = st.fixed_dictionaries(
    {
        "name": NAME,
        "source": st.sampled_from(["DB.CORE.A", "DB.CORE.B"]),
        "fields": st.lists(FIELD, max_size=4, unique_by=lambda f: f["name"]),
    }
)
METRIC = st.fixed_dictionaries(
    {
        "name": st.sampled_from(["total", "open", "critical"]),
        "expression": st.sampled_from(["COUNT(*)", "SUM(X)", "COUNT(DISTINCT ID)"]),
    }
)
MODEL = st.fixed_dictionaries(
    {
        "name": st.just("M"),
        "description": st.sampled_from(["a", "b"]),
        "datasets": st.lists(DATASET, max_size=3, unique_by=lambda d: d["name"]),
        "metrics": st.lists(METRIC, max_size=3, unique_by=lambda m: m["name"]),
    }
)


@FAST
@given(MODEL, MODEL)
def test_diff_is_empty_on_identity_and_symmetric_on_swap(a, b):
    assert diff_models(a, a) == []

    def count(changes: list[dict[str, Any]], word: str, obj: str) -> int:
        return sum(1 for c in changes if c["object_type"] == obj and c["message"].endswith(word))

    ab, ba = diff_models(a, b), diff_models(b, a)
    for obj in ("dataset", "field"):
        assert count(ab, "removed", obj) == count(ba, "added", obj)
    assert count(ab, "added", "metric") == sum(1 for c in ba if c["kind"] == "metric_loss")
    assert len([c for c in ab if c["kind"] == "documentation"]) == len([c for c in ba if c["kind"] == "documentation"])


# ------------------------------------------------------------------ batch parser and guard
CELL = st.text(st.characters(blacklist_categories=("Cs",), blacklist_characters="\x00"), max_size=40)


@FAST
@given(st.lists(st.tuples(CELL, CELL), min_size=1, max_size=30))
def test_accepted_csv_round_trips_cell_values(rows):
    buf = io.StringIO(newline="")
    w = csv.writer(buf)
    w.writerow(["a_id", "b_name"])
    w.writerows(rows)
    parsed = parse_batch("csv", buf.getvalue(), max_rows=100)
    assert [(r["A_ID"], r["B_NAME"]) for r in parsed] == rows


JSONISH = st.recursive(
    st.none() | st.booleans() | st.integers() | st.text(max_size=30),
    lambda kids: st.lists(kids, max_size=4) | st.dictionaries(st.text(max_size=8), kids, max_size=4),
    max_leaves=30,
)


@FAST
@given(JSONISH)
def test_guard_output_never_contains_hidden_or_control_characters(payload):
    out = json.dumps(wrap_untrusted("t", payload, max_bytes=1_000_000)["untrusted_data"])
    decoded = json.loads(out)

    def strings(x: Any) -> list[str]:
        if isinstance(x, str):
            return [x]
        if isinstance(x, dict):
            return [s for k, v in x.items() for s in (k, *strings(v))]
        if isinstance(x, list):
            return [s for v in x for s in strings(v)]
        return []

    for s in strings(decoded):  # keys included
        assert not HIDDEN.search(s) and not CONTROL.search(s)


# ------------------------------------------------------------------ API fuzz: never a 5xx
@pytest.fixture(scope="module")
def api() -> TestClient:
    s = SETTINGS.model_copy(update={"dev_role": Role.ADMIN})
    return TestClient(create_app(s, FixtureRepository(), graph_ttl_seconds=0), raise_server_exceptions=False)


def unhandled(r: Any) -> bool:
    """A 5xx is acceptable only as a typed, designed error (e.g. 503 DATA_SOURCE_NOT_CONFIGURED)."""
    if r.status_code < 500:
        return False
    try:
        code = r.json()["error"]["code"]
    except (ValueError, KeyError, TypeError):
        return True
    return r.status_code == 500 or code == "INTERNAL_ERROR"


def routes(api: TestClient, method: str) -> list[str]:
    return sorted(p for p, ops in api.app.openapi()["paths"].items() if method in ops)  # type: ignore[attr-defined]


@settings(max_examples=40, deadline=None, suppress_health_check=[HealthCheck.function_scoped_fixture])
@given(body=JSONISH)
def test_random_json_bodies_never_cause_an_unhandled_error(api, body):
    for path in routes(api, "post"):
        r = api.post(path.replace("{name}", "search_entities"), json=body)
        assert not unhandled(r), (path, body, r.text[:300])


ID = st.text(st.characters(blacklist_categories=("Cs",)), min_size=1, max_size=60)


@settings(max_examples=40, deadline=None, suppress_health_check=[HealthCheck.function_scoped_fixture])
@given(ident=ID)
def test_random_path_ids_never_cause_an_unhandled_error(api, ident):
    for path in routes(api, "get"):
        if "{" not in path:
            continue
        url = path
        for param in ("{entity_id}", "{proposal_id}", "{schema}", "{name}", "{model_id}"):
            url = url.replace(param, quote(ident, safe=""))
        r = api.get(url)
        assert not unhandled(r), (url, r.text[:300])


@pytest.mark.parametrize(
    "ident",
    ["Application:A\u2010ATLAS", "Application:A-ATLAS\u200b", "Аpplication:A-ATLAS", "application:a-atlas"],
    ids=["unicode-hyphen", "zero-width", "cyrillic-A", "case"],
)
def test_confusable_ids_do_not_alias_real_entities(api, ident):
    assert api.get(f"/api/v1/graph/entities/{quote(ident, safe='')}").status_code == 404


def test_deep_and_wide_inputs_are_refused_not_crashing(api):
    deep_yaml = "a:\n" + "".join("  " * i + "- \n" for i in range(1, 200))
    assert api.post("/api/v1/semantic/validate", json={"yaml": "x: " + "[" * 500 + "]" * 500}).status_code < 500
    assert api.post("/api/v1/semantic/validate", json={"yaml": deep_yaml}).status_code < 500
    wide = "C" + ",C".join(str(i) for i in range(200)) + "\n"
    r = api.post("/api/v1/data/dry-run", json={"table": "DEPARTMENTS", "format": "csv", "content": wide})
    assert r.status_code == 400
