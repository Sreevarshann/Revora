"""Ontology Lab endpoints: an entity's RDF triples and the fixed SHACL Lab scenarios."""

from __future__ import annotations

import pytest
from rdflib import Graph

SCENARIOS = ["remove_owner", "invalid_severity", "affects_department", "missing_label"]


def _violations(report: dict) -> set[tuple[str | None, str | None]]:
    return {(r["shape"], r["node_id"]) for r in report["results"] if r["severity"] == "violation"}


def test_scenarios_are_a_closed_list(client):
    body = client.get("/api/v1/ontology/shacl/scenarios").json()
    assert [s["id"] for s in body] == SCENARIOS


@pytest.mark.parametrize("scenario", SCENARIOS)
def test_each_scenario_adds_exactly_its_expected_violation(client, scenario):
    baseline = client.get("/api/v1/ontology/shacl").json()
    r = client.post("/api/v1/ontology/shacl/experiment", json={"scenario": scenario})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["removed"] or body["added"]
    new = _violations(body["report"]) - _violations(baseline)
    assert new == {(body["scenario"]["expected_shape"], body["target"])}
    assert body["report"]["conforms"] is False
    assert "Nothing was written" in body["note"]
    # The live report is untouched by the experiment.
    after = client.get("/api/v1/ontology/shacl").json()
    assert {k: v for k, v in after.items() if k != "provenance"} == {
        k: v for k, v in baseline.items() if k != "provenance"
    }


def test_unknown_scenario_is_refused(client):
    r = client.post("/api/v1/ontology/shacl/experiment", json={"scenario": "drop_everything"})
    assert r.status_code == 404
    assert client.post("/api/v1/ontology/shacl/experiment", json={"scenario": "x" * 65}).status_code == 422


def test_entity_triples_are_the_shacl_rdf_view(client):
    body = client.get("/api/v1/ontology/triples", params={"entity": "Incident:INC-1002"}).json()
    assert body["iri"] == "https://revora.dev/data/Incident/INC-1002"
    assert body["triples"][0] == {
        "subject": "data:Incident/INC-1002",
        "predicate": "rdf:type",
        "object": "rev:Incident",
        "object_kind": "iri",
    }
    predicates = {t["predicate"] for t in body["triples"]}
    assert {"rdfs:label", "rev:entityId", "rev:severity", "rev:affects"} <= predicates
    # The Turtle holds exactly the listed triples.
    assert len(Graph().parse(data=body["turtle"], format="turtle")) == len(body["triples"])
    assert body["graph_triples"] >= len(body["triples"])


def test_entity_triples_include_incoming_links(client):
    body = client.get("/api/v1/ontology/triples", params={"entity": "Application:A-ATLAS"}).json()
    incoming = [t for t in body["triples"] if t["object"] == "data:Application/A-ATLAS"]
    assert incoming and all(t["subject"] != "data:Application/A-ATLAS" for t in incoming)


def test_entity_triples_unknown_entity(client):
    assert client.get("/api/v1/ontology/triples", params={"entity": "Application:NOPE"}).status_code == 404
