"""Typed, read-only tool registry for a future assistant (M9).

Every tool:
- wraps an existing deterministic service (no new data access path, no SQL text, no writes);
- validates its arguments with a Pydantic model that forbids extra keys;
- declares a minimum role, checked on every call in addition to the route's role;
- has small, fixed row limits.

These are the only things a model could ever ask Revora to do. Adding a tool that writes, or
that reaches outside Revora, needs a separate review.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from ..auth.model import Role
from ..deps import AppContext
from ..domain.quality import check_tables
from ..domain.reasoner import TYPE
from ..errors import NotFound
from ..ossie.guards import dicts
from ..ossie.library import dialects_of, parse
from ..services import intelligence as intel
from ..services.tables import load_tables

# Same pattern the validator uses for dataset.field references (tools/ossie_check.py).
QUALIFIED_REF = re.compile(r"\b([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)\b")
ENTITY_ID = Field(min_length=3, max_length=200, pattern=r"^[A-Za-z]+:[^\s]{1,190}$")


class Args(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SearchArgs(Args):
    query: str = Field(min_length=1, max_length=100)
    class_name: str | None = Field(default=None, max_length=50, pattern=r"^[A-Za-z]+$")
    limit: int = Field(default=10, ge=1, le=20)


class EntityArgs(Args):
    entity_id: str = ENTITY_ID


class InferenceArgs(Args):
    entity_id: str = ENTITY_ID
    limit: int = Field(default=20, ge=1, le=50)


class NoArgs(Args):
    pass


class MetricArgs(Args):
    model_id: str = Field(min_length=3, max_length=300, pattern=r"^(git|capture|registry):[^\s]{1,290}$")
    metric: str = Field(min_length=1, max_length=128, pattern=r"^[A-Za-z_][A-Za-z0-9_]*$")


class PathArgs(Args):
    from_id: str = ENTITY_ID
    to_id: str = ENTITY_ID
    max_depth: int = Field(default=4, ge=1, le=6)
    directed: bool = False


@dataclass(frozen=True)
class Tool:
    name: str
    description: str
    args: type[Args]
    min_role: Role
    run: Callable[[AppContext, Any], Any]


def _search(c: AppContext, a: SearchArgs) -> list[dict[str, Any]]:
    g = c.graphs.get().graph
    needle = a.query.strip().lower()
    hits = [
        n
        for n in g.nodes.values()
        if (a.class_name is None or n.class_name == a.class_name)
        and (needle in n.label.lower() or needle in n.entity_id.lower())
    ]
    hits.sort(key=lambda n: (not n.label.lower().startswith(needle), n.label.lower(), n.id))
    return [{"id": n.id, "class_name": n.class_name, "label": n.label} for n in hits[: a.limit]]


def _compact_evidence(paths: list[dict[str, Any]]) -> dict[str, Any]:
    """The relationship paths an answer used, without repeating shared edges: each path lists its
    edge ids, and each edge appears once with its statement and source records. Every entity in
    the answer is reached through these edges, so an agent can cite them."""
    edges: dict[str, dict[str, Any]] = {}
    out_paths = []
    for path in paths:
        ids = []
        for step in path.get("steps", []):
            ids.append(step["edge_id"])
            edges.setdefault(
                step["edge_id"],
                {"from": step["from"], "to": step["to"], "statement": step["statement"], "sources": step["evidence"]},
            )
        out_paths.append({"purpose": path.get("purpose"), "edge_ids": ids})
    return {"paths": out_paths, "edges": dict(sorted(edges.items()))}


def _insight(fn: Callable[..., dict[str, Any]], depth: bool) -> Callable[[AppContext, EntityArgs], dict[str, Any]]:
    def run(c: AppContext, a: EntityArgs) -> dict[str, Any]:
        g = c.graphs.get().graph
        out = fn(g, a.entity_id, c.settings.max_graph_depth) if depth else fn(g, a.entity_id)
        out["evidence"] = _compact_evidence(out.pop("paths", []))
        return out

    return run


def _inferences(c: AppContext, a: InferenceArgs) -> dict[str, Any]:
    built = c.graphs.get()
    r = c.reasoner.result(built)
    items = [
        {"subject": f[0], "predicate": f[1], "object": f[2], "rule": d.rule}
        for f, d in sorted(r.inferred.items())
        if a.entity_id in (f[0], f[2]) and f[1] != TYPE
    ]
    return {"complete": r.complete, "items": items[: a.limit], "total": len(items)}


def _classes(c: AppContext, a: NoArgs) -> dict[str, Any]:
    o = c.ontology
    return {
        "classes": [
            {
                "name": k.name,
                "label": k.label,
                "description": k.comment,
                "parents": sorted(k.parents),
                "ancestors": o.ancestors(k.name),
            }
            for k in sorted(o.classes.values(), key=lambda k: k.name)
        ],
        "evidence": {"source": "ontology/revora.ttl", "kind": "asserted rdfs:subClassOf axioms"},
    }


def _path(c: AppContext, a: PathArgs) -> dict[str, Any]:
    """Shortest relationship path. Every step names the edge it used and that edge's source
    records, so an answer built on it can be traced back; nothing here is inferred."""
    g = c.graphs.get().graph
    for x in (a.from_id, a.to_id):
        if x not in g.nodes:
            raise NotFound("Entity not found.", details={"id": x})
    depth = min(a.max_depth, c.settings.max_graph_depth + 1)
    found = g.shortest_path(a.from_id, a.to_id, max_depth=depth, directed=a.directed)
    steps = g.explain(found, a.from_id) if found is not None else []
    return {
        "found": found is not None,
        "from": a.from_id,
        "to": a.to_id,
        "max_depth": depth,
        "directed": a.directed,
        "steps": [
            {"edge_id": s["edge_id"], "statement": s["statement"], "forward": s["forward"], "evidence": s["evidence"]}
            for s in steps
        ],
        "method": "breadth-first search over asserted edges (deterministic; not OWL reasoning)",
    }


def _models(c: AppContext, a: NoArgs) -> dict[str, Any]:
    entries, registry_error = c.library.entries()
    out = []
    for e in entries:
        doc = parse(e.text)
        out.append(
            {
                "id": e.id,
                "origin": e.origin,
                "sha256": e.sha256,
                "models": [
                    {
                        "name": m.get("name"),
                        "datasets": sorted(str(d.get("name")) for d in dicts(m.get("datasets"))),
                        "metrics": [str(x.get("name")) for x in dicts(m.get("metrics"))],
                    }
                    for m in dicts(doc.get("semantic_model"))
                ],
            }
        )
    return {"models": out, "registry_error": registry_error}


def _metric(c: AppContext, a: MetricArgs) -> dict[str, Any]:
    """A metric's definition exactly as written, with the dataset fields it reads and the model's
    SHA-256. It describes the definition; it does not run it or report a value."""
    e = c.library.get(a.model_id)
    doc = parse(e.text)
    for m in dicts(doc.get("semantic_model")):
        datasets = {str(d.get("name")): d for d in dicts(m.get("datasets"))}
        for met in dicts(m.get("metrics")):
            if str(met.get("name")).upper() != a.metric.upper():
                continue
            expressions = dialects_of(met.get("expression"))
            refs = sorted({r for x in expressions.values() for r in QUALIFIED_REF.findall(x) if r[0] in datasets})
            return {
                "model": m.get("name"),
                "metric": met.get("name"),
                "description": met.get("description"),
                "expressions": dict(sorted(expressions.items())),
                "reads": [{"dataset": ds, "field": f, "source": datasets[ds].get("source")} for ds, f in refs],
                "evidence": {"model_id": e.id, "origin": e.origin, "sha256": e.sha256},
                "executed": False,
            }
    raise NotFound("Metric not found in that model.", details={"model_id": a.model_id, "metric": a.metric})


def _quality(c: AppContext, a: NoArgs) -> dict[str, Any]:
    tables, prov = load_tables(c)
    report = check_tables(tables, c.ontology)
    return {
        "errors": report.errors,
        "warnings": report.warnings,
        "failing": [{"code": x.code, "table": x.table, "failed": x.failed} for x in report.checks if x.failed],
        "source": prov.source,
    }


TOOLS: dict[str, Tool] = {
    t.name: t
    for t in (
        Tool("search_entities", "Find entities by label or id.", SearchArgs, Role.VIEWER, _search),
        Tool(
            "incident_impact",
            "Applications, resources, departments and dependents affected by an incident.",
            EntityArgs,
            Role.VIEWER,
            _insight(intel.incident_impact, depth=True),
        ),
        Tool(
            "application_health",
            "Incident counts, owners, resources and dependencies of an application.",
            EntityArgs,
            Role.VIEWER,
            _insight(intel.application_health, depth=True),
        ),
        Tool(
            "department_exposure",
            "Owned applications, their incidents and critical resources for a department.",
            EntityArgs,
            Role.VIEWER,
            _insight(intel.department_exposure, depth=False),
        ),
        Tool(
            "ontology_inferences",
            "Facts the bounded OWL 2 RL subset reasoner inferred about an entity.",
            InferenceArgs,
            Role.VIEWER,
            _inferences,
        ),
        Tool(
            "ontology_classes",
            "The ontology's classes with labels, descriptions, parents and ancestors.",
            NoArgs,
            Role.VIEWER,
            _classes,
        ),
        Tool(
            "relationship_path",
            "Shortest chain of recorded relationships between two entities, with each edge's evidence.",
            PathArgs,
            Role.VIEWER,
            _path,
        ),
        Tool(
            "semantic_models",
            "Ossie semantic models in the library with their datasets, metrics and checksums.",
            NoArgs,
            Role.VIEWER,
            _models,
        ),
        Tool(
            "metric_definition",
            "One metric's exact expressions and the dataset fields it reads (definition only, not a value).",
            MetricArgs,
            Role.VIEWER,
            _metric,
        ),
        Tool("data_quality", "Failing data-contract checks on the configured source.", NoArgs, Role.ANALYST, _quality),
    )
}


def describe() -> list[dict[str, Any]]:
    return [
        {
            "name": t.name,
            "description": t.description,
            "min_role": t.min_role.label,
            "read_only": True,
            "arguments": t.args.model_json_schema(),
        }
        for t in TOOLS.values()
    ]
