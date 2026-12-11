from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, Query

from ..auth.model import Role
from ..auth.policy import require
from ..deps import AppContext, ctx
from ..errors import BadRequest, NotFound
from ..schemas import EntityDetailOut, GraphOut, NodeOut, PathOut, PathStep
from .convert import edge_out, findings, node_out, prov

router = APIRouter(prefix="/api/v1/graph", tags=["graph"], dependencies=[Depends(require(Role.VIEWER))])


MAX_LIST_PARAM = 1000  # characters; the ontology has a handful of classes and relationship types
MAX_LIST_ITEMS = 50


def _split(v: str | None) -> set[str] | None:
    if not v:
        return None
    if len(v) > MAX_LIST_PARAM:
        raise BadRequest("Filter list is too long.", details={"max_length": MAX_LIST_PARAM})
    items = {x.strip() for x in v.split(",") if x.strip()}
    if len(items) > MAX_LIST_ITEMS:
        raise BadRequest("Too many filter values.", details={"max_items": MAX_LIST_ITEMS})
    return items


def _expand_classes(c: AppContext, names: set[str] | None) -> set[str] | None:
    """A filter on a superclass includes its asserted subclasses."""
    if not names:
        return None
    out: set[str] = set()
    for n in names:
        if n not in c.ontology.classes:
            raise BadRequest("Unknown ontology class in filter.", details={"class": n})
        out |= {n, *c.ontology.descendants(n)}
    return out


@router.get("", response_model=GraphOut, summary="Entity graph (bounded)")
def graph(
    classes: str | None = Query(None, description="Comma-separated ontology classes (subclasses included)"),
    relationships: str | None = Query(None, description="Comma-separated relationship codes or properties"),
    limit: int = Query(200, ge=1, le=2000),
    refresh: bool = False,
    c: AppContext = Depends(ctx),
) -> GraphOut:
    built = c.graphs.get(refresh=refresh)
    g = built.graph
    limit = min(limit, c.settings.max_graph_nodes)
    cls = _expand_classes(c, _split(classes))
    rels = _split(relationships)
    nodes = [n for n in g.nodes.values() if not cls or n.class_name in cls]
    nodes.sort(key=lambda n: (n.class_name, n.label))
    kept = {n.id for n in nodes[:limit]}
    edges = [
        e
        for e in g.edges.values()
        if e.source in kept and e.target in kept and (not rels or e.relationship in rels or (e.property or "") in rels)
    ]
    return GraphOut(
        nodes=[node_out(g, n) for n in nodes[:limit]],
        edges=[edge_out(e) for e in edges],
        findings=findings(g.findings),
        provenance=prov(built),
        truncated=len(nodes) > limit or built.provenance.truncated,
    )


@router.get("/entities", response_model=list[NodeOut], summary="Search entities by label or id")
def entities(
    q: str | None = Query(None, max_length=100),
    class_name: str | None = Query(None, max_length=100),
    limit: int = Query(25, ge=1, le=200),
    c: AppContext = Depends(ctx),
) -> list[NodeOut]:
    g = c.graphs.get().graph
    cls = _expand_classes(c, {class_name} if class_name else None)
    needle = (q or "").strip().lower()
    hits = [
        n
        for n in g.nodes.values()
        if (not cls or n.class_name in cls)
        and (not needle or needle in n.label.lower() or needle in n.entity_id.lower())
    ]
    hits.sort(key=lambda n: (not n.label.lower().startswith(needle), n.label.lower()))
    return [node_out(g, n) for n in hits[:limit]]


@router.get("/entities/{entity_id}", response_model=EntityDetailOut)
def entity(entity_id: str, c: AppContext = Depends(ctx)) -> EntityDetailOut:
    built = c.graphs.get()
    g = built.graph
    n = g.nodes.get(entity_id)
    if n is None:
        raise NotFound("Entity not found.", details={"id": entity_id})
    eids = g.out.get(entity_id, []) + g.inc.get(entity_id, [])
    nbs = {g.edges[e].target if g.edges[e].source == entity_id else g.edges[e].source for e in eids}
    return EntityDetailOut(
        node=node_out(g, n),
        edges=[edge_out(g.edges[e]) for e in eids],
        neighbours=[node_out(g, g.nodes[x]) for x in sorted(nbs)],
        provenance=prov(built),
    )


@router.get("/neighborhood/{entity_id}", response_model=GraphOut, summary="Bounded neighbourhood of an entity")
def neighborhood(
    entity_id: str,
    depth: int = Query(1, ge=1, le=6),
    direction: Literal["out", "in", "both"] = "both",
    relationships: str | None = None,
    classes: str | None = None,
    max_nodes: int = Query(100, ge=1, le=2000),
    c: AppContext = Depends(ctx),
) -> GraphOut:
    built = c.graphs.get()
    g = built.graph
    if entity_id not in g.nodes:
        raise NotFound("Entity not found.", details={"id": entity_id})
    depth = min(depth, c.settings.max_graph_depth)
    max_nodes = min(max_nodes, c.settings.max_graph_nodes)
    res = g.neighborhood(
        entity_id,
        depth=depth,
        max_nodes=max_nodes,
        direction=direction,
        relationships=_split(relationships),
        classes=_expand_classes(c, _split(classes)),
    )
    return GraphOut(
        nodes=[node_out(g, g.nodes[n], hops=h, via=res["via"][n]) for n, h in res["hops"].items()],
        edges=[edge_out(g.edges[e]) for e in res["edges"]],
        findings=[],
        provenance=prov(built),
        truncated=res["truncated"],
        root=entity_id,
    )


@router.get("/path", response_model=PathOut, summary="Shortest explained path between two entities")
def path(
    source: str = Query(..., alias="from", max_length=200),
    target: str = Query(..., alias="to", max_length=200),
    max_depth: int = Query(4, ge=1, le=6),
    directed: bool = False,
    c: AppContext = Depends(ctx),
) -> PathOut:
    built = c.graphs.get()
    g = built.graph
    for x in (source, target):
        if x not in g.nodes:
            raise NotFound("Entity not found.", details={"id": x})
    max_depth = min(max_depth, c.settings.max_graph_depth + 1)
    p = g.shortest_path(source, target, max_depth=max_depth, directed=directed)
    steps = g.explain(p, source) if p is not None else []
    ids = [source] + [s["to"] for s in steps]
    return PathOut(
        found=p is not None,
        source=source,
        target=target,
        max_depth=max_depth,
        directed=directed,
        steps=[PathStep.model_validate(s) for s in steps],
        nodes=[node_out(g, g.nodes[i]) for i in ids] if p is not None else [],
        edges=[edge_out(g.edges[e]) for e in p] if p is not None else [],
        provenance=prov(built),
    )
