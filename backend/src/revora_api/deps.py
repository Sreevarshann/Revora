"""Dependency wiring. Everything lives on app.state, so tests can inject a repository."""

from __future__ import annotations

from dataclasses import dataclass

from fastapi import Request

from .data.base import Repository
from .domain.ontology import Ontology
from .ossie.library import ModelLibrary
from .ossie.proposals import ProposalRepository
from .services.bridge import MappingService
from .services.graph_service import GraphService
from .services.preferences import PreferenceStore
from .services.reasoner_service import ReasonerService
from .services.shacl_service import ShaclService
from .settings import Settings


@dataclass
class AppContext:
    settings: Settings
    repo: Repository
    ontology: Ontology
    graphs: GraphService
    library: ModelLibrary
    shacl: ShaclService
    mapping: MappingService
    reasoner: ReasonerService
    proposals: ProposalRepository
    preferences: PreferenceStore


def ctx(request: Request) -> AppContext:
    c: AppContext = request.app.state.ctx
    return c
