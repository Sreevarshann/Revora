"""Ontology model built from ontology/revora.ttl with rdflib.

This module reads the *asserted* axioms (class hierarchy, object properties, inverses,
transitivity, disjointness) and checks them structurally. Ancestors and descendants are the
transitive closure of asserted rdfs:subClassOf edges. Inference over data lives in
`reasoner.py`, so structural validation and logical inference stay separate.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

from rdflib import OWL, RDF, RDFS, XSD, Graph, Literal, Namespace, URIRef
from rdflib.collection import Collection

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
    inferred_only: bool = False  # rev:inferredOnly: produced by the reasoner, never by a source table
    # rev:inverseRelationshipCode: a row `X <code> Y` asserts `Y <this property> X` (e.g. SUPPORTS for runsOn).
    inverse_codes: list[str] = field(default_factory=list)


@dataclass
class OntologyDatatypeProperty:
    """An owl:DatatypeProperty: a literal-valued attribute such as rev:severity."""

    iri: str
    name: str
    label: str
    comment: str | None
    domain: str | None
    range: str | None  # prefixed XSD datatype, e.g. "xsd:string"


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
    disjoint: list[tuple[str, str]] = field(default_factory=list)  # unordered pairs, sorted
    version: str | None = None
    version_iri: str | None = None
    datatype_properties: dict[str, OntologyDatatypeProperty] = field(default_factory=dict)

    def disjoint_with(self, a: str, b: str) -> bool:
        """True if a and b (or any of their asserted superclasses) are declared disjoint."""
        aa = {a, *self.ancestors(a)}
        bb = {b, *self.ancestors(b)}
        return any((x, y) in self._disjoint_set for x in aa for y in bb)

    @property
    def _disjoint_set(self) -> set[tuple[str, str]]:
        return {(x, y) for x, y in self.disjoint} | {(y, x) for x, y in self.disjoint}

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

    def inverse_property_for_code(self, code: str | None) -> OntologyProperty | None:
        """The property a code asserts in the opposite direction (rev:inverseRelationshipCode)."""
        if not code:
            return None
        key = code.strip().upper()
        return next((p for p in self.properties.values() if key in p.inverse_codes), None)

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
            inferred_only=any(str(o).lower() == "true" for o in g.objects(s, REV.inferredOnly)),
            inverse_codes=sorted(str(o).strip().upper() for o in g.objects(s, REV.inverseRelationshipCode)),
        )
    attrs: dict[str, OntologyDatatypeProperty] = {}
    for s in sorted(set(g.subjects(RDF.type, OWL.DatatypeProperty)), key=str):
        if not isinstance(s, URIRef):
            continue
        dom = next((o for o in g.objects(s, RDFS.domain) if isinstance(o, URIRef)), None)
        rng = next((o for o in g.objects(s, RDFS.range) if isinstance(o, URIRef)), None)
        attrs[_local(s)] = OntologyDatatypeProperty(
            iri=str(s),
            name=_local(s),
            label=_text(g, s, RDFS.label) or _local(s),
            comment=_text(g, s, RDFS.comment),
            domain=_local(dom) if dom else None,
            range=f"xsd:{_local(rng)}" if rng and str(rng).startswith(str(XSD)) else (str(rng) if rng else None),
        )
    pairs: set[tuple[str, str]] = set()
    for a, b in g.subject_objects(OWL.disjointWith):
        if isinstance(a, URIRef) and isinstance(b, URIRef):
            pairs.add(tuple(sorted((_local(a), _local(b)))))  # type: ignore[arg-type]
    for node in g.subjects(RDF.type, OWL.AllDisjointClasses):
        for lst in g.objects(node, OWL.members):
            members = [_local(m) for m in Collection(g, lst) if isinstance(m, URIRef)]
            for i, x in enumerate(members):
                for y in members[i + 1 :]:
                    pairs.add(tuple(sorted((x, y))))  # type: ignore[arg-type]
    head = next(iter(g.subjects(RDF.type, OWL.Ontology)), None)
    version = _text(g, head, OWL.versionInfo) if isinstance(head, URIRef) else None
    viri = next((str(o) for o in g.objects(head, OWL.versionIRI)), None) if head is not None else None
    onto = Ontology(
        classes=classes,
        properties=props,
        triple_count=len(g),
        rdf=g,
        disjoint=sorted(pairs),
        version=version,
        version_iri=viri,
        datatype_properties=attrs,
    )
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
        for code in [*prop.relationship_codes, *prop.inverse_codes]:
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
    for attr in onto.datatype_properties.values():
        if attr.domain is not None and attr.domain not in onto.classes:
            out.append(Finding("O011", "error", f"property {attr.name} domain {attr.domain} is not a class", attr.name))
        if attr.name in onto.properties:
            out.append(Finding("O019", "error", f"{attr.name} is both an object and a datatype property", attr.name))
    for prop in onto.properties.values():
        inv = onto.properties.get(prop.inverse_of or "")
        if inv and (inv.domain, inv.range) != (prop.range, prop.domain):
            out.append(
                Finding(
                    "O014",
                    "error",
                    f"{prop.name} ({prop.domain}→{prop.range}) is declared inverse of {inv.name} "
                    f"({inv.domain}→{inv.range}); an inverse must swap domain and range",
                    prop.name,
                )
            )
        if prop.transitive and prop.domain != prop.range:
            out.append(
                Finding(
                    "O015",
                    "error",
                    f"transitive property {prop.name} has domain {prop.domain} but range {prop.range}; "
                    "chaining it would type entities wrongly",
                    prop.name,
                )
            )
    for a, b in onto.disjoint:
        for x, y in ((a, b), (b, a)):
            if x in onto.classes and y in onto.ancestors(x):
                out.append(Finding("O016", "error", f"{x} is a subclass of {y} but declared disjoint with it", x))
        for named in (a, b):
            if named not in onto.classes:
                out.append(Finding("O017", "error", f"disjointness axiom names unknown class {named}", named))
    for c in onto.classes.values():
        if not c.iri.startswith(str(REV)):
            out.append(Finding("O018", "warning", f"class {c.name} is outside the Revora namespace ({c.iri})", c.name))
    if not onto.classes:
        out.append(Finding("O000", "error", "ontology declares no classes"))
    return out
