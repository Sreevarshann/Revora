"""Runs the bounded reasoner over the current entity graph, cached per graph build."""

from __future__ import annotations

import threading

from ..domain.ontology import Ontology
from ..domain.reasoner import ReasoningResult, reason
from .graph_service import BuiltGraph


class ReasonerService:
    def __init__(self, ontology: Ontology, *, max_facts: int, deadline_seconds: float) -> None:
        self.ontology = ontology
        self.max_facts, self.deadline_seconds = max_facts, deadline_seconds
        self._cached: tuple[BuiltGraph, ReasoningResult] | None = None
        self._lock = threading.Lock()

    def result(self, built: BuiltGraph) -> ReasoningResult:
        with self._lock:
            if self._cached is not None and self._cached[0] is built:
                return self._cached[1]
            r = reason(self.ontology, built.graph, max_facts=self.max_facts, deadline_seconds=self.deadline_seconds)
            self._cached = (built, r)
            return r
