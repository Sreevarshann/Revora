"""Builds the entity graph from a repository. The result is cached briefly (default 30 s),
because one graph build costs five Snowflake queries and a page view asks for it several
times. `refresh=True` bypasses the cache."""

from __future__ import annotations

import threading
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

from ..contracts import (
    ENTITY_TABLES,
    RELATIONSHIPS_SCHEMA,
    RELATIONSHIPS_TABLE,
    resolve_column,
    resolve_relationship_columns,
)
from ..data.base import Repository
from ..domain.graph import EntityGraph, Evidence, node_id
from ..domain.ontology import Ontology
from ..settings import Settings


@dataclass
class Provenance:
    source: str
    generated_at: str
    objects: list[str]
    truncated: bool = False
    notes: list[str] = field(default_factory=list)

    def as_dict(self) -> dict[str, Any]:
        return self.__dict__.copy()


@dataclass
class BuiltGraph:
    graph: EntityGraph
    provenance: Provenance
    column_mapping: dict[str, dict[str, str]]


def provenance_notes(source: str) -> list[str]:
    if source == "fixture":
        return ["LOCAL DEVELOPMENT FIXTURE: synthetic data, not read from Snowflake."]
    return []


class GraphService:
    def __init__(self, repo: Repository, ontology: Ontology, settings: Settings, ttl_seconds: float = 30.0):
        self.repo, self.ontology, self.settings, self.ttl = repo, ontology, settings, ttl_seconds
        self._cached: tuple[float, BuiltGraph] | None = None
        self._lock = threading.Lock()

    def get(self, refresh: bool = False) -> BuiltGraph:
        with self._lock:
            if not refresh and self._cached and time.monotonic() - self._cached[0] < self.ttl:
                return self._cached[1]
            built = self._build()
            self._cached = (time.monotonic(), built)
            return built

    def _build(self) -> BuiltGraph:
        g = EntityGraph(self.ontology)
        db = self.settings.snowflake_database
        limit = self.settings.max_rows
        truncated = False
        objects: list[str] = []
        mapping: dict[str, dict[str, str]] = {}
        for cls, tbl in ENTITY_TABLES.items():
            res = self.repo.fetch_entities(tbl, limit)
            fqn = tbl.fqn(db)
            objects.append(fqn)
            truncated |= res.truncated
            if not res.rows:
                continue
            cols = res.columns or list(res.rows[0])
            id_col = resolve_column(cols, tbl.id_columns, what=f"{cls} id")
            mapping[cls] = {"table": fqn, "id_column": id_col}
            for row in res.rows:
                g.add_node(cls, row, id_col, fqn)
        rel_fqn = f"{db}.{RELATIONSHIPS_SCHEMA}.{RELATIONSHIPS_TABLE}"
        rel = self.repo.fetch_relationships(limit)
        objects.append(rel_fqn)
        truncated |= rel.truncated
        if rel.rows:
            rel_cols = resolve_relationship_columns(rel.columns or list(rel.rows[0]))
            mapping["EntityRelationship"] = {"table": rel_fqn, **rel_cols}
            g.add_relationship_rows(rel.rows, rel_cols, rel_fqn)
        # Verified foreign key: CORE.INCIDENTS.APPLICATION_ID → Application.
        fk = f"{db}.CORE.INCIDENTS.APPLICATION_ID"
        for n in [n for n in g.nodes.values() if n.class_name == "Incident"]:
            app = n.attributes.get("APPLICATION_ID")
            if app not in (None, ""):
                g.add_edge(n.id, node_id("Application", app), "AFFECTS", Evidence("foreign_key", fk))
        g.report_cycles()
        prov = Provenance(
            source=self.repo.source,
            generated_at=datetime.now(UTC).isoformat(timespec="seconds"),
            objects=objects,
            truncated=truncated,
            notes=provenance_notes(self.repo.source),
        )
        if truncated:
            prov.notes.append(f"At least one source exceeded the {limit}-row bound; the graph is partial.")
        return BuiltGraph(g, prov, mapping)
