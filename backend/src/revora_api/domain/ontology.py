"""Ontology model built from ontology/revora.ttl with rdflib.

This module reads the *asserted* class hierarchy and object properties and checks
them structurally. It doesn't run an OWL reasoner. Ancestors and descendants are
the transitive closure of asserted rdfs:subClassOf edges, and are labelled that way.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

from rdflib import OWL, RDF, RDFS, Graph, Literal, Namespace, URIRef

REV = Namespace("https://revora.dev/ontology#")


@dataclass
class OntologyClass:
    iri: str
    name: str
    label: str
    comment: str | None
    parents: list[str]
    source_table: str | None


@dataclass
class OntologyProperty:
    iri: str
    name: str
    label: str
    domain: str | None
    range: str | None
    inverse_of: str | None
    transitive: bool
    relationship_codes: list[str]


@dataclass
class Finding:
    code: str
    severity: str  # error | warning
    message: str
    subject: str | None = None


@dataclass
class Ontology:
    classes: dict[str, OntologyClass]
    properties: dict[str, OntologyProperty]
    findings: list[Finding] = field(default_factory=list)
    triple_count: int = 0
    rdf: Graph | None = field(default=None, repr=False, compare=False)  # parsed source, for SHACL

    # ---------------------------------------------------------------- hierarchy
    def children(self, name: str) -> list[str]:
        return sorted(c.name for c in self.classes.values() if name in c.parents)

    def ancestors(self, name: str) -> list[str]:
        """Asserted superclasses, nearest first. Cycle-safe."""
        out: list[str] = []
        frontier = list(self.classes[name].parents) if name in self.classes else []
        while frontier:
            nxt: list[str] = []
            for p in frontier:
                if p not in out and p != name:
                    out.append(p)
                    nxt.extend(self.classes[p].parents if p in self.classes else [])
            frontier = nxt
        return out

    def descendants(self, name: str) -> list[str]:
        out: list[str] = []
        frontier = self.children(name)
        while frontier:
            nxt: list[str] = []
            for c in frontier:
                if c not in out and c != name:
                    out.append(c)
                    nxt.extend(self.children(c))
            frontier = nxt
        return out

    def is_a(self, name: str, ancestor: str) -> bool:
        return name == ancestor or ancestor in self.ancestors(name)

    def roots(self) -> list[str]:
        return sorted(c.name for c in self.classes.values() if not c.parents)

    def property_for_code(self, code: str | None) -> OntologyProperty | None:
        if not code:
            return None
        key = code.strip().upper()
        for p in self.properties.values():
            if key in p.relationship_codes:
                return p
        return None

    @property
    def valid(self) -> bool:
        return not any(f.severity == "error" for f in self.findings)


def _local(iri: URIRef | str) -> str:
    s = str(iri)
    return s.split("#", 1)[1] if "#" in s else s.rsplit("/", 1)[-1]


def _text(g: Graph, s: URIRef, p: URIRef) -> str | None:
    for o in g.objects(s, p):
        if isinstance(o, Literal):
            return str(o)
    return None


def parse_ontology(text: str, *, fmt: str = "turtle") -> Ontology:
    g = Graph()
    g.parse(data=text, format=fmt)
    classes: dict[str, OntologyClass] = {}
    for s in sorted(set(g.subjects(RDF.type, OWL.Class)), key=str):
        if not isinstance(s, URIRef):
            continue
        name = _local(s)
        classes[name] = OntologyClass(
            iri=str(s),
            name=name,
            label=_text(g, s, RDFS.label) or name,
            comment=_text(g, s, RDFS.comment),
            parents=sorted(_local(o) for o in g.objects(s, RDFS.subClassOf) if isinstance(o, URIRef)),
            source_table=_text(g, s, REV.sourceTable),
        )
    props: dict[str, OntologyProperty] = {}
    for s in sorted(set(g.subjects(RDF.type, OWL.ObjectProperty)), key=str):
        if not isinstance(s, URIRef):
            continue
        name = _local(s)
        dom = next((o for o in g.objects(s, RDFS.domain) if isinstance(o, URIRef)), None)
        rng = next((o for o in g.objects(s, RDFS.range) if isinstance(o, URIRef)), None)
        inv = next((o for o in g.objects(s, OWL.inverseOf) if isinstance(o, URIRef)), None)
        props[name] = OntologyProperty(
            iri=str(s),
            name=name,
            label=_text(g, s, RDFS.label) or name,
            domain=_local(dom) if dom else None,
            range=_local(rng) if rng else None,
            inverse_of=_local(inv) if inv else None,
            transitive=(s, RDF.type, OWL.TransitiveProperty) in g,
            relationship_codes=sorted(str(o).strip().upper() for o in g.objects(s, REV.relationshipCode)),
        )
    onto = Ontology(classes=classes, properties=props, triple_count=len(g), rdf=g)
    onto.findings = validate(onto)
    return onto


def load_ontology(path: Path) -> Ontology:
    return parse_ontology(path.read_text(encoding="utf-8"))


def _find_cycles(classes: dict[str, OntologyClass]) -> list[list[str]]:
    cycles: list[list[str]] = []
    state: dict[str, int] = {}  # 0 unvisited, 1 on stack, 2 done
    stack: list[str] = []

    def visit(n: str) -> None:
        state[n] = 1
        stack.append(n)
        for p in classes[n].parents:
            if p not in classes:
                continue
            if state.get(p, 0) == 1:
                cycles.append([*stack[stack.index(p) :], p])
            elif state.get(p, 0) == 0:
                visit(p)
        stack.pop()
        state[n] = 2

    for n in sorted(classes):
        if state.get(n, 0) == 0:
            visit(n)
    return cycles


def validate(onto: Ontology) -> list[Finding]:
    out: list[Finding] = []
    for c in onto.classes.values():
        for p in c.parents:
            if p not in onto.classes:
                out.append(Finding("O001", "error", f"{c.name} declares unknown parent class {p}", c.name))
    for cyc in _find_cycles(onto.classes):
        out.append(Finding("O002", "error", "inheritance cycle: " + " → ".join(cyc), cyc[0]))
    seen_codes: dict[str, str] = {}
    for prop in onto.properties.values():
        for role, target in (("domain", prop.domain), ("range", prop.range)):
            if target is None:
                out.append(Finding("O010", "warning", f"property {prop.name} has no {role}", prop.name))
            elif target not in onto.classes:
                out.append(Finding("O011", "error", f"property {prop.name} {role} {target} is not a class", prop.name))
        if prop.inverse_of and prop.inverse_of not in onto.properties:
            out.append(
                Finding("O012", "error", f"property {prop.name} is inverse of unknown {prop.inverse_of}", prop.name)
            )
        for code in prop.relationship_codes:
            if code in seen_codes:
                out.append(
                    Finding(
                        "O013",
                        "error",
                        f"relationship code {code} maps to both {seen_codes[code]} and {prop.name}",
                        prop.name,
                    )
                )
            seen_codes[code] = prop.name
    if not onto.classes:
        out.append(Finding("O000", "error", "ontology declares no classes"))
    return out
