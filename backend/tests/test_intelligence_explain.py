"""M8: explainable insights count each fact once, state missing inputs, and are order-independent."""

from __future__ import annotations

import pytest

from revora_api.domain.graph import EntityGraph, Evidence
from revora_api.domain.ontology import load_ontology
from revora_api.services.intelligence import application_health, department_exposure, incident_impact
from revora_api.settings import Settings

REL, FK = Evidence("relationship_table", "R"), Evidence("foreign_key", "FK")


@pytest.fixture(scope="module")
def onto():
    return load_ontology(Settings(env="test", _env_file=None).ontology_path)  # type: ignore[call-arg]


NODES = [
    ("Department", "D1", {}),
    ("Application", "A1", {}),
    ("Application", "A2", {}),
    ("Application", "A3", {}),
    ("CloudResource", "R1", {}),
    ("Incident", "I1", {"SEVERITY": "CRITICAL", "STATUS": "OPEN"}),
    ("Incident", "I2", {"SEVERITY": "LOW", "STATUS": "RESOLVED"}),
    ("Incident", "I3", {}),  # no status, no severity
]
EDGES = [
    ("Application:A1", "OWNED_BY", "Department:D1", REL),
    ("Department:D1", "OWNS", "Application:A1", REL),  # the same fact from the other direction
    ("Department:D1", "OWNS", "Application:A2", REL),
    ("Incident:I1", "AFFECTS", "Application:A1", REL),
    ("Incident:I1", "AFFECTS", "Application:A1", FK),  # same edge, second evidence
    ("Incident:I2", "AFFECTS", "Application:A1", FK),
    ("Incident:I3", "AFFECTS", "Application:A2", FK),
    ("Application:A1", "RUNS_ON", "CloudResource:R1", REL),
    ("Application:A2", "RUNS_ON", "CloudResource:R1", REL),
    ("Application:A3", "DEPENDS_ON", "Application:A1", REL),
]
ID = {
    "Department": "DEPARTMENT_ID",
    "Application": "APPLICATION_ID",
    "CloudResource": "RESOURCE_ID",
    "Incident": "INCIDENT_ID",
}


def build(onto, reverse: bool = False) -> EntityGraph:
    g = EntityGraph(onto)
    nodes, edges = (list(reversed(NODES)), list(reversed(EDGES))) if reverse else (NODES, EDGES)
    for cls, i, attrs in nodes:
        g.add_node(cls, {ID[cls]: i, "NAME": i, **attrs}, ID[cls], "T")
    for s, rel, t, ev in edges:
        g.add_edge(s, t, rel, ev)
    return g


def test_department_exposure_matches_hand_computation(onto):
    out = department_exposure(build(onto), "Department:D1")
    # A1 (I1 critical open, I2 resolved) + A2 (I3: missing status → unresolved, never critical)
    assert out["metrics"] == {
        "owned_applications": 2,
        "incidents": 3,
        "unresolved_incidents": 2,
        "unresolved_critical_incidents": 1,
    }
    assert [a["id"] for a in out["applications"]] == ["Application:A1", "Application:A2"]
    assert [r["id"] for r in out["resources"]] == ["CloudResource:R1"]
    assert [r["id"] for r in out["critical_resources"]] == ["CloudResource:R1"]
    assert out["data_gaps"] == [
        "I3: STATUS is missing, so it counts as unresolved (SERVICE_HEALTH_V2 rule).",
        "I3: SEVERITY is missing, so it is never counted as critical.",
    ]


def test_inverse_ownership_is_not_double_counted(onto):
    g = build(onto)
    impact = incident_impact(g, "Incident:I1", 3)
    assert [d["id"] for d in impact["owning_departments"]] == ["Department:D1"]
    assert [a["id"] for a in impact["affected_applications"]] == ["Application:A1"]
    assert [d["id"] for d in impact["dependent_applications"]] == ["Application:A3"]
    assert impact["data_gaps"] == []
    health = application_health(g, "Application:A1", 3)
    assert health["metrics"] == {"incident_count": 2, "unresolved_incidents": 1, "unresolved_critical_incidents": 1}
    assert [o["id"] for o in health["owning_departments"]] == ["Department:D1"]


def test_missing_owner_and_orphan_incident_are_stated(onto):
    g = build(onto)
    assert application_health(g, "Application:A3", 3)["data_gaps"] == [
        "No owning department is recorded for this application."
    ]
    g.add_node("Incident", {"INCIDENT_ID": "I9", "NAME": "I9", "SEVERITY": "LOW", "STATUS": "OPEN"}, "INCIDENT_ID", "T")
    assert incident_impact(g, "Incident:I9", 3)["data_gaps"] == ["The incident affects no application in the graph."]


@pytest.mark.parametrize(
    ("fn", "nid"),
    [(department_exposure, "Department:D1"), (application_health, "Application:A1"), (incident_impact, "Incident:I1")],
)
def test_results_do_not_depend_on_row_order(onto, fn, nid):
    args = (nid,) if fn is department_exposure else (nid, 3)
    a, b = fn(build(onto), *args), fn(build(onto, reverse=True), *args)
    for key in a:
        if key != "paths":  # paths name edge ids, which are order-independent, but may list in edge order
            assert a[key] == b[key], key
    assert sorted(map(str, a["paths"])) == sorted(map(str, b["paths"]))


def test_api_exposes_data_gaps(client):
    body = client.get("/api/v1/intelligence/departments/Department:D-PAY/exposure").json()
    assert "data_gaps" in body and isinstance(body["data_gaps"], list)
