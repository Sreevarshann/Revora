"""SHACL validation of the entity graph with pySHACL.

The entity graph is converted to RDF, with one IRI per entity:
- rdf:type is the entity's ontology class;
- rev:entityId and rdfs:label are the id and label;
- incidents also get rev:severity, rev:status and rev:openedAt;
- one triple per edge that maps to an ontology property. Unmapped relationship codes are
  already reported as G003 and are not guessed into RDF.

The data is validated against `ontology/shapes.ttl` with inference "none". The ontology
graph is passed as `ont_graph`, so its asserted rdfs:subClassOf triples let sh:targetClass
and sh:class follow the SHACL definition of an instance. No OWL reasoning happens.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from typing import Any
from urllib.parse import quote

from pyshacl import validate as shacl_validate
from rdflib import RDF, RDFS, XSD, BNode, Graph, Literal, Namespace, URIRef
from rdflib.collection import Collection
from rdflib.term import Node as RdfNode

from .graph import EntityGraph, Node
from .ontology import Finding, Ontology

REV = Namespace("https://revora.dev/ontology#")
DATA = Namespace("https://revora.dev/data/")
SH = Namespace("http://www.w3.org/ns/shacl#")

INCIDENT_FIELDS = {"SEVERITY": "severity", "STATUS": "status", "OPENED_AT": "openedAt"}
# Predicates `to_rdf` emits besides rdf:type and the ontology's mapped object properties.
DATA_PREDICATES = frozenset({RDFS.label, REV.entityId, *(REV[p] for p in INCIDENT_FIELDS.values())})
# SHACL-SPARQL and SHACL-AF features run arbitrary queries or rules; the shapes file may not use them.
FORBIDDEN_SHAPE_TERMS = frozenset(
    {SH.sparql, SH.select, SH.ask, SH.rule, SH.SPARQLTarget, SH.SPARQLConstraint, SH.SPARQLRule, SH.target}
)
PATH_KEYS = (SH.inversePath, SH.zeroOrMorePath, SH.oneOrMorePath, SH.zeroOrOnePath)


@dataclass
class ShaclResult:
    node_id: str | None
    focus_node: str
    path: str | None
    message: str
    severity: str  # violation | warning | info
    shape: str | None
    constraint: str | None
    value: str | None


@dataclass
class ShaclReport:
    conforms: bool
    results: list[ShaclResult] = field(default_factory=list)
    focus_nodes: int = 0
    data_triples: int = 0
    shapes: int = 0
    violations: int = 0
    warnings: int = 0
    total_results: int = 0
    truncated: bool = False


class GraphTooLarge(Exception):  # noqa: N818 - a condition, not an error class hierarchy
    def __init__(self, triples: int, limit: int) -> None:
        super().__init__(f"{triples} data triples exceed the SHACL limit of {limit}")
        self.triples, self.limit = triples, limit


def node_iri(node: Node) -> URIRef:
    return DATA[f"{quote(node.class_name, safe='')}/{quote(node.entity_id, safe='')}"]


def _timestamp(value: Any) -> Literal:
    text = str(value).strip()
    try:
        parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return Literal(text)  # left as a plain string, so the shape reports it
    return Literal(parsed.isoformat(), datatype=XSD.dateTime)


def to_rdf(graph: EntityGraph) -> tuple[Graph, dict[str, str]]:
    """RDF view of the entity graph and a map from entity IRI to graph node id."""
    g = Graph()
    g.bind("rev", REV)
    g.bind("data", DATA)
    ids: dict[str, str] = {}
    for n in graph.nodes.values():
        s = node_iri(n)
        ids[str(s)] = n.id
        g.add((s, RDF.type, REV[n.class_name]))
        g.add((s, REV.entityId, Literal(n.entity_id)))
        g.add((s, RDFS.label, Literal(n.label)))
        if n.class_name == "Incident":
            attrs = {k.upper(): v for k, v in n.attributes.items()}
            for col, prop in INCIDENT_FIELDS.items():
                v = attrs.get(col)
                if v is None or str(v).strip() == "":
                    continue
                g.add((s, REV[prop], _timestamp(v) if prop == "openedAt" else Literal(str(v))))
    for e in graph.edges.values():
        if e.property is None:
            continue
        g.add((node_iri(graph.nodes[e.source]), REV[e.property], node_iri(graph.nodes[e.target])))
    return g, ids


def _short(term: RdfNode | None) -> str | None:
    if term is None:
        return None
    text = str(term)
    for ns, prefix in ((REV, "rev:"), (SH, "sh:"), (RDFS, "rdfs:"), ("https://revora.dev/shapes#", "rsh:")):
        if text.startswith(str(ns)):
            return prefix + text[len(str(ns)) :]
    return text


def path_text(g: Graph, path: RdfNode | None) -> str | None:
    """Readable SHACL property path: `rev:ownedBy | ^rev:owns`."""
    if path is None:
        return None
    if isinstance(path, URIRef):
        return _short(path)
    inverse = g.value(path, SH.inversePath)
    if inverse is not None:
        return "^" + (path_text(g, inverse) or "?")
    alternatives = g.value(path, SH.alternativePath)
    if isinstance(alternatives, BNode):
        return " | ".join(path_text(g, p) or "?" for p in Collection(g, alternatives))
    return str(path)


def path_predicates(g: Graph, path: RdfNode | None, depth: int = 0) -> list[RdfNode]:
    """Every predicate IRI a (possibly complex) SHACL property path uses."""
    if path is None or depth > 16:
        return []
    if isinstance(path, URIRef):
        return [path]
    out: list[RdfNode] = []
    for key in PATH_KEYS:
        out += path_predicates(g, g.value(path, key), depth + 1)
    alternatives = g.value(path, SH.alternativePath)
    if isinstance(alternatives, BNode):
        for p in Collection(g, alternatives):
            out += path_predicates(g, p, depth + 1)
    elif (path, RDF.first, None) in g:  # sequence path
        for p in Collection(g, path):
            out += path_predicates(g, p, depth + 1)
    return out


def lint_shapes(shapes: Graph, onto: Ontology) -> list[Finding]:
    """Static checks: shapes may only name ontology classes and predicates the RDF view produces,
    and may not use SPARQL-based constraints, targets or rules."""
    out: list[Finding] = []
    known_props = {REV[name] for name in onto.properties}
    node_shapes = set(shapes.subjects(RDF.type, SH.NodeShape))
    if not node_shapes:
        out.append(Finding("S004", "error", "the shapes file declares no sh:NodeShape"))
    for pred in (SH.targetClass, SH["class"]):
        for shape, cls in shapes.subject_objects(pred):
            name = str(cls).removeprefix(str(REV))
            if not str(cls).startswith(str(REV)) or name not in onto.classes:
                out.append(Finding("S001", "error", f"{_short(shape)} names unknown class {cls}", str(cls)))
    for shape, path in shapes.subject_objects(SH.path):
        for used in path_predicates(shapes, path):
            if used not in known_props and used not in DATA_PREDICATES:
                msg = f"{_short(shape)} uses path {used}, which the RDF view never produces"
                out.append(Finding("S002", "error", msg, str(used)))
    for s, p, o in shapes:
        bad = next((t for t in (p, o) if t in FORBIDDEN_SHAPE_TERMS), None)
        if bad is not None:
            out.append(Finding("S003", "error", f"{_short(s)} uses {_short(bad)}; SPARQL-based features are disabled"))
    return out


def validate_entity_graph(
    graph: EntityGraph,
    shapes: Graph,
    ontology_rdf: Graph,
    *,
    max_triples: int | None = None,
    max_results: int | None = None,
) -> ShaclReport:
    data, ids = to_rdf(graph)
    return validate_rdf(
        data, ids, shapes, ontology_rdf, focus_nodes=len(graph.nodes), max_triples=max_triples, max_results=max_results
    )


def validate_rdf(
    data: Graph,
    ids: dict[str, str],
    shapes: Graph,
    ontology_rdf: Graph,
    *,
    focus_nodes: int,
    max_triples: int | None = None,
    max_results: int | None = None,
) -> ShaclReport:
    """Validate an RDF view (from `to_rdf`, possibly changed by a SHACL Lab scenario)."""
    if max_triples is not None and len(data) > max_triples:
        raise GraphTooLarge(len(data), max_triples)
    conforms, results_graph, _text = shacl_validate(
        data,
        shacl_graph=shapes,
        ont_graph=ontology_rdf,
        inference="none",
        allow_warnings=True,
        advanced=False,
    )
    assert isinstance(results_graph, Graph)
    results: list[ShaclResult] = []
    for r in results_graph.subjects(RDF.type, SH.ValidationResult):
        focus = results_graph.value(r, SH.focusNode)
        severity = _short(results_graph.value(r, SH.resultSeverity)) or "sh:Violation"
        results.append(
            ShaclResult(
                node_id=ids.get(str(focus)),
                focus_node=str(focus),
                path=path_text(results_graph, results_graph.value(r, SH.resultPath)),
                message=str(results_graph.value(r, SH.resultMessage) or "Constraint not satisfied."),
                severity=severity.removeprefix("sh:").lower(),
                shape=_short(results_graph.value(r, SH.sourceShape)),
                constraint=_short(results_graph.value(r, SH.sourceConstraintComponent)),
                value=None if (v := results_graph.value(r, SH.value)) is None else str(v),
            )
        )
    order = {"violation": 0, "warning": 1, "info": 2}
    results.sort(key=lambda x: (order.get(x.severity, 3), x.node_id or x.focus_node, x.shape or ""))
    total = len(results)
    return ShaclReport(
        conforms=bool(conforms),
        results=results if max_results is None else results[:max_results],
        violations=sum(r.severity == "violation" for r in results),
        warnings=sum(r.severity == "warning" for r in results),
        total_results=total,
        truncated=max_results is not None and total > max_results,
        focus_nodes=focus_nodes,
        data_triples=len(data),
        shapes=len(set(shapes.subjects(RDF.type, SH.NodeShape))),
    )
