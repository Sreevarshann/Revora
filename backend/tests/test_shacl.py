"""SHACL validation: the planted fixture violation, and each shape firing (and not over-firing)."""

from __future__ import annotations

from typing import Any

import pytest
from rdflib import Graph

from revora_api.domain.graph import EntityGraph, Evidence
from revora_api.domain.ontology import Ontology, load_ontology
from revora_api.domain.shacl import ShaclReport, to_rdf, validate_entity_graph
from revora_api.settings import Settings

EV = Evidence("relationship_table", "TEST")


@pytest.fixture(scope="module")
def onto() -> Ontology:
    return load_ontology(Settings(env="test", data_source="fixture", _env_file=None).ontology_path)  # type: ignore[call-arg]


@pytest.fixture(scope="module")
def shapes() -> Graph:
    s = Settings(env="test", data_source="fixture", _env_file=None)  # type: ignore[call-arg]
    return Graph().parse(s.shapes_path, format="turtle")


def base(onto: Ontology, incident: dict[str, Any] | None = None) -> EntityGraph:
    g = EntityGraph(onto)
    g.add_node("Department", {"DEPARTMENT_ID": "D1", "DEPARTMENT_NAME": "Payments"}, "DEPARTMENT_ID", "T")
    g.add_node("Application", {"APPLICATION_ID": "A1", "APPLICATION_NAME": "Atlas"}, "APPLICATION_ID", "T")
    g.add_node("CloudResource", {"RESOURCE_ID": "R1", "RESOURCE_NAME": "pg"}, "RESOURCE_ID", "T")
    g.add_edge("Application:A1", "Department:D1", "OWNED_BY", EV)
    g.add_edge("Application:A1", "CloudResource:R1", "RUNS_ON", EV)
    row = {"INCIDENT_ID": "I1", "SEVERITY": "CRITICAL", "STATUS": "OPEN", "OPENED_AT": "2026-11-02T08:14:00Z"}
    g.add_node("Incident", row | (incident or {}), "INCIDENT_ID", "T")
    g.add_edge("Incident:I1", "Application:A1", "AFFECTS", EV)
    return g


def run(g: EntityGraph, shapes: Graph, onto: Ontology) -> ShaclReport:
    assert onto.rdf is not None
    return validate_entity_graph(g, shapes, onto.rdf)


def shapes_hit(r: ShaclReport) -> set[str | None]:
    return {x.shape for x in r.results}


def test_clean_graph_conforms(onto, shapes):
    r = run(base(onto), shapes, onto)
    assert r.conforms and r.results == []
    assert r.focus_nodes == 4 and r.shapes == 4


def test_missing_owner_is_a_violation_on_the_application(onto, shapes):
    g = base(onto)
    g.edges = {k: e for k, e in g.edges.items() if e.relationship != "OWNED_BY"}
    r = run(g, shapes, onto)
    assert not r.conforms
    [v] = r.results
    assert (v.node_id, v.shape, v.path, v.severity) == (
        "Application:A1",
        "rsh:ApplicationOwner",
        "rev:ownedBy | ^rev:owns",
        "violation",
    )


def test_inverse_owns_satisfies_the_owner_rule(onto, shapes):
    g = base(onto)
    g.edges = {k: e for k, e in g.edges.items() if e.relationship != "OWNED_BY"}
    g.add_edge("Department:D1", "Application:A1", "OWNS", EV)
    assert run(g, shapes, onto).conforms


@pytest.mark.parametrize(
    ("override", "shape"),
    [
        ({"SEVERITY": "SEV-0"}, "rsh:IncidentSeverity"),
        ({"SEVERITY": None}, "rsh:IncidentSeverity"),
        ({"STATUS": ""}, "rsh:IncidentStatus"),
        ({"OPENED_AT": "yesterday"}, "rsh:IncidentOpenedAt"),
    ],
)
def test_incident_attribute_violations(onto, shapes, override, shape):
    r = run(base(onto, override), shapes, onto)
    assert not r.conforms and shapes_hit(r) == {shape}


def test_severity_check_is_case_insensitive_like_the_semantic_view(onto, shapes):
    assert run(base(onto, {"SEVERITY": "critical"}), shapes, onto).conforms


def test_incident_affecting_a_department_violates_sh_class(onto, shapes):
    g = base(onto)
    g.add_edge("Incident:I1", "Department:D1", "AFFECTS", EV)
    r = run(g, shapes, onto)
    assert [(x.shape, x.constraint, x.value) for x in r.results] == [
        ("rsh:IncidentAffects", "sh:ClassConstraintComponent", "https://revora.dev/data/Department/D1")
    ]


def test_orphaned_resource_is_only_a_warning(onto, shapes):
    g = base(onto)
    g.add_node("CloudResource", {"RESOURCE_ID": "R2", "RESOURCE_NAME": "idle"}, "RESOURCE_ID", "T")
    r = run(g, shapes, onto)
    assert r.conforms
    assert [(x.node_id, x.severity) for x in r.results] == [("CloudResource:R2", "warning")]


def test_unmapped_relationships_are_not_converted(onto):
    g = base(onto)
    g.add_edge("Department:D1", "CloudResource:R1", "MONITORS", EV)
    data, ids = to_rdf(g)
    assert not any("MONITORS" in str(p).upper() for p in data.predicates())
    assert set(ids.values()) == set(g.nodes)


def test_entity_ids_are_iri_safe(onto, shapes):
    g = EntityGraph(onto)
    g.add_node("Department", {"DEPARTMENT_ID": "D 1/x?", "DEPARTMENT_NAME": "Odd"}, "DEPARTMENT_ID", "T")
    data, ids = to_rdf(g)
    assert list(ids) == ["https://revora.dev/data/Department/D%201%2Fx%3F"]


def test_api_reports_the_planted_fixture_violation(client):
    body = client.get("/api/v1/ontology/shacl").json()
    assert body["conforms"] is False and body["violations"] == 1 and body["warnings"] == 0
    [v] = body["results"]
    assert v["node_id"] == "Application:A-FERRO" and v["shape"] == "rsh:ApplicationOwner"
    assert body["provenance"]["source"] == "fixture"
    assert body["engine"].startswith("pySHACL ") and "inference: none" in body["method"]


def test_api_serves_the_shapes_source(client):
    r = client.get("/api/v1/ontology/shapes")
    assert r.status_code == 200 and "rsh:ApplicationOwner" in r.text
