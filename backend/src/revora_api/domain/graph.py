"""Entity-instance graph: nodes are rows of CORE tables, edges come from
ONTOLOGY.ENTITY_RELATIONSHIPS and from verified foreign keys (INCIDENTS.APPLICATION_ID).

Three things are kept apart:
- ontology concepts (classes and properties, in `ontology.py`),
- entity instances (nodes), and
- edges (asserted relationships, each carrying its evidence).

Traversal is plain bounded graph search over asserted edges. It isn't inference.
"""

from __future__ import annotations

import hashlib
from collections import deque
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from typing import Any, Literal

from ..contracts import ENTITY_TABLES, first_present, normalize_type
from .ontology import Ontology, OntologyProperty

Direction = Literal["out", "in", "both"]


@dataclass
class Evidence:
    kind: str  # "relationship_table" | "foreign_key"
    source: str  # table (and column) the edge was read from
    detail: str | None = None


@dataclass
class Node:
    id: str
    class_name: str
    entity_id: str
    label: str
    attributes: dict[str, Any]
    source_table: str


@dataclass
class Edge:
    id: str
    source: str
    target: str
    relationship: str  # raw code as stored
    property: str | None  # ontology property it maps to, if any
    label: str
    evidence: list[Evidence] = field(default_factory=list)
    conforms: bool | None = None  # domain/range check against the ontology (None = unmapped)


@dataclass
class GraphFinding:
    code: str
    severity: str  # error | warning | info
    message: str
    subject: str | None = None


def node_id(class_name: str, entity_id: Any) -> str:
    return f"{class_name}:{entity_id}"


def _edge_id(source: str, rel: str, target: str) -> str:
    return "e_" + hashlib.sha1(f"{source}|{rel.upper()}|{target}".encode(), usedforsecurity=False).hexdigest()[:12]


def _jsonable(v: Any) -> Any:
    if v is None or isinstance(v, (str, int, float, bool)):
        return v
    return str(v)


class EntityGraph:
    def __init__(self, ontology: Ontology) -> None:
        self.ontology = ontology
        self.nodes: dict[str, Node] = {}
        self.edges: dict[str, Edge] = {}
        self.out: dict[str, list[str]] = {}
        self.inc: dict[str, list[str]] = {}
        self.findings: list[GraphFinding] = []

    # ---------------------------------------------------------------- building
    def add_node(self, class_name: str, row: Mapping[str, Any], id_col: str, source_table: str) -> Node | None:
        tbl = ENTITY_TABLES[class_name]
        raw_id = row.get(id_col)
        if raw_id in (None, ""):
            self.findings.append(GraphFinding("G006", "warning", f"{class_name} row without an id skipped"))
            return None
        nid = node_id(class_name, raw_id)
        if nid in self.nodes:
            self.findings.append(GraphFinding("G007", "warning", f"duplicate entity id {nid}", nid))
            return self.nodes[nid]
        label_col = first_present(row, tbl.label_columns)
        node = Node(
            id=nid,
            class_name=class_name,
            entity_id=str(raw_id),
            label=str(row[label_col]) if label_col else str(raw_id),
            attributes={k: _jsonable(v) for k, v in row.items()},
            source_table=source_table,
        )
        self.nodes[nid] = node
        return node

    def add_edge(
        self, source: str, target: str, rel: str, evidence: Evidence, prop_override: OntologyProperty | None = None
    ) -> Edge | None:
        missing = [n for n in (source, target) if n not in self.nodes]
        if missing:
            self.findings.append(
                GraphFinding("G001", "error", f"{rel} edge references missing entity {', '.join(missing)}", missing[0])
            )
            return None
        if source == target:
            # Kept (the source asserted it), but an entity that owns, runs on or depends on itself
            # is almost always a keying error, and it would make every traversal through it trivial.
            self.findings.append(
                GraphFinding("G008", "warning", f"{source} has a {rel} relationship to itself", source)
            )
        prop = prop_override or self.ontology.property_for_code(rel)
        # Codes that map to the same ontology property are the same assertion.
        eid = _edge_id(source, prop.name if prop else rel, target)
        if eid in self.edges:  # duplicate assertion: keep one edge, merge the evidence
            edge = self.edges[eid]
            if all((e.kind, e.source) != (evidence.kind, evidence.source) for e in edge.evidence):
                edge.evidence.append(evidence)
            else:
                self.findings.append(GraphFinding("G005", "info", f"duplicate {rel} edge merged", eid))
            return edge
        conforms: bool | None = None
        if prop is None:
            self.findings.append(
                GraphFinding("G003", "warning", f"relationship code {rel!r} has no ontology property mapping", rel)
            )
        else:
            s_cls, t_cls = self.nodes[source].class_name, self.nodes[target].class_name
            conforms = (prop.domain is None or self.ontology.is_a(s_cls, prop.domain)) and (
                prop.range is None or self.ontology.is_a(t_cls, prop.range)
            )
            if not conforms:
                self.findings.append(
                    GraphFinding(
                        "G004",
                        "warning",
                        f"{source} {prop.name} {target}: expected {prop.domain} → {prop.range}, got {s_cls} → {t_cls}",
                        eid,
                    )
                )
        edge = Edge(
            id=eid,
            source=source,
            target=target,
            relationship=rel.upper(),
            property=prop.name if prop else None,
            label=prop.label if prop else rel.replace("_", " ").lower(),
            evidence=[evidence],
            conforms=conforms,
        )
        self.edges[eid] = edge
        self.out.setdefault(source, []).append(eid)
        self.inc.setdefault(target, []).append(eid)
        return edge

    def add_relationship_rows(self, rows: Iterable[Mapping[str, Any]], cols: Mapping[str, str], table: str) -> None:
        for i, row in enumerate(rows):
            st, tt = normalize_type(row.get(cols["source_type"])), normalize_type(row.get(cols["target_type"]))
            rel = str(row.get(cols["relationship"]) or "").strip()
            if not st or not tt or not rel:
                self.findings.append(
                    GraphFinding(
                        "G002",
                        "warning",
                        f"relationship row {i + 1} has an unknown entity type or empty relationship "
                        f"({row.get(cols['source_type'])!r} → {row.get(cols['target_type'])!r})",
                    )
                )
                continue
            src, tgt = node_id(st, row.get(cols["source_id"])), node_id(tt, row.get(cols["target_id"]))
            evidence = Evidence("relationship_table", table, f"row {i + 1}")
            inverse = self.ontology.inverse_property_for_code(rel)
            if inverse is not None:  # `X SUPPORTS Y` is recorded as `Y runsOn X`; the row stays the evidence
                self.add_edge(tgt, src, rel, evidence, prop_override=inverse)
            else:
                self.add_edge(src, tgt, rel, evidence)

    def report_cycles(self) -> None:
        """G009 (info) for each group of entities that reach one another through a transitive
        property, e.g. A dependsOn B dependsOn A. Such cycles are valid graph data, unlike an
        rdfs:subClassOf cycle (O002, an error), but they mean "depends on" no longer orders the
        entities, so they are surfaced. Iterative Tarjan; members and properties are sorted."""
        for prop in sorted((p for p in self.ontology.properties.values() if p.transitive), key=lambda p: p.name):
            adj: dict[str, list[str]] = {}
            for e in self.edges.values():
                if e.property == prop.name and e.source != e.target:
                    adj.setdefault(e.source, []).append(e.target)
            for comp in _strongly_connected(adj):
                if len(comp) > 1:
                    members = sorted(comp)
                    self.findings.append(
                        GraphFinding(
                            "G009",
                            "info",
                            f"{len(members)} entities form a {prop.name} cycle: {', '.join(members)}",
                            members[0],
                        )
                    )

    # ---------------------------------------------------------------- traversal
    def _incident(self, nid: str, direction: Direction) -> list[tuple[str, str]]:
        """(edge_id, neighbour) pairs for one node, ordered by neighbour then edge id, so a
        bounded traversal keeps the same entities whatever order the source rows arrived in."""
        pairs: list[tuple[str, str]] = []
        if direction in ("out", "both"):
            pairs += [(e, self.edges[e].target) for e in self.out.get(nid, [])]
        if direction in ("in", "both"):
            pairs += [(e, self.edges[e].source) for e in self.inc.get(nid, [])]
        return sorted(pairs, key=lambda p: (p[1], p[0]))

    def neighborhood(
        self,
        root: str,
        *,
        depth: int,
        max_nodes: int,
        direction: Direction = "both",
        relationships: set[str] | None = None,
        classes: set[str] | None = None,
    ) -> dict[str, Any]:
        """Breadth-first, depth- and size-bounded. Each node records the hop count and the
        edge path from the root, so the result explains why it's there."""
        hops: dict[str, int] = {root: 0}
        via: dict[str, list[str]] = {root: []}
        edges: set[str] = set()
        q: deque[str] = deque([root])
        truncated = False
        while q:
            cur = q.popleft()
            if hops[cur] >= depth:
                continue
            for eid, nb in self._incident(cur, direction):
                e = self.edges[eid]
                if relationships and e.relationship not in relationships and (e.property or "") not in relationships:
                    continue
                if classes and nb != root and self.nodes[nb].class_name not in classes:
                    continue
                if nb not in hops:
                    if len(hops) >= max_nodes:
                        truncated = True
                        continue
                    hops[nb] = hops[cur] + 1
                    via[nb] = [*via[cur], eid]
                    q.append(nb)
                if nb in hops:
                    edges.add(eid)
        return {"hops": hops, "via": via, "edges": sorted(edges), "truncated": truncated}

    def shortest_path(self, start: str, goal: str, *, max_depth: int, directed: bool = False) -> list[str] | None:
        """Edge ids of a shortest path, or None. Undirected by default; each step still
        reports the edge's real direction."""
        if start == goal:
            return []
        prev: dict[str, tuple[str, str]] = {}
        seen = {start}
        q: deque[tuple[str, int]] = deque([(start, 0)])
        while q:
            cur, d = q.popleft()
            if d >= max_depth:
                continue
            for eid, nb in self._incident(cur, "out" if directed else "both"):
                if nb in seen:
                    continue
                seen.add(nb)
                prev[nb] = (cur, eid)
                if nb == goal:
                    path: list[str] = []
                    n = goal
                    while n != start:
                        p, e = prev[n]
                        path.append(e)
                        n = p
                    return list(reversed(path))
                q.append((nb, d + 1))
        return None

    def explain(self, path: list[str], start: str) -> list[dict[str, Any]]:
        steps: list[dict[str, Any]] = []
        cur = start
        for eid in path:
            e = self.edges[eid]
            forward = e.source == cur
            nxt = e.target if forward else e.source
            s, t = self.nodes[e.source], self.nodes[e.target]
            steps.append(
                {
                    "edge_id": eid,
                    "from": cur,
                    "to": nxt,
                    "forward": forward,
                    "statement": f"{s.label} ({s.class_name}) —{e.label}→ {t.label} ({t.class_name})",
                    "evidence": [
                        ev.__dict__ for ev in sorted(e.evidence, key=lambda v: (v.kind, v.source, v.detail or ""))
                    ],
                }
            )
            cur = nxt
        return steps


def _strongly_connected(adj: Mapping[str, list[str]]) -> list[list[str]]:
    """Tarjan's algorithm without recursion, so deep dependency chains cannot hit the stack limit."""
    index: dict[str, int] = {}
    low: dict[str, int] = {}
    on_stack: set[str] = set()
    stack: list[str] = []
    out: list[list[str]] = []
    counter = 0
    for start in sorted(adj):
        if start in index:
            continue
        work: list[tuple[str, int]] = [(start, 0)]
        while work:
            node, i = work.pop()
            if i == 0:
                index[node] = low[node] = counter
                counter += 1
                stack.append(node)
                on_stack.add(node)
            succ = sorted(adj.get(node, []))
            if i < len(succ):
                work.append((node, i + 1))
                nxt = succ[i]
                if nxt not in index:
                    work.append((nxt, 0))
                elif nxt in on_stack:
                    low[node] = min(low[node], index[nxt])
                continue
            if low[node] == index[node]:
                comp = []
                while True:
                    w = stack.pop()
                    on_stack.discard(w)
                    comp.append(w)
                    if w == node:
                        break
                out.append(comp)
            if work:
                parent = work[-1][0]
                low[parent] = min(low[parent], low[node])
    return out
