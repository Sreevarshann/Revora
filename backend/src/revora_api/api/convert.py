"""Domain → response-model conversion helpers."""

from __future__ import annotations

from typing import Any

from ..domain.graph import Edge, EntityGraph, Node
from ..schemas import EdgeOut, EvidenceOut, Finding, NodeOut, Provenance
from ..services.graph_service import BuiltGraph


def node_out(g: EntityGraph, n: Node, hops: int | None = None, via: list[str] | None = None) -> NodeOut:
    return NodeOut(
        id=n.id,
        class_name=n.class_name,
        entity_id=n.entity_id,
        label=n.label,
        ancestors=g.ontology.ancestors(n.class_name),
        attributes=n.attributes,
        source_table=n.source_table,
        degree=len(g.out.get(n.id, [])) + len(g.inc.get(n.id, [])),
        hops=hops,
        via=via,
    )


def edge_out(e: Edge) -> EdgeOut:
    return EdgeOut(
        id=e.id,
        source=e.source,
        target=e.target,
        relationship=e.relationship,
        property=e.property,
        label=e.label,
        evidence=[EvidenceOut(**ev.__dict__) for ev in e.evidence],
        conforms=e.conforms,
    )


def prov(b: BuiltGraph) -> Provenance:
    return Provenance(**b.provenance.as_dict())


def findings(items: list[Any]) -> list[Finding]:
    return [Finding(code=f.code, severity=f.severity, message=f.message, subject=f.subject) for f in items]
