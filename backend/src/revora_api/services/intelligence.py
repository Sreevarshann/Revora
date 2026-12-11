"""Deterministic, explainable insights over the entity graph. Every insight lists its
source entities, the relationship paths used, the calculation and the semantic metric
definition it mirrors. Nothing here is AI-generated.

Counting rules (M8):
- An entity is counted once, however many edges reach it. `ownedBy` and its inverse `owns` are
  the same fact from two directions, and the same applies to an incident linked by both the
  INCIDENTS foreign key and a relationship row. Every edge still appears as a path.
- Entity lists are sorted by id, so the output does not depend on row order.
- Missing inputs are listed in `data_gaps`, never silently scored. A missing STATUS counts as
  unresolved, because that is the SERVICE_HEALTH_V2 definition, and the gap says so. A missing
  SEVERITY is never counted as critical.
"""

from __future__ import annotations

from typing import Any

from ..contracts import RESOLVED_STATUSES
from ..domain.graph import EntityGraph, Node
from ..errors import BadRequest, NotFound

UNRESOLVED_RULE = (
    f"status NOT IN ({', '.join(RESOLVED_STATUSES)}) — the SERVICE_HEALTH_V2 "
    "unresolved_incidents definition (a missing status counts as unresolved)"
)


def is_unresolved(n: Node) -> bool:
    return str(n.attributes.get("STATUS") or "").upper() not in RESOLVED_STATUSES


def _node(g: EntityGraph, nid: str, cls: str) -> Node:
    n = g.nodes.get(nid)
    if n is None:
        raise NotFound("Entity not found.", details={"id": nid})
    if n.class_name != cls:
        raise BadRequest(f"Entity is a {n.class_name}, not a {cls}.", details={"id": nid})
    return n


def _linked(g: EntityGraph, nid: str, prop: str, direction: str) -> list[tuple[str, Node]]:
    """(edge_id, neighbour) for edges of one ontology property."""
    ids = g.out.get(nid, []) if direction == "out" else g.inc.get(nid, [])
    out = []
    for eid in ids:
        e = g.edges[eid]
        if e.property == prop:
            out.append((eid, g.nodes[e.target if direction == "out" else e.source]))
    return out


def _once(pairs: list[tuple[str, Node]]) -> list[tuple[str, Node]]:
    """One entry per neighbour (the smallest edge id wins, so row order never matters), sorted by id."""
    seen: dict[str, tuple[str, Node]] = {}
    for eid, n in pairs:
        if n.id not in seen or eid < seen[n.id][0]:
            seen[n.id] = (eid, n)
    return [seen[k] for k in sorted(seen)]


def _owners(g: EntityGraph, app_id: str) -> list[tuple[str, Node]]:
    return _once(_linked(g, app_id, "ownedBy", "out") + _linked(g, app_id, "owns", "in"))


def _owned(g: EntityGraph, dept_id: str) -> list[tuple[str, Node]]:
    return _once(_linked(g, dept_id, "ownedBy", "in") + _linked(g, dept_id, "owns", "out"))


def _incident_gaps(incidents: list[Node]) -> list[str]:
    gaps = []
    for n in sorted(incidents, key=lambda x: x.id):
        if not str(n.attributes.get("STATUS") or "").strip():
            gaps.append(f"{n.label}: STATUS is missing, so it counts as unresolved (SERVICE_HEALTH_V2 rule).")
        if not str(n.attributes.get("SEVERITY") or "").strip():
            gaps.append(f"{n.label}: SEVERITY is missing, so it is never counted as critical.")
    return gaps


def _dedupe(items: list[dict[str, Any]], *, keep_min: str | None = None) -> list[dict[str, Any]]:
    best: dict[str, dict[str, Any]] = {}
    for it in items:
        cur = best.get(it["id"])
        if cur is None or (keep_min and it[keep_min] < cur[keep_min]):
            best[it["id"]] = it
    return [best[k] for k in sorted(best)]


def _dependents(g: EntityGraph, app_id: str, max_depth: int) -> list[dict[str, Any]]:
    """Applications that (transitively, bounded) depend on app_id: who feels its outage."""
    found: list[dict[str, Any]] = []
    frontier: list[tuple[str, list[str]]] = [(app_id, [])]
    seen = {app_id}
    for depth in range(1, max_depth + 1):
        nxt: list[tuple[str, list[str]]] = []
        for cur, path in frontier:
            for eid, n in _linked(g, cur, "dependsOn", "in"):
                if n.id not in seen:
                    seen.add(n.id)
                    p = [*path, eid]
                    found.append({"node": n, "depth": depth, "path": p})
                    nxt.append((n.id, p))
        frontier = nxt
    return found


def _ref(n: Node) -> dict[str, Any]:
    return {"id": n.id, "class_name": n.class_name, "label": n.label}


def incident_impact(g: EntityGraph, nid: str, max_depth: int) -> dict[str, Any]:
    inc = _node(g, nid, "Incident")
    apps = _once(_linked(g, nid, "affects", "out"))
    paths: list[dict[str, Any]] = []
    resources: list[dict[str, Any]] = []
    departments: list[dict[str, Any]] = []
    dependents: list[dict[str, Any]] = []
    for eid, app in apps:
        paths.append({"purpose": "affected application", "steps": g.explain([eid], nid)})
        for rid, res in _linked(g, app.id, "runsOn", "out"):
            resources.append(_ref(res))
            paths.append({"purpose": "resource of the affected application", "steps": g.explain([eid, rid], nid)})
        for did, dept in _owners(g, app.id):
            departments.append(_ref(dept))
            paths.append({"purpose": "owning department", "steps": g.explain([eid, did], nid)})
        for d in _dependents(g, app.id, max_depth):
            dependents.append({**_ref(d["node"]), "depth": d["depth"]})
            paths.append(
                {"purpose": f"dependent application (depth {d['depth']})", "steps": g.explain([eid, *d["path"]], nid)}
            )
    return {
        "subject": _ref(inc),
        "facts": {
            "severity": inc.attributes.get("SEVERITY"),
            "status": inc.attributes.get("STATUS"),
            "opened_at": inc.attributes.get("OPENED_AT"),
            "unresolved": is_unresolved(inc),
        },
        "affected_applications": [_ref(a) for _, a in apps],
        "related_resources": _dedupe(resources),
        "owning_departments": _dedupe(departments),
        "dependent_applications": _dedupe(dependents, keep_min="depth"),
        "paths": paths,
        "data_gaps": _incident_gaps([inc])
        + (["The incident affects no application in the graph."] if not apps else [])
        + [f"{a.label} has no owning department recorded." for _, a in apps if not _owners(g, a.id)],
        "calculation": [
            "Affected applications: edges of property `affects` from the incident "
            "(CORE.INCIDENTS.APPLICATION_ID and/or ENTITY_RELATIONSHIPS).",
            "Resources: `runsOn` edges of each affected application.",
            "Departments: `ownedBy` (or inverse `owns`) edges of each affected application.",
            f"Dependent applications: reverse `dependsOn` edges, breadth-first, at most {max_depth} hops.",
            f"Unresolved: {UNRESOLVED_RULE}.",
        ],
        "semantic_metric": "SERVICE_HEALTH_V2.unresolved_incidents (definition mirrored, view not yet promoted)",
    }


def application_health(g: EntityGraph, nid: str, max_depth: int) -> dict[str, Any]:
    app = _node(g, nid, "Application")
    incidents = _once(_linked(g, nid, "affects", "in"))
    unresolved = [n for _, n in incidents if is_unresolved(n)]
    critical_open = [n for n in unresolved if str(n.attributes.get("SEVERITY") or "").upper() == "CRITICAL"]
    resources = _once(_linked(g, nid, "runsOn", "out"))
    owners = _owners(g, nid)
    deps = _once(_linked(g, nid, "dependsOn", "out"))
    return {
        "subject": _ref(app),
        "metrics": {
            "incident_count": len(incidents),
            "unresolved_incidents": len(unresolved),
            "unresolved_critical_incidents": len(critical_open),
        },
        "incidents": [
            {
                **_ref(n),
                "severity": n.attributes.get("SEVERITY"),
                "status": n.attributes.get("STATUS"),
                "unresolved": is_unresolved(n),
            }
            for _, n in incidents
        ],
        "resources": [{**_ref(n), "attributes": n.attributes} for _, n in resources],
        "owning_departments": [_ref(n) for _, n in owners],
        "depends_on": [_ref(n) for _, n in deps],
        "dependents": _dedupe([{**_ref(d["node"]), "depth": d["depth"]} for d in _dependents(g, nid, max_depth)]),
        "data_gaps": _incident_gaps([n for _, n in incidents])
        + ([] if owners else ["No owning department is recorded for this application."]),
        "paths": [{"purpose": "incident", "steps": g.explain([e], nid)} for e, _ in incidents]
        + [{"purpose": "resource", "steps": g.explain([e], nid)} for e, _ in resources]
        + [{"purpose": "owner", "steps": g.explain([e], nid)} for e, _ in owners],
        "calculation": [
            "incident_count = number of `affects` edges into the application.",
            f"unresolved_incidents counts those incidents where {UNRESOLVED_RULE}.",
            "unresolved_critical_incidents additionally requires severity = CRITICAL.",
            "Resource health: no verified health column exists in CORE.CLOUD_RESOURCES yet, so "
            "resource attributes are shown as stored, with no derived health score.",
        ],
        "semantic_metric": "SERVICE_HEALTH_V2 incident metrics, restricted to this application",
    }


def department_exposure(g: EntityGraph, nid: str) -> dict[str, Any]:
    dept = _node(g, nid, "Department")
    apps = _owned(g, nid)
    rows, paths, resources = [], [], {}
    total = unresolved = critical_open = 0
    critical_resources: dict[str, dict[str, Any]] = {}
    gap_incidents: dict[str, Node] = {}
    for aid, app in apps:
        incs = _once(_linked(g, app.id, "affects", "in"))
        gap_incidents.update({n.id: n for _, n in incs})
        u = [n for _, n in incs if is_unresolved(n)]
        c = [n for n in u if str(n.attributes.get("SEVERITY") or "").upper() == "CRITICAL"]
        total, unresolved, critical_open = total + len(incs), unresolved + len(u), critical_open + len(c)
        app_res = _once(_linked(g, app.id, "runsOn", "out"))
        for rid, r in app_res:
            resources[r.id] = _ref(r)
            if c:
                critical_resources[r.id] = {
                    **_ref(r),
                    "reason": f"hosts {app.label}, which has {len(c)} unresolved critical incident(s)",
                }
                paths.append({"purpose": "critical resource", "steps": g.explain([aid, rid], nid)})
        rows.append({**_ref(app), "incidents": len(incs), "unresolved": len(u), "unresolved_critical": len(c)})
        paths.append({"purpose": "owned application", "steps": g.explain([aid], nid)})
    return {
        "subject": _ref(dept),
        "metrics": {
            "owned_applications": len(apps),
            "incidents": total,
            "unresolved_incidents": unresolved,
            "unresolved_critical_incidents": critical_open,
        },
        "applications": rows,
        "resources": [resources[k] for k in sorted(resources)],
        "critical_resources": [critical_resources[k] for k in sorted(critical_resources)],
        "data_gaps": _incident_gaps(list(gap_incidents.values()))
        + ([] if apps else ["No application is recorded as owned by this department."]),
        "paths": paths,
        "calculation": [
            "Owned applications: `ownedBy` edges into the department, or `owns` edges out of it.",
            f"Incidents are those affecting owned applications; unresolved uses {UNRESOLVED_RULE}.",
            "A resource is critical when an application running on it has an unresolved CRITICAL incident.",
            "Cost: not shown, because no verified cost data exists in REVORA_DB yet.",
        ],
        "semantic_metric": "SERVICE_HEALTH_V2 incident metrics, grouped by owning department",
    }
