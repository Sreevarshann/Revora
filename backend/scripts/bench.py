"""Local performance measurements on synthetic graphs (M13). Not Snowflake numbers.

Usage:  cd backend && uv run python scripts/bench.py [--sizes 1000 10000 50000] [--runs 5]

Shape per N entities: 5% departments, 25% applications, 20% cloud resources, 50% incidents.
Each application is ownedBy one department, runsOn 1-2 resources and dependsOn one earlier
application (40% of them). Each incident affects one application. The random seed is fixed.
"""

from __future__ import annotations

import argparse
import json
import platform
import random
import statistics
import sys
import time
from collections.abc import Callable
from typing import Any

from rdflib import Graph

from revora_api.domain.graph import EntityGraph, Evidence
from revora_api.domain.ontology import load_ontology
from revora_api.domain.quality import check_tables
from revora_api.domain.reasoner import reason
from revora_api.domain.shacl import GraphTooLarge, validate_entity_graph
from revora_api.services.intelligence import department_exposure, incident_impact
from revora_api.settings import Settings

EV = Evidence("relationship_table", "BENCH")
SEV = ("CRITICAL", "HIGH", "MEDIUM", "LOW")
STATUS = ("OPEN", "INVESTIGATING", "RESOLVED", "CLOSED")


def tables(n: int, seed: int = 7) -> dict[str, list[dict[str, Any]]]:
    rnd = random.Random(seed)  # noqa: S311 - synthetic benchmark data, not security
    nd, na, nr = max(1, n // 20), max(1, n // 4), max(1, n // 5)
    ni = max(1, n - nd - na - nr)
    deps = [{"DEPARTMENT_ID": f"D{i}", "DEPARTMENT_NAME": f"Dept {i}"} for i in range(nd)]
    apps = [{"APPLICATION_ID": f"A{i}", "APPLICATION_NAME": f"App {i}"} for i in range(na)]
    res = [{"RESOURCE_ID": f"R{i}", "RESOURCE_NAME": f"res-{i}"} for i in range(nr)]
    inc = [
        {
            "INCIDENT_ID": f"I{i}",
            "APPLICATION_ID": f"A{rnd.randrange(na)}",
            "SEVERITY": rnd.choice(SEV),
            "STATUS": rnd.choice(STATUS),
            "OPENED_AT": "2026-11-01T00:00:00Z",
            "TITLE": f"incident {i}",
        }
        for i in range(ni)
    ]
    rels: list[dict[str, Any]] = []

    def rel(st: str, s: str, code: str, tt: str, t: str) -> None:
        rels.append(
            {
                "SOURCE_ENTITY_TYPE": st,
                "SOURCE_ENTITY_ID": s,
                "RELATIONSHIP_TYPE": code,
                "TARGET_ENTITY_TYPE": tt,
                "TARGET_ENTITY_ID": t,
            }
        )

    for i in range(na):
        rel("APPLICATION", f"A{i}", "OWNED_BY", "DEPARTMENT", f"D{rnd.randrange(nd)}")
        for r in rnd.sample(range(nr), k=min(nr, rnd.choice((1, 2)))):
            rel("APPLICATION", f"A{i}", "RUNS_ON", "CLOUD_RESOURCE", f"R{r}")
        if i and rnd.random() < 0.4:
            rel("APPLICATION", f"A{i}", "DEPENDS_ON", "APPLICATION", f"A{rnd.randrange(i)}")
    return {
        "DEPARTMENTS": deps,
        "APPLICATIONS": apps,
        "CLOUD_RESOURCES": res,
        "INCIDENTS": inc,
        "ENTITY_RELATIONSHIPS": rels,
    }


def build(onto: Any, t: dict[str, list[dict[str, Any]]]) -> EntityGraph:
    g = EntityGraph(onto)
    for table, cls, idc in (
        ("DEPARTMENTS", "Department", "DEPARTMENT_ID"),
        ("APPLICATIONS", "Application", "APPLICATION_ID"),
        ("CLOUD_RESOURCES", "CloudResource", "RESOURCE_ID"),
        ("INCIDENTS", "Incident", "INCIDENT_ID"),
    ):
        for row in t[table]:
            g.add_node(cls, row, idc, table)
    cols = {
        "source_type": "SOURCE_ENTITY_TYPE",
        "source_id": "SOURCE_ENTITY_ID",
        "relationship": "RELATIONSHIP_TYPE",
        "target_type": "TARGET_ENTITY_TYPE",
        "target_id": "TARGET_ENTITY_ID",
    }
    g.add_relationship_rows(t["ENTITY_RELATIONSHIPS"], cols, "ENTITY_RELATIONSHIPS")
    for row in t["INCIDENTS"]:
        g.add_edge(f"Incident:{row['INCIDENT_ID']}", f"Application:{row['APPLICATION_ID']}", "AFFECTS", EV)
    return g


def timed(fn: Callable[[], Any], runs: int) -> tuple[float, Any]:
    samples, out = [], None
    for _ in range(runs):
        t0 = time.perf_counter()
        out = fn()
        samples.append((time.perf_counter() - t0) * 1000)
    return round(statistics.median(samples), 2), out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sizes", type=int, nargs="+", default=[1000, 10000, 50000])
    ap.add_argument("--runs", type=int, default=5)
    a = ap.parse_args()
    s = Settings(env="test", data_source="fixture", _env_file=None)  # type: ignore[call-arg]
    onto = load_ontology(s.ontology_path)
    shapes = Graph().parse(s.shapes_path, format="turtle")
    report: dict[str, Any] = {
        "python": sys.version.split()[0],
        "platform": platform.platform(),
        "machine": platform.machine(),
        "runs_per_measurement": a.runs,
        "bounds": {
            "reasoner_max_facts": s.max_inferred_facts,
            "reasoner_deadline_s": s.reasoner_deadline_seconds,
            "shacl_max_triples": s.shacl_max_triples,
            "api_max_rows_per_table": s.max_rows,
        },
        "sizes": {},
    }
    for n in a.sizes:
        t = tables(n)
        row: dict[str, Any] = {"entities": sum(len(v) for k, v in t.items() if k != "ENTITY_RELATIONSHIPS")}
        row["build_ms"], g = timed(lambda t=t: build(onto, t), a.runs)
        row["edges"] = len(g.edges)
        row["reasoner_ms"], r = timed(
            lambda g=g: reason(onto, g, max_facts=s.max_inferred_facts, deadline_seconds=s.reasoner_deadline_seconds),
            a.runs,
        )
        row["reasoner"] = {
            "asserted": len(r.asserted),
            "inferred": len(r.inferred),
            "complete": r.complete,
            "stopped_by": r.stopped_by,
            "rounds": r.rounds,
        }
        assert onto.rdf is not None
        try:
            row["shacl_ms"], rep = timed(
                lambda g=g: validate_entity_graph(
                    g, shapes, onto.rdf, max_triples=s.shacl_max_triples, max_results=s.shacl_max_results
                ),
                max(1, a.runs // 2),
            )
            row["shacl"] = {"triples": rep.data_triples, "results": rep.total_results}
        except GraphTooLarge as exc:
            row["shacl_ms"], row["shacl"] = None, {"refused": f"{exc.triples} triples > cap {exc.limit}"}
        row["quality_ms"], q = timed(lambda t=t: check_tables(t, onto), a.runs)
        row["quality_errors"] = q.errors
        row["department_exposure_ms"], _ = timed(lambda g=g: department_exposure(g, "Department:D0"), a.runs)
        row["incident_impact_ms"], _ = timed(lambda g=g: incident_impact(g, "Incident:I0", s.max_graph_depth), a.runs)
        needle = "app 1"
        row["search_ms"], hits = timed(
            lambda g=g, needle=needle: [x for x in g.nodes.values() if needle in x.label.lower()][:25], a.runs
        )
        report["sizes"][str(n)] = row
        print(f"N={n}: " + json.dumps(row), file=sys.stderr)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
