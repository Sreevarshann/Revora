from pathlib import Path

import pytest

from revora_api.domain.graph import EntityGraph, Evidence, node_id
from revora_api.domain.ontology import load_ontology, parse_ontology

TTL = Path(__file__).resolve().parents[2] / "ontology" / "revora.ttl"
PREFIX = """@prefix rev: <https://revora.dev/ontology#> . @prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\n"""


@pytest.fixture(scope="module")
def onto():
    return load_ontology(TTL)


def test_project_ontology_is_valid_with_eight_classes(onto):
    assert onto.valid, onto.findings
    assert set(onto.classes) == {
        "BusinessEntity",
        "OrganizationUnit",
        "Department",
        "TechnologyAsset",
        "Application",
        "CloudResource",
        "OperationalEvent",
        "Incident",
    }
    assert onto.roots() == ["BusinessEntity"]


def test_ancestors_descendants(onto):
    assert onto.ancestors("Department") == ["OrganizationUnit", "BusinessEntity"]
    assert sorted(onto.descendants("BusinessEntity")) == sorted(set(onto.classes) - {"BusinessEntity"})
    assert onto.is_a("CloudResource", "TechnologyAsset") and not onto.is_a("Incident", "TechnologyAsset")


def test_unknown_parent_and_cycle_are_errors():
    o = parse_ontology(
        PREFIX
        + """
rev:A a owl:Class ; rdfs:subClassOf rev:B .
rev:B a owl:Class ; rdfs:subClassOf rev:A .
rev:C a owl:Class ; rdfs:subClassOf rev:Missing ."""
    )
    codes = {f.code for f in o.findings}
    assert {"O001", "O002"} <= codes and not o.valid
    assert o.ancestors("A") == ["B"]  # cycle-safe


def test_property_domain_must_be_a_class_and_codes_unique():
    o = parse_ontology(
        PREFIX
        + """
rev:A a owl:Class .
rev:p a owl:ObjectProperty ; rdfs:domain rev:Nope ; rdfs:range rev:A ; rev:relationshipCode "X" .
rev:q a owl:ObjectProperty ; rdfs:domain rev:A ; rdfs:range rev:A ; rev:relationshipCode "x" ."""
    )
    codes = [f.code for f in o.findings]
    assert "O011" in codes and "O013" in codes


def build(onto):
    g = EntityGraph(onto)
    for cls, ids in {
        "Department": ["D1"],
        "Application": ["A1", "A2", "A3"],
        "CloudResource": ["R1"],
        "Incident": ["I1"],
    }.items():
        idc = {
            "Department": "DEPARTMENT_ID",
            "Application": "APPLICATION_ID",
            "CloudResource": "RESOURCE_ID",
            "Incident": "INCIDENT_ID",
        }[cls]
        for i in ids:
            g.add_node(cls, {idc: i, "NAME": f"{cls} {i}"}, idc, f"CORE.{cls}")
    ev = Evidence("relationship_table", "ER")
    g.add_edge("Application:A1", "Department:D1", "OWNED_BY", ev)
    g.add_edge("Application:A1", "CloudResource:R1", "RUNS_ON", ev)
    g.add_edge("Application:A2", "Application:A1", "DEPENDS_ON", ev)
    g.add_edge("Application:A3", "Application:A2", "DEPENDS_ON", ev)
    g.add_edge("Application:A1", "Application:A3", "DEPENDS_ON", ev)  # cycle A1→A3→A2→A1
    g.add_edge("Incident:I1", "Application:A1", "AFFECTS", ev)
    return g


def test_duplicate_assertions_merge_evidence(onto):
    g = build(onto)
    n_before = len(g.edges)
    e = g.add_edge("Incident:I1", "Application:A1", "IMPACTS", Evidence("foreign_key", "INCIDENTS.APPLICATION_ID"))
    assert len(g.edges) == n_before and {x.kind for x in e.evidence} == {"relationship_table", "foreign_key"}


def test_missing_endpoint_and_unmapped_code_and_nonconforming(onto):
    g = build(onto)
    assert g.add_edge("Application:A1", "Department:NOPE", "OWNED_BY", Evidence("x", "y")) is None
    e = g.add_edge("Department:D1", "CloudResource:R1", "MONITORS", Evidence("x", "y"))
    assert e.property is None and e.conforms is None
    bad = g.add_edge("Department:D1", "Application:A1", "RUNS_ON", Evidence("x", "y"))
    assert bad.conforms is False
    assert {"G001", "G003", "G004"} <= {f.code for f in g.findings}


def test_neighbourhood_is_depth_and_size_bounded_and_cycle_safe(onto):
    g = build(onto)
    r1 = g.neighborhood("Incident:I1", depth=1, max_nodes=50)
    assert set(r1["hops"]) == {"Incident:I1", "Application:A1"}
    r3 = g.neighborhood("Incident:I1", depth=3, max_nodes=50)
    assert r3["hops"]["Application:A2"] == 2 and len(r3["via"]["Application:A2"]) == 2
    small = g.neighborhood("Incident:I1", depth=5, max_nodes=3)
    assert len(small["hops"]) == 3 and small["truncated"]
    only_out = g.neighborhood("Application:A1", depth=1, max_nodes=50, direction="out")
    assert "Incident:I1" not in only_out["hops"]


def test_neighbourhood_relationship_filter(onto):
    g = build(onto)
    r = g.neighborhood("Application:A1", depth=2, max_nodes=50, relationships={"runsOn"})
    assert set(r["hops"]) == {"Application:A1", "CloudResource:R1"}


def test_shortest_path_directed_vs_undirected_and_explained(onto):
    g = build(onto)
    p = g.shortest_path("Incident:I1", "Department:D1", max_depth=4)
    steps = g.explain(p, "Incident:I1")
    assert [s["to"] for s in steps] == ["Application:A1", "Department:D1"]
    assert "—affects→" in steps[0]["statement"]
    assert g.shortest_path("Department:D1", "Incident:I1", max_depth=4, directed=True) is None
    rev = g.explain(g.shortest_path("Department:D1", "Incident:I1", max_depth=4), "Department:D1")
    assert rev[0]["forward"] is False
    assert g.shortest_path("Incident:I1", "Department:D1", max_depth=1) is None


def test_node_id_is_stable():
    assert node_id("Application", 42) == "Application:42"


def test_self_referencing_edge_is_kept_but_flagged(onto):
    g = build(onto)
    e = g.add_edge("Application:A2", "Application:A2", "DEPENDS_ON", Evidence("relationship_table", "ER", "row 9"))
    assert e is not None and e.source == e.target
    found = [f for f in g.findings if f.code == "G008"]
    assert len(found) == 1 and found[0].severity == "warning" and found[0].subject == "Application:A2"
    # Traversal still terminates and does not list the node twice.
    nb = g.neighborhood("Application:A2", depth=2, max_nodes=50)
    assert list(nb["hops"]).count("Application:A2") == 1


def test_transitive_cycles_are_reported_as_info_not_errors(onto):
    g = build(onto)  # A1 → A3 → A2 → A1 through dependsOn
    g.report_cycles()
    cyc = [f for f in g.findings if f.code == "G009"]
    assert len(cyc) == 1
    assert cyc[0].severity == "info"
    assert "Application:A1, Application:A2, Application:A3" in cyc[0].message
    assert "dependsOn" in cyc[0].message


def test_acyclic_dependencies_and_self_loops_report_no_cycle(onto):
    g = EntityGraph(onto)
    for i in range(1, 5):
        g.add_node("Application", {"APPLICATION_ID": f"A{i}", "NAME": f"A{i}"}, "APPLICATION_ID", "T")
    ev = Evidence("relationship_table", "ER")
    for a, b in (("A1", "A2"), ("A2", "A3"), ("A1", "A3"), ("A4", "A4")):
        g.add_edge(f"Application:{a}", f"Application:{b}", "DEPENDS_ON", ev)
    g.report_cycles()
    assert not [f for f in g.findings if f.code == "G009"]


def test_strongly_connected_matches_mutual_reachability():
    import random

    from revora_api.domain.graph import _strongly_connected

    rng = random.Random(7)
    for _ in range(200):
        n = rng.randint(1, 9)
        nodes = [f"N{i}" for i in range(n)]
        adj: dict[str, list[str]] = {}
        for a in nodes:
            for b in nodes:
                if a != b and rng.random() < 0.25:
                    adj.setdefault(a, []).append(b)

        def reach(s: str, adj: dict[str, list[str]] = adj) -> set[str]:
            seen, todo = {s}, [s]
            while todo:
                for nb in adj.get(todo.pop(), []):
                    if nb not in seen:
                        seen.add(nb)
                        todo.append(nb)
            return seen

        r = {x: reach(x) for x in nodes}
        expected = {frozenset(y for y in nodes if y in r[x] and x in r[y]) for x in adj}
        got = {frozenset(c) for c in _strongly_connected(adj)}
        assert {c for c in got if len(c) > 1} == {c for c in expected if len(c) > 1}


def test_cycle_detection_handles_long_chains_without_recursion():
    from revora_api.domain.graph import _strongly_connected

    n = 20_000
    adj = {f"N{i}": [f"N{i + 1}"] for i in range(n)}
    adj[f"N{n}"] = ["N0"]
    comps = _strongly_connected(adj)
    assert len(comps) == 1 and len(comps[0]) == n + 1


def test_bounded_neighbourhood_does_not_depend_on_source_row_order(onto):
    import random

    def make(seed: int) -> tuple[list[str], list[str] | None]:
        g = EntityGraph(onto)
        g.add_node("Department", {"DEPARTMENT_ID": "D1", "NAME": "D"}, "DEPARTMENT_ID", "T")
        ids = [f"A{i}" for i in range(12)]
        random.Random(seed).shuffle(ids)
        for a in ids:
            g.add_node("Application", {"APPLICATION_ID": a, "NAME": a}, "APPLICATION_ID", "T")
            g.add_edge(f"Application:{a}", "Department:D1", "OWNED_BY", Evidence("relationship_table", "ER"))
        nb = g.neighborhood("Department:D1", depth=1, max_nodes=4)
        assert nb["truncated"]
        return sorted(nb["hops"]), g.shortest_path("Application:A3", "Application:A7", max_depth=3)

    results = {repr(make(seed)) for seed in range(8)}
    assert len(results) == 1
    hops, path = make(0)
    assert hops == ["Application:A0", "Application:A1", "Application:A10", "Department:D1"]
    assert path is not None and len(path) == 2


def test_snowflake_relationship_view_shape_builds_edges(onto):
    """REVORA_DB.ONTOLOGY.ENTITY_RELATIONSHIPS as it exists in Snowflake (verified 2026-12-15,
    query 01c91706-020e-2a21-0035-bac30005b03a): SOURCE_CLASS/TARGET_CLASS with class names and
    camelCase property names. This shape used to fail with DATA_CONTRACT_MISMATCH."""
    from revora_api.contracts import resolve_relationship_columns

    cols = resolve_relationship_columns(["RELATIONSHIP", "SOURCE_CLASS", "SOURCE_ID", "TARGET_CLASS", "TARGET_ID"])
    assert cols == {
        "source_type": "SOURCE_CLASS",
        "source_id": "SOURCE_ID",
        "relationship": "RELATIONSHIP",
        "target_type": "TARGET_CLASS",
        "target_id": "TARGET_ID",
    }
    g = EntityGraph(onto)
    g.add_node("Application", {"APPLICATION_ID": "APP001"}, "APPLICATION_ID", "CORE.APPLICATIONS")
    g.add_node("Department", {"DEPARTMENT_ID": "DEP001"}, "DEPARTMENT_ID", "CORE.DEPARTMENTS")
    g.add_node("CloudResource", {"RESOURCE_ID": "RES001"}, "RESOURCE_ID", "CORE.CLOUD_RESOURCES")
    rows = [
        {
            "SOURCE_CLASS": "Application",
            "SOURCE_ID": "APP001",
            "RELATIONSHIP": "ownedBy",
            "TARGET_CLASS": "Department",
            "TARGET_ID": "DEP001",
        },
        {
            "SOURCE_CLASS": "CloudResource",
            "SOURCE_ID": "RES001",
            "RELATIONSHIP": "supports",
            "TARGET_CLASS": "Application",
            "TARGET_ID": "APP001",
        },
    ]
    g.add_relationship_rows(rows, cols, "ONTOLOGY.ENTITY_RELATIONSHIPS")
    assert not [f for f in g.findings if f.severity in ("error", "warning")]
    by_prop = {e.property: e for e in g.edges.values()}
    assert set(by_prop) == {"ownedBy", "runsOn"}
    owned = by_prop["ownedBy"]
    assert (owned.source, owned.target) == ("Application:APP001", "Department:DEP001")
    # `RES001 supports APP001` is recorded as `APP001 runsOn RES001`, with the source row as evidence.
    runs = by_prop["runsOn"]
    assert (runs.source, runs.target, runs.relationship) == ("Application:APP001", "CloudResource:RES001", "SUPPORTS")
    assert runs.evidence[0].detail == "row 2" and runs.conforms is True


def test_live_incident_title_column_is_used_as_the_label(onto):
    """Snowflake's CORE.INCIDENTS names the column INCIDENT_TITLE; the label must not fall back
    to the incident id when that column is present (the fixture's TITLE still works)."""
    g = EntityGraph(onto)
    live = g.add_node(
        "Incident", {"INCIDENT_ID": "INC002", "INCIDENT_TITLE": "Ledger replication lag"}, "INCIDENT_ID", "T"
    )
    fixture = g.add_node("Incident", {"INCIDENT_ID": "INC-1", "TITLE": "Portal login errors"}, "INCIDENT_ID", "T")
    bare = g.add_node("Incident", {"INCIDENT_ID": "INC-9"}, "INCIDENT_ID", "T")
    assert live is not None and live.label == "Ledger replication lag"
    assert fixture is not None and fixture.label == "Portal login errors"
    assert bare is not None and bare.label == "INC-9"
