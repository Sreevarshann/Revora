"""M13: a generous CI budget on a 1,000-entity synthetic graph. This catches order-of-magnitude
regressions; it is not a benchmark (see scripts/bench.py and docs/PERFORMANCE.md)."""

from __future__ import annotations

import sys
import time
from pathlib import Path

from rdflib import Graph

from revora_api.domain.ontology import load_ontology
from revora_api.domain.reasoner import reason
from revora_api.domain.shacl import validate_entity_graph
from revora_api.settings import Settings

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
from bench import build, tables  # noqa: E402


def test_1k_graph_stays_within_generous_budgets():
    s = Settings(env="test", _env_file=None)  # type: ignore[call-arg]
    onto = load_ontology(s.ontology_path)
    t0 = time.perf_counter()
    g = build(onto, tables(1000))
    r = reason(onto, g)
    t1 = time.perf_counter()
    assert onto.rdf is not None
    rep = validate_entity_graph(g, Graph().parse(s.shapes_path, format="turtle"), onto.rdf)
    t2 = time.perf_counter()
    assert r.complete and len(r.inferred) > 1000 and rep.data_triples > 5000
    assert t1 - t0 < 2.0, f"build + reasoner took {t1 - t0:.2f}s (local median is ~0.01s)"
    assert t2 - t1 < 10.0, f"SHACL took {t2 - t1:.2f}s (local median is ~0.18s)"
