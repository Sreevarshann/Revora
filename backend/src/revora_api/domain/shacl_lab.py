"""SHACL Lab: fixed "what if this record were wrong?" scenarios over the live RDF view.

Each scenario copies the RDF view of the current entity graph (`to_rdf`), applies one small,
named change to the copy, and the caller validates the copy with the same shapes and engine
as `/ontology/shacl`. The scenarios are a closed list chosen by id: no visitor-supplied RDF,
shapes or SPARQL reach pySHACL. Nothing is written to Snowflake or anywhere else; the live
graph and the cached report are untouched.

The target of each scenario is the first matching entity by id, so a run is reproducible for
the same data.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field

from rdflib import RDF, RDFS, Graph, Literal, URIRef
from rdflib.term import Node as RdfNode

from .graph import EntityGraph, Node
from .shacl import REV, node_iri

Triple = tuple[RdfNode, RdfNode, RdfNode]


@dataclass(frozen=True)
class Scenario:
    id: str
    title: str
    description: str
    target_class: str
    expected_shape: str


SCENARIOS: dict[str, Scenario] = {
    s.id: s
    for s in (
        Scenario(
            "remove_owner",
            "An application loses its owner",
            "Delete the ownership link between one application and its department.",
            "Application",
            "rsh:ApplicationOwner",
        ),
        Scenario(
            "invalid_severity",
            "An incident gets an unknown severity",
            "Replace one incident's severity with the value URGENT, which the contract does not allow.",
            "Incident",
            "rsh:IncidentSeverity",
        ),
        Scenario(
            "affects_department",
            "An incident points at the wrong kind of thing",
            "Say that one incident affects a department. The ontology only lets incidents affect technology assets.",
            "Incident",
            "rsh:IncidentAffects",
        ),
        Scenario(
            "missing_label",
            "A department loses its name",
            "Delete one department's label.",
            "Department",
            "rsh:EntityLabel",
        ),
    )
}


class UnknownScenario(KeyError):
    pass


class NoTarget(LookupError):
    """The current data has no entity of the class a scenario needs."""


@dataclass
class Experiment:
    scenario: Scenario
    target: Node
    data: Graph
    removed: list[Triple] = field(default_factory=list)
    added: list[Triple] = field(default_factory=list)


def _first(graph: EntityGraph, class_name: str) -> Node:
    nodes = sorted((n for n in graph.nodes.values() if n.class_name == class_name), key=lambda n: n.entity_id)
    if not nodes:
        raise NoTarget(class_name)
    return nodes[0]


def _copy(data: Graph) -> Graph:
    g = Graph()
    for prefix, ns in data.namespaces():
        g.bind(prefix, ns, override=True)
    for t in data:
        g.add(t)
    return g


def _remove(g: Graph, pattern: tuple[RdfNode | None, RdfNode | None, RdfNode | None], out: list[Triple]) -> None:
    for t in list(g.triples(pattern)):
        g.remove(t)
        out.append(t)


def _remove_owner(e: Experiment, graph: EntityGraph) -> None:
    s = node_iri(e.target)
    _remove(e.data, (s, REV.ownedBy, None), e.removed)
    _remove(e.data, (None, REV.owns, s), e.removed)


def _invalid_severity(e: Experiment, graph: EntityGraph) -> None:
    s = node_iri(e.target)
    _remove(e.data, (s, REV.severity, None), e.removed)
    t = (s, REV.severity, Literal("URGENT"))
    e.data.add(t)
    e.added.append(t)


def _affects_department(e: Experiment, graph: EntityGraph) -> None:
    t = (node_iri(e.target), REV.affects, node_iri(_first(graph, "Department")))
    e.data.add(t)
    e.added.append(t)


def _missing_label(e: Experiment, graph: EntityGraph) -> None:
    _remove(e.data, (node_iri(e.target), RDFS.label, None), e.removed)


CHANGES: dict[str, Callable[[Experiment, EntityGraph], None]] = {
    "remove_owner": _remove_owner,
    "invalid_severity": _invalid_severity,
    "affects_department": _affects_department,
    "missing_label": _missing_label,
}


def run_scenario(scenario_id: str, graph: EntityGraph, data: Graph) -> Experiment:
    """Apply a scenario to a copy of `data` (the RDF view of `graph`)."""
    scenario = SCENARIOS.get(scenario_id)
    if scenario is None:
        raise UnknownScenario(scenario_id)
    e = Experiment(scenario=scenario, target=_first(graph, scenario.target_class), data=_copy(data))
    CHANGES[scenario_id](e, graph)
    return e


def entity_triples(data: Graph, node: Node) -> list[Triple]:
    """Every triple in the RDF view whose subject or object is this entity, subject first."""
    s = node_iri(node)
    out = sorted(data.triples((s, None, None)), key=lambda t: (t[1] != RDF.type, str(t[1]), str(t[2])))
    out += sorted(data.triples((None, None, s)), key=lambda t: (str(t[1]), str(t[0])))
    return out


def subgraph_turtle(data: Graph, triples: list[Triple]) -> str:
    g = Graph()
    for prefix, ns in data.namespaces():
        if prefix in ("rev", "data", "rdfs", "rdf", "xsd"):
            g.bind(prefix, ns, override=True)
    for t in triples:
        g.add(t)
    return g.serialize(format="turtle").strip()


def term_text(data: Graph, term: RdfNode) -> str:
    """A compact, readable form: `prefix:rest` for IRIs in a bound namespace (rest may contain
    `/`, so this is for display, not Turtle), `<iri>` otherwise, and a quoted literal."""
    if isinstance(term, Literal):
        text = f'"{term}"'
        return text if term.datatype is None else f"{text}^^{term_text(data, term.datatype)}"
    if isinstance(term, URIRef):
        iri = str(term)
        best = max(
            ((p, str(ns)) for p, ns in data.namespaces() if p and iri.startswith(str(ns))),
            key=lambda x: len(x[1]),
            default=None,
        )
        return f"{best[0]}:{iri[len(best[1]) :]}" if best else f"<{iri}>"
    return str(term)
