from __future__ import annotations

from collections import Counter

from fastapi import APIRouter, Depends, Query
from fastapi.responses import PlainTextResponse
from pyshacl import __version__ as PYSHACL_VERSION

from ..auth.model import Role
from ..auth.policy import require
from ..deps import AppContext, ctx
from ..domain.reasoner import RULES, TYPE, Fact
from ..errors import ApiError, NotFound
from ..ratelimit import expensive
from ..schemas import (
    BridgeClassOut,
    BridgeOut,
    InconsistencyOut,
    InferenceOut,
    InferencesOut,
    OntologyClassOut,
    OntologyOut,
    OntologyPropertyOut,
    RelationshipTypeOut,
    RelationshipTypesOut,
    ShaclReportOut,
    ShaclResultOut,
)
from ..services.bridge import build_bridge
from .convert import findings, prov

router = APIRouter(prefix="/api/v1/ontology", tags=["ontology"], dependencies=[Depends(require(Role.VIEWER))])

REASONING = (
    "Asserted rdfs:subClassOf hierarchy parsed from ontology/revora.ttl with rdflib. Ancestors and "
    "descendants are the transitive closure of asserted edges. No OWL reasoner is run."
)


def _classes(c: AppContext, counts: Counter[str] | None) -> list[OntologyClassOut]:
    o = c.ontology
    out = []
    for name in sorted(o.classes):
        k = o.classes[name]
        desc = o.descendants(name)
        out.append(
            OntologyClassOut(
                name=name,
                iri=k.iri,
                label=k.label,
                comment=k.comment,
                parents=k.parents,
                children=o.children(name),
                ancestors=o.ancestors(name),
                descendants=desc,
                source_table=k.source_table,
                direct_instances=counts.get(name, 0) if counts is not None else None,
                total_instances=(counts.get(name, 0) + sum(counts.get(d, 0) for d in desc))
                if counts is not None
                else None,
            )
        )
    return out


@router.get("", response_model=OntologyOut, summary="Ontology classes, properties and validation")
def ontology(
    include_counts: bool = Query(True, description="Add live instance counts from the data source"),
    c: AppContext = Depends(ctx),
) -> OntologyOut:
    counts: Counter[str] | None = None
    provenance = None
    if include_counts:
        try:
            built = c.graphs.get()
            counts = Counter(n.class_name for n in built.graph.nodes.values())
            provenance = prov(built)
        except ApiError:
            counts = None  # ontology is served from Git even when the data source is down
    o = c.ontology
    return OntologyOut(
        classes=_classes(c, counts),
        properties=[OntologyPropertyOut(**p.__dict__) for p in o.properties.values()],
        roots=o.roots(),
        triple_count=o.triple_count,
        findings=findings(o.findings),
        reasoning=REASONING,
        instance_counts_provenance=provenance,
    )


@router.get("/classes", response_model=list[OntologyClassOut])
def classes(c: AppContext = Depends(ctx)) -> list[OntologyClassOut]:
    try:
        counts: Counter[str] | None = Counter(n.class_name for n in c.graphs.get().graph.nodes.values())
    except ApiError:
        counts = None
    return _classes(c, counts)


@router.get("/classes/{name}", response_model=OntologyClassOut)
def one_class(name: str, c: AppContext = Depends(ctx)) -> OntologyClassOut:
    for k in classes(c):
        if k.name.lower() == name.lower():
            return k
    raise NotFound("Ontology class not found.", details={"name": name})


@router.get(
    "/relationships",
    response_model=RelationshipTypesOut,
    summary="Relationship types present in the data, mapped to ontology properties",
)
def relationships(c: AppContext = Depends(ctx)) -> RelationshipTypesOut:
    built = c.graphs.get()
    g = built.graph
    agg: dict[str, RelationshipTypeOut] = {}
    for e in g.edges.values():
        key = e.property or e.relationship
        r = agg.get(key)
        if r is None:
            r = agg[key] = RelationshipTypeOut(
                relationship=e.relationship,
                property=e.property,
                label=e.label,
                count=0,
                conforming=0,
                nonconforming=0,
                evidence_kinds=[],
                endpoint_classes=[],
            )
        r.count += 1
        r.conforming += e.conforms is True
        r.nonconforming += e.conforms is False
        r.evidence_kinds = sorted(set(r.evidence_kinds) | {ev.kind for ev in e.evidence})
        pair = f"{g.nodes[e.source].class_name} → {g.nodes[e.target].class_name}"
        if pair not in r.endpoint_classes:
            r.endpoint_classes.append(pair)
    return RelationshipTypesOut(relationship_types=sorted(agg.values(), key=lambda r: -r.count), provenance=prov(built))


@router.get("/turtle", response_class=PlainTextResponse, summary="The ontology source (Turtle)")
def turtle(c: AppContext = Depends(ctx)) -> PlainTextResponse:
    return PlainTextResponse(c.settings.ontology_path.read_text(encoding="utf-8"), media_type="text/turtle")


SHACL_METHOD = (
    "Entities and mapped relationship edges are converted to RDF and validated against ontology/shapes.ttl with "
    "pySHACL (inference: none). The ontology's asserted rdfs:subClassOf triples are supplied so sh:class and "
    "sh:targetClass follow SHACL's definition of an instance. Unmapped relationship codes are not converted."
)


@router.get(
    "/shacl",
    dependencies=[Depends(expensive)],
    response_model=ShaclReportOut,
    summary="SHACL validation of the entity graph",
)
def shacl(c: AppContext = Depends(ctx)) -> ShaclReportOut:
    built = c.graphs.get()
    report = c.shacl.report(built)
    return ShaclReportOut(
        conforms=report.conforms,
        violations=report.violations,
        warnings=report.warnings,
        results=[ShaclResultOut(**r.__dict__) for r in report.results],
        total_results=report.total_results,
        truncated=report.truncated,
        focus_nodes=report.focus_nodes,
        data_triples=report.data_triples,
        node_shapes=report.shapes,
        shapes_source="ontology/shapes.ttl",
        engine=f"pySHACL {PYSHACL_VERSION}",
        method=SHACL_METHOD,
        provenance=prov(built),
    )


@router.get("/shapes", response_class=PlainTextResponse, summary="The SHACL shapes source (Turtle)")
def shapes(c: AppContext = Depends(ctx)) -> PlainTextResponse:
    return PlainTextResponse(c.settings.shapes_path.read_text(encoding="utf-8"), media_type="text/turtle")


BRIDGE_METHOD = (
    "ontology/mappings.r2rml.ttl (W3C R2RML) is parsed and checked against the ontology (classes, properties, "
    "domain and range through IRI templates), the data contract (each column verified, candidate or unknown) and "
    "the relationship vocabulary (SQL code filters must equal rev:relationshipCode). Ossie datasets are joined by "
    "source table; a field links to a predicate when its expression is a bare mapped column. Read from Git only."
)


@router.get("/bridge", response_model=BridgeOut, summary="Ontology ↔ R2RML columns ↔ Ossie fields")
def bridge(c: AppContext = Depends(ctx)) -> BridgeOut:
    report = c.mapping.report()
    entries = [e for e in c.library.git_entries() if e.origin == "git"]
    counts: dict[str, int] = {"verified": 0, "candidate": 0, "unknown": 0}
    for status in {(u.table, u.column): u.status for u in report.columns}.values():
        counts[status] = counts.get(status, 0) + 1
    return BridgeOut(
        conforms=report.conforms,
        mapping_source="ontology/mappings.r2rml.ttl",
        triples_maps=len(report.maps),
        columns=counts,
        classes=[BridgeClassOut.model_validate(k) for k in build_bridge(c.ontology, report, entries)],
        findings=findings(report.findings),
        method=BRIDGE_METHOD,
    )


@router.get("/mappings", response_class=PlainTextResponse, summary="The R2RML mapping source (Turtle)")
def mappings(c: AppContext = Depends(ctx)) -> PlainTextResponse:
    return PlainTextResponse(c.settings.mappings_path.read_text(encoding="utf-8"), media_type="text/turtle")


REASONING_PROFILE = (
    "Bounded forward chaining with OWL 2 RL/RDF rules cax-sco, prp-dom, prp-rng, prp-inv1, prp-inv2, prp-trp, "
    "plus the cax-dw consistency check. No cardinality, property chains, equality or existential reasoning: "
    "this is not OWL 2 DL. Inferred facts are never merged into the asserted graph."
)


def _matches(f: Fact, entity: str | None) -> bool:
    return entity is None or f[0] == entity or (f[1] != TYPE and f[2] == entity)


@router.get(
    "/inferences",
    dependencies=[Depends(expensive)],
    response_model=InferencesOut,
    summary="Facts inferred from the ontology axioms, each with its rule and proof",
)
def inferences(
    entity: str | None = Query(None, max_length=200, description="Only inferences about this entity id"),
    rule: str | None = Query(None, description="Only this rule id"),
    include_types: bool = Query(True, description="Include inferred class memberships"),
    limit: int = Query(100, ge=1, le=500),
    c: AppContext = Depends(ctx),
) -> InferencesOut:
    built = c.graphs.get()
    if entity is not None and entity not in built.graph.nodes:
        raise NotFound("Entity not found.", details={"id": entity})
    if rule is not None and rule not in RULES:
        raise NotFound("Unknown rule.", details={"rule": rule, "known": sorted(RULES)})
    r = c.reasoner.result(built)
    matching = [
        (f, d)
        for f, d in sorted(r.inferred.items())
        if _matches(f, entity) and (rule is None or d.rule == rule) and (include_types or f[1] != TYPE)
    ]
    items = [
        InferenceOut(
            subject=f[0],
            predicate=f[1],
            object=f[2],
            rule=d.rule,
            rule_description=RULES[d.rule],
            premises=[list(p) for p in d.premises],
            asserted_basis=[list(x) for x in r.asserted_leaves(f)],
            explanation=r.explain(f),
        )
        for f, d in matching[:limit]
    ]
    issues = [
        InconsistencyOut(
            rule=i.rule,
            subject=i.subject,
            classes=list(i.classes),
            message=f"{i.subject} is inferred to be both {i.classes[0]} and {i.classes[1]}, which are disjoint.",
            explanation=[r.explain(p) for p in i.premises],
        )
        for i in r.inconsistencies
        if entity is None or i.subject == entity
    ]
    return InferencesOut(
        profile=REASONING_PROFILE,
        rules=RULES,
        asserted_facts=len(r.asserted),
        inferred_facts=len(r.inferred),
        schema_axioms_used=len(r.schema),
        by_rule=dict(sorted(Counter(d.rule for d in r.inferred.values()).items())),
        inconsistencies=issues,
        complete=r.complete,
        stopped_by=r.stopped_by,
        rounds=r.rounds,
        duration_ms=r.duration_ms,
        limits=r.limits,
        entity=entity,
        total_matching=len(matching),
        items=items,
        truncated=len(matching) > limit,
        provenance=prov(built),
    )
