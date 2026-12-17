"""Ontology axioms (M3) and the bounded rule reasoner."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from revora_api.domain.graph import EntityGraph, Evidence
from revora_api.domain.ontology import load_ontology, parse_ontology
from revora_api.domain.reasoner import TYPE, reason
from revora_api.settings import Settings

PREFIX = """@prefix rev: <https://revora.dev/ontology#> . @prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
rev:A a owl:Class . rev:B a owl:Class . rev:C a owl:Class ; rdfs:subClassOf rev:A .
"""


@pytest.fixture(scope="module")
def onto():
    return load_ontology(Settings(env="test", _env_file=None).ontology_path)  # type: ignore[call-arg]


def build(onto, edges):
    g = EntityGraph(onto)
    ids = {
        "Department": "DEPARTMENT_ID",
        "Application": "APPLICATION_ID",
        "CloudResource": "RESOURCE_ID",
        "Incident": "INCIDENT_ID",
    }
    for cls, idc in ids.items():
        for i in range(1, 6):
            g.add_node(cls, {idc: f"{cls[0]}{i}", "NAME": f"{cls} {i}"}, idc, f"CORE.{cls}")
    ev = Evidence("relationship_table", "ONTOLOGY.ENTITY_RELATIONSHIPS")
    for s, rel, t in edges:
        g.add_edge(s, t, rel, ev)
    return g


# ------------------------------------------------------------------ axioms
def test_project_ontology_axioms(onto):
    assert onto.valid, onto.findings
    assert onto.version == "0.3.0" and onto.version_iri == "https://revora.dev/ontology/0.3.0"
    assert ("Application", "Incident") in onto.disjoint and ("OperationalEvent", "TechnologyAsset") in onto.disjoint
    assert onto.disjoint_with("Department", "Application")
    assert onto.disjoint_with("Incident", "TechnologyAsset")  # via OperationalEvent
    assert not onto.disjoint_with("Application", "TechnologyAsset")
    assert onto.properties["affectedBy"].inverse_of == "affects" and onto.properties["affectedBy"].inferred_only
    assert onto.properties["dependsOn"].transitive


@pytest.mark.parametrize(
    ("ttl", "code"),
    [
        (
            "rev:p a owl:ObjectProperty ; rdfs:domain rev:A ; rdfs:range rev:B ; owl:inverseOf rev:q .\n"
            "rev:q a owl:ObjectProperty ; rdfs:domain rev:A ; rdfs:range rev:B .",
            "O014",
        ),
        ("rev:t a owl:ObjectProperty, owl:TransitiveProperty ; rdfs:domain rev:A ; rdfs:range rev:B .", "O015"),
        ("rev:A owl:disjointWith rev:C .", "O016"),
        ("rev:A owl:disjointWith rev:Missing .", "O017"),
        ("<https://elsewhere.example/X> a owl:Class .", "O018"),
    ],
    ids=["inverse-not-swapped", "transitive-domain-range", "disjoint-subclass", "disjoint-unknown", "namespace"],
)
def test_structural_axiom_checks(ttl, code):
    o = parse_ontology(PREFIX + ttl)
    assert code in {f.code for f in o.findings}


def test_all_disjoint_classes_list_is_expanded_pairwise():
    o = parse_ontology(PREFIX + "[] a owl:AllDisjointClasses ; owl:members ( rev:A rev:B rev:C ) .")
    assert set(o.disjoint) >= {("A", "B"), ("B", "C")}
    assert "O016" in {f.code for f in o.findings}  # C ⊑ A yet disjoint with A


# ------------------------------------------------------------------ inference
def test_inference_on_a_known_graph(onto):
    g = build(
        onto,
        [
            ("Application:A1", "OWNED_BY", "Department:D1"),
            ("Incident:I1", "AFFECTS", "Application:A1"),
            ("Application:A1", "DEPENDS_ON", "Application:A2"),
            ("Application:A2", "DEPENDS_ON", "Application:A3"),
            ("Application:A3", "DEPENDS_ON", "Application:A4"),
        ],
    )
    r = reason(onto, g)
    assert r.complete and not r.inconsistencies
    inf = r.inferred
    assert inf[("Application:A1", TYPE, "TechnologyAsset")].rule == "cax-sco"
    assert ("Application:A1", TYPE, "BusinessEntity") in inf
    assert inf[("Department:D1", "owns", "Application:A1")].rule == "prp-inv1"
    assert inf[("Application:A1", "affectedBy", "Incident:I1")].rule == "prp-inv2"
    assert inf[("Application:A1", "dependsOn", "Application:A3")].rule == "prp-trp"
    assert ("Application:A1", "dependsOn", "Application:A4") in inf  # two hops of chaining
    # asserted and inferred never overlap, and inferred facts are not written into the graph
    assert not set(r.asserted) & set(inf)
    assert all(e.property != "affectedBy" for e in g.edges.values())


def test_every_explanation_bottoms_out_in_asserted_facts(onto):
    g = build(onto, [(f"Application:A{i}", "DEPENDS_ON", f"Application:A{i + 1}") for i in range(1, 5)])
    r = reason(onto, g)
    for fact in r.inferred:
        leaves = r.asserted_leaves(fact)
        assert leaves and all(x in r.asserted or x in r.schema for x in leaves), fact
        assert any(x in r.asserted for x in leaves), fact  # every inference rests on at least one data fact
    tree = r.explain(("Application:A1", "dependsOn", "Application:A5"))
    assert tree["rule"] == "prp-trp" and len(tree["premises"]) == 2  # type: ignore[arg-type]


def test_domain_violation_surfaces_as_disjointness_inconsistency(onto):
    # An incident "owned by" a department: prp-dom types the incident as a TechnologyAsset,
    # which is disjoint with OperationalEvent. The reasoner reports it; it does not hide it.
    g = build(onto, [("Incident:I1", "OWNED_BY", "Department:D1")])
    r = reason(onto, g)
    pairs = {(i.subject, i.classes) for i in r.inconsistencies}
    assert ("Incident:I1", ("OperationalEvent", "TechnologyAsset")) in pairs
    dom = r.inferred[("Incident:I1", TYPE, "TechnologyAsset")]
    assert dom.rule == "prp-dom" and dom.premises == (("Incident:I1", "ownedBy", "Department:D1"),)


def test_transitive_cycles_terminate(onto):
    g = build(
        onto, [("Application:A1", "DEPENDS_ON", "Application:A2"), ("Application:A2", "DEPENDS_ON", "Application:A1")]
    )
    r = reason(onto, g)
    assert r.complete
    assert ("Application:A1", "dependsOn", "Application:A1") not in r.inferred  # no reflexive self-loops


def test_fact_budget_marks_the_result_incomplete(onto):
    chain = [(f"Application:A{i}", "DEPENDS_ON", f"Application:A{i + 1}") for i in range(1, 5)]
    r = reason(onto, build(onto, chain), max_facts=40)
    assert not r.complete and r.stopped_by == "max_facts"
    assert len(r.inferred) <= 40


def test_round_limit_marks_the_result_incomplete(onto):
    chain = [(f"Application:A{i}", "DEPENDS_ON", f"Application:A{i + 1}") for i in range(1, 5)]
    r = reason(onto, build(onto, chain), max_rounds=1)
    assert not r.complete and r.stopped_by == "max_rounds"


def test_reasoning_is_deterministic(onto):
    edges = [
        ("Application:A1", "DEPENDS_ON", "Application:A2"),
        ("Application:A2", "DEPENDS_ON", "Application:A3"),
        ("Application:A1", "OWNED_BY", "Department:D2"),
    ]
    a, b = reason(onto, build(onto, edges)), reason(onto, build(onto, list(reversed(edges))))
    assert set(a.inferred) == set(b.inferred)


# ------------------------------------------------------------------ API
def test_inferences_endpoint_on_fixture(client: TestClient):
    body = client.get("/api/v1/ontology/inferences", params={"limit": 500}).json()
    assert body["complete"] and body["inconsistencies"] == []
    assert "not OWL 2 DL" in body["profile"]
    assert body["asserted_facts"] > 0 and body["inferred_facts"] == body["total_matching"]
    assert set(body["by_rule"]) <= set(body["rules"])
    assert body["provenance"]["source"] == "fixture"
    for item in body["items"]:
        assert item["asserted_basis"], item


def test_inferences_filter_by_entity_and_rule(client: TestClient):
    inv = client.get("/api/v1/ontology/inferences", params={"rule": "prp-inv2"}).json()
    assert inv["items"] and all(i["predicate"] == "affectedBy" for i in inv["items"])
    ent = inv["items"][0]["subject"]
    one = client.get("/api/v1/ontology/inferences", params={"entity": ent, "include_types": False}).json()
    assert all(ent in (i["subject"], i["object"]) and i["predicate"] != TYPE for i in one["items"])


def test_inferences_reject_unknown_entity_and_rule(client: TestClient):
    assert client.get("/api/v1/ontology/inferences", params={"entity": "Nope:1"}).status_code == 404
    assert client.get("/api/v1/ontology/inferences", params={"rule": "owl-dl"}).status_code == 404
    assert client.get("/api/v1/ontology/inferences", params={"limit": 501}).status_code == 422


def test_datatype_properties_are_declared_with_domain_and_xsd_range(onto):
    attrs = onto.datatype_properties
    assert {k: (a.domain, a.range) for k, a in attrs.items()} == {
        "entityId": ("BusinessEntity", "xsd:string"),
        "severity": ("Incident", "xsd:string"),
        "status": ("Incident", "xsd:string"),
        "openedAt": ("Incident", "xsd:dateTime"),
    }
    assert not set(attrs) & set(onto.properties)
    assert onto.findings == []


@pytest.mark.parametrize(
    ("ttl", "code"),
    [
        ("rev:x a owl:DatatypeProperty ; rdfs:domain rev:Nope .", "O011"),
        ("rev:x a owl:DatatypeProperty, owl:ObjectProperty ; rdfs:domain rev:A ; rdfs:range rev:B .", "O019"),
    ],
)
def test_datatype_property_checks(ttl, code):
    assert code in {f.code for f in parse_ontology(PREFIX + ttl).findings}


def test_datatype_properties_add_no_inferred_facts(onto):
    """The reasoner's rules apply to object properties only, so the 0.3.0 attribute
    declarations change nothing it derives."""
    without = parse_ontology(
        onto.rdf.serialize(format="turtle").replace("owl:DatatypeProperty", "owl:AnnotationProperty")
        if onto.rdf is not None
        else ""
    )
    assert without.datatype_properties == {}
    g = EntityGraph(onto)
    g.add_node("Incident", {"INCIDENT_ID": "I1", "TITLE": "t"}, "INCIDENT_ID", "T")
    g.add_node("Application", {"APPLICATION_ID": "A1", "NAME": "a"}, "APPLICATION_ID", "T")
    g.add_edge("Incident:I1", "Application:A1", "AFFECTS", Evidence("relationship_table", "ER"))
    g2 = EntityGraph(without)
    g2.add_node("Incident", {"INCIDENT_ID": "I1", "TITLE": "t"}, "INCIDENT_ID", "T")
    g2.add_node("Application", {"APPLICATION_ID": "A1", "NAME": "a"}, "APPLICATION_ID", "T")
    g2.add_edge("Incident:I1", "Application:A1", "AFFECTS", Evidence("relationship_table", "ER"))
    a, b = reason(onto, g), reason(without, g2)
    assert a.inferred and set(a.inferred) == set(b.inferred)


def test_ontology_endpoint_lists_datatype_properties(client: TestClient):
    body = client.get("/api/v1/ontology").json()
    assert {a["name"]: a["range"] for a in body["datatype_properties"]} == {
        "entityId": "xsd:string",
        "openedAt": "xsd:dateTime",
        "severity": "xsd:string",
        "status": "xsd:string",
    }
