"""Runs SHACL validation over the current entity graph.

Bounds (M4):
- the shapes file is linted against the ontology before first use (`lint_shapes`); an invalid
  file is refused rather than run;
- graphs whose RDF view exceeds `max_triples` are not validated (503 `SHACL_LIMIT_EXCEEDED`);
- runs happen on one dedicated worker thread. A caller waits at most `deadline_seconds`, then
  gets 503 `SHACL_TIMEOUT`. pySHACL cannot be interrupted, so the run continues; concurrent and
  later callers for the same graph build wait on that same run instead of starting new ones,
  and its result is cached once it lands;
- at most `max_results` results are returned; counts always cover all of them.

The report is cached for as long as the graph build it came from is cached.
"""

from __future__ import annotations

import threading
from collections.abc import Callable
from concurrent.futures import Future, ThreadPoolExecutor
from pathlib import Path

from rdflib import Graph

from ..domain.graph import EntityGraph
from ..domain.ontology import Ontology
from ..domain.shacl import GraphTooLarge, ShaclReport, lint_shapes, to_rdf, validate_entity_graph, validate_rdf
from ..domain.shacl_lab import Experiment, run_scenario
from ..errors import ApiError
from .graph_service import BuiltGraph

Validator = Callable[..., ShaclReport]


class ShapesUnavailable(ApiError):
    status_code = 500
    code = "SHACL_SHAPES_INVALID"


class ShaclLimitExceeded(ApiError):
    status_code = 503
    code = "SHACL_LIMIT_EXCEEDED"


class ShaclTimeout(ApiError):
    status_code = 503
    code = "SHACL_TIMEOUT"


class ShaclService:
    def __init__(
        self,
        shapes_path: Path,
        ontology: Ontology,
        *,
        max_triples: int = 200_000,
        max_results: int = 1_000,
        deadline_seconds: float = 10.0,
        validator: Validator = validate_entity_graph,
    ) -> None:
        self.shapes_path, self.ontology = shapes_path, ontology
        self.max_triples, self.max_results, self.deadline_seconds = max_triples, max_results, deadline_seconds
        self._validator = validator
        self._shapes: Graph | None = None
        self._cached: tuple[BuiltGraph, ShaclReport] | None = None
        self._inflight: tuple[BuiltGraph, Future[ShaclReport]] | None = None
        self._lock = threading.Lock()
        self._pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="shacl")

    def shapes(self) -> Graph:
        if self._shapes is None:
            try:
                g = Graph().parse(self.shapes_path, format="turtle")
            except Exception as exc:  # parse errors come from several rdflib modules
                raise ShapesUnavailable(
                    "The SHACL shapes file could not be parsed.", details={"path": self.shapes_path.name}
                ) from exc
            problems = [f for f in lint_shapes(g, self.ontology) if f.severity == "error"]
            if problems:
                raise ShapesUnavailable(
                    "The SHACL shapes file failed its static checks.",
                    details={"path": self.shapes_path.name, "findings": [f"{f.code}: {f.message}" for f in problems]},
                )
            self._shapes = g
        return self._shapes

    def _run(self, graph: EntityGraph, shapes: Graph) -> ShaclReport:
        ontology_rdf = self.ontology.rdf if self.ontology.rdf is not None else Graph()
        return self._validator(graph, shapes, ontology_rdf, max_triples=self.max_triples, max_results=self.max_results)

    def report(self, built: BuiltGraph) -> ShaclReport:
        shapes = self.shapes()
        with self._lock:
            if self._cached is not None and self._cached[0] is built:
                return self._cached[1]
            if self._inflight is not None and self._inflight[0] is built:
                fut = self._inflight[1]
            else:
                fut = self._pool.submit(self._run, built.graph, shapes)
                self._inflight = (built, fut)
        try:
            result = fut.result(timeout=self.deadline_seconds)
        except TimeoutError as exc:
            raise ShaclTimeout(
                "SHACL validation is still running. Try again shortly.",
                details={"deadline_seconds": self.deadline_seconds},
            ) from exc
        except GraphTooLarge as exc:
            self._forget(fut)
            raise ShaclLimitExceeded(
                "The graph is too large to validate with SHACL here.",
                details={"data_triples": exc.triples, "max_triples": exc.limit},
            ) from exc
        except Exception:
            self._forget(fut)
            raise
        with self._lock:
            if self._inflight is not None and self._inflight[1] is fut:
                self._inflight = None
            self._cached = (built, result)
        return result

    def experiment(self, built: BuiltGraph, scenario_id: str) -> tuple[Experiment, ShaclReport]:
        """Run a SHACL Lab scenario on a copy of the RDF view. Same shapes, engine, thread and
        deadline as `report`; the live graph and the cached report are not touched."""
        shapes = self.shapes()
        data, ids = to_rdf(built.graph)
        exp = run_scenario(scenario_id, built.graph, data)
        ontology_rdf = self.ontology.rdf if self.ontology.rdf is not None else Graph()
        fut = self._pool.submit(
            validate_rdf,
            exp.data,
            ids,
            shapes,
            ontology_rdf,
            focus_nodes=len(built.graph.nodes),
            max_triples=self.max_triples,
            max_results=self.max_results,
        )
        try:
            return exp, fut.result(timeout=self.deadline_seconds)
        except TimeoutError as exc:
            raise ShaclTimeout(
                "SHACL validation is still running. Try again shortly.",
                details={"deadline_seconds": self.deadline_seconds},
            ) from exc
        except GraphTooLarge as exc:
            raise ShaclLimitExceeded(
                "The graph is too large to validate with SHACL here.",
                details={"data_triples": exc.triples, "max_triples": exc.limit},
            ) from exc

    def _forget(self, fut: Future[ShaclReport]) -> None:
        with self._lock:
            if self._inflight is not None and self._inflight[1] is fut:
                self._inflight = None
