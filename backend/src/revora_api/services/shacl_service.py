"""Runs SHACL validation over the current entity graph. The report is cached for as long
as the graph build it came from is cached, so a page view validates at most once."""

from __future__ import annotations

import threading
from pathlib import Path

from rdflib import Graph

from ..domain.ontology import Ontology
from ..domain.shacl import ShaclReport, validate_entity_graph
from ..errors import ApiError
from .graph_service import BuiltGraph


class ShapesUnavailable(ApiError):
    status_code = 500
    code = "SHACL_SHAPES_INVALID"


class ShaclService:
    def __init__(self, shapes_path: Path, ontology: Ontology) -> None:
        self.shapes_path, self.ontology = shapes_path, ontology
        self._shapes: Graph | None = None
        self._cached: tuple[BuiltGraph, ShaclReport] | None = None
        self._lock = threading.Lock()

    def shapes(self) -> Graph:
        if self._shapes is None:
            try:
                self._shapes = Graph().parse(self.shapes_path, format="turtle")
            except Exception as exc:  # parse errors come from several rdflib modules
                raise ShapesUnavailable(
                    "The SHACL shapes file could not be parsed.", details={"path": self.shapes_path.name}
                ) from exc
        return self._shapes

    def report(self, built: BuiltGraph) -> ShaclReport:
        with self._lock:
            if self._cached is not None and self._cached[0] is built:
                return self._cached[1]
            ontology_rdf = self.ontology.rdf if self.ontology.rdf is not None else Graph()
            result = validate_entity_graph(built.graph, self.shapes(), ontology_rdf)
            self._cached = (built, result)
            return result
