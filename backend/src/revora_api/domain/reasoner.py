"""Bounded forward-chaining reasoner over the entity graph.

Profile: a named subset of the OWL 2 RL/RDF rules (W3C OWL 2 Profiles, section 4.3). The rule
ids below are the specification's:

    cax-sco   type(x, C), C ⊑ D                    ⇒ type(x, D)
    prp-dom   p(x, y), domain(p) = D               ⇒ type(x, D)
    prp-rng   p(x, y), range(p) = R                ⇒ type(y, R)
    prp-inv1  p(x, y), p inverseOf q               ⇒ q(y, x)
    prp-inv2  p(x, y), q inverseOf p               ⇒ q(y, x)
    prp-trp   p transitive, p(x, y), p(y, z)       ⇒ p(x, z)
    cax-dw    type(x, C1), type(x, C2), C1 disjointWith C2  ⇒ inconsistency (reported, nothing derived)

Nothing else is implemented: no cardinality, no property chains, no equality (owl:sameAs),
no existential restrictions. That is not OWL 2 DL reasoning and must not be described as such.

Asserted and inferred facts are kept in separate collections. Every inferred fact records the
rule and the exact premises it came from, so an explanation can always be traced back to
asserted rows. Work is bounded by a fact budget, a round limit and a wall-clock deadline;
hitting any bound marks the result `complete=False` rather than returning a silent partial
answer.
"""

from __future__ import annotations

import time
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Literal

from .graph import EntityGraph
from .ontology import Ontology

TYPE = "rdf:type"
Fact = tuple[str, str, str]  # (subject node id, predicate, object): predicate is TYPE or a property name

RULES: dict[str, str] = {
    "cax-sco": "Members of a class are members of its superclasses.",
    "prp-dom": "Whatever a property starts from is a member of the property's domain.",
    "prp-rng": "Whatever a property points to is a member of the property's range.",
    "prp-inv1": "A relationship implies its declared inverse in the other direction.",
    "prp-inv2": "A relationship implies the property declared inverse of it, in the other direction.",
    "prp-trp": "A transitive property chains: x→y and y→z give x→z.",
    "cax-dw": "An entity cannot belong to two classes declared disjoint (consistency check).",
}


@dataclass(frozen=True)
class Derivation:
    rule: str  # "asserted" or a rule id
    premises: tuple[Fact, ...] = ()
    source: str | None = None  # evidence for asserted facts (table / edge id)


@dataclass
class Inconsistency:
    rule: Literal["cax-dw"]
    subject: str
    classes: tuple[str, str]
    premises: tuple[Fact, Fact]


@dataclass
class ReasoningResult:
    asserted: dict[Fact, Derivation]  # data facts read from the source rows
    inferred: dict[Fact, Derivation]
    schema: dict[Fact, Derivation]  # ontology axioms used as rule premises (C rdfs:subClassOf D)
    inconsistencies: list[Inconsistency]
    rounds: int
    complete: bool
    stopped_by: str | None
    duration_ms: float
    limits: dict[str, float] = field(default_factory=dict)

    def derivation(self, fact: Fact) -> Derivation | None:
        return self.asserted.get(fact) or self.inferred.get(fact) or self.schema.get(fact)

    def explain(self, fact: Fact, max_depth: int = 12) -> dict[str, object]:
        """Proof tree down to asserted facts. Depth-bounded; shared sub-proofs are repeated."""
        d = self.derivation(fact)
        node: dict[str, object] = {"fact": list(fact), "rule": d.rule if d else "unknown"}
        if d is None:
            return node
        if d.source:
            node["source"] = d.source
        if d.premises and max_depth > 0:
            node["premises"] = [self.explain(p, max_depth - 1) for p in d.premises]
        elif d.premises:
            node["truncated"] = True
        return node

    def asserted_leaves(self, fact: Fact, limit: int = 50) -> list[Fact]:
        out: list[Fact] = []
        stack, seen = [fact], set()
        while stack and len(out) < limit:
            f = stack.pop()
            if f in seen:
                continue
            seen.add(f)
            d = self.derivation(f)
            if d is None:
                continue
            if d.rule == "asserted":
                out.append(f)
            else:
                stack.extend(d.premises)
        return out


def asserted_facts(graph: EntityGraph) -> dict[Fact, Derivation]:
    facts: dict[Fact, Derivation] = {}
    for n in graph.nodes.values():
        facts[(n.id, TYPE, n.class_name)] = Derivation("asserted", source=n.source_table)
    for e in graph.edges.values():
        if e.property is None:
            continue  # unmapped codes are reported elsewhere, never guessed into the ontology
        ev = ", ".join(sorted({x.source for x in e.evidence})) or None
        facts.setdefault((e.source, e.property, e.target), Derivation("asserted", source=ev or e.id))
    return facts


def reason(
    onto: Ontology,
    graph: EntityGraph,
    *,
    max_facts: int = 50_000,
    max_rounds: int = 32,
    deadline_seconds: float = 2.0,
) -> ReasoningResult:
    started = time.perf_counter()
    asserted = asserted_facts(graph)
    inferred: dict[Fact, Derivation] = {}

    parents = {c.name: list(c.parents) for c in onto.classes.values()}
    props = onto.properties
    inverse: dict[str, list[tuple[str, str]]] = defaultdict(list)  # p -> [(q, rule)]
    for prop in props.values():
        if prop.inverse_of and prop.inverse_of in props:
            inverse[prop.name].append((prop.inverse_of, "prp-inv1"))
            inverse[prop.inverse_of].append((prop.name, "prp-inv2"))

    def known(f: Fact) -> bool:
        return f in asserted or f in inferred

    # Indexes over everything known so far, extended as facts are added.
    by_pred_subj: dict[tuple[str, str], set[str]] = defaultdict(set)
    by_pred_obj: dict[tuple[str, str], set[str]] = defaultdict(set)
    types: dict[str, set[str]] = defaultdict(set)

    def index(f: Fact) -> None:
        s, p, o = f
        if p == TYPE:
            types[s].add(o)
        else:
            by_pred_subj[(p, s)].add(o)
            by_pred_obj[(p, o)].add(s)

    for f in asserted:
        index(f)

    new: list[tuple[Fact, Derivation]] = []  # candidates produced in the current round

    def emit(f: Fact, rule: str, *premises: Fact) -> None:
        if not known(f):
            new.append((f, Derivation(rule, premises)))

    delta: list[Fact] = list(asserted)
    rounds = 0
    stopped_by: str | None = None
    while delta:
        if rounds >= max_rounds:
            stopped_by = "max_rounds"
            break
        rounds += 1
        new.clear()
        for f in delta:
            s, p, o = f
            if p == TYPE:
                for sup in parents.get(o, []):
                    emit((s, TYPE, sup), "cax-sco", f, (o, "rdfs:subClassOf", sup))
                continue
            spec = props.get(p)
            if spec is None:
                continue
            if spec.domain:
                emit((s, TYPE, spec.domain), "prp-dom", f)
            if spec.range:
                emit((o, TYPE, spec.range), "prp-rng", f)
            for q, rule in inverse.get(p, []):
                emit((o, q, s), rule, f)
            if spec.transitive:
                # f as the first link, then as the second link
                for z in list(by_pred_subj.get((p, o), ())):
                    if z != s:
                        emit((s, p, z), "prp-trp", f, (o, p, z))
                for x in list(by_pred_obj.get((p, s), ())):
                    if x != o:
                        emit((x, p, o), "prp-trp", (x, p, s), f)

        delta = []
        for fact, d in new:
            if known(fact):
                continue
            if len(inferred) >= max_facts:  # budget on derived facts; asserted ones are bounded upstream
                stopped_by = "max_facts"
                break
            inferred[fact] = d
            index(fact)
            delta.append(fact)
        if stopped_by:
            break
        if time.perf_counter() - started > deadline_seconds:
            stopped_by = "deadline"
            break

    disjoint = set(onto.disjoint)
    inconsistencies: list[Inconsistency] = []
    for subject, cls in sorted(types.items()):
        ordered = sorted(cls)
        for i, a in enumerate(ordered):
            for b in ordered[i + 1 :]:
                if (a, b) in disjoint or (b, a) in disjoint:
                    inconsistencies.append(
                        Inconsistency("cax-dw", subject, (a, b), ((subject, TYPE, a), (subject, TYPE, b)))
                    )

    # Schema axioms used as premises are kept apart from data, so explanations bottom out cleanly.
    schema: dict[Fact, Derivation] = {}
    for d in inferred.values():
        for prem in d.premises:
            if prem[1] == "rdfs:subClassOf":
                schema[prem] = Derivation("asserted", source="ontology/revora.ttl")

    return ReasoningResult(
        asserted=asserted,
        inferred=inferred,
        schema=schema,
        inconsistencies=inconsistencies,
        rounds=rounds,
        complete=stopped_by is None,
        stopped_by=stopped_by,
        duration_ms=round((time.perf_counter() - started) * 1000, 2),
        limits={"max_facts": max_facts, "max_rounds": max_rounds, "deadline_seconds": deadline_seconds},
    )
