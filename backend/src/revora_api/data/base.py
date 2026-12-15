"""Repository boundary. Every implementation is read-only."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal, Protocol

from ..contracts import EntityTable

Row = dict[str, Any]
SourceName = Literal["snowflake", "fixture"]


@dataclass
class QueryResult:
    rows: list[Row]
    truncated: bool = False
    columns: list[str] = field(default_factory=list)
    # Snowflake query id of the statement that produced the rows (None for the fixture).
    query_id: str | None = None


@dataclass
class IncidentFilter:
    severity: str | None = None
    status: str | None = None
    application_id: str | None = None


class Repository(Protocol):
    @property
    def source(self) -> SourceName: ...

    def ping(self) -> Row: ...
    def fetch_entities(self, table: EntityTable, limit: int) -> QueryResult: ...
    def fetch_relationships(self, limit: int) -> QueryResult: ...
    def fetch_incidents(self, flt: IncidentFilter, limit: int) -> QueryResult: ...
    def incident_summary(self) -> Row: ...
    def incident_summary_result(self) -> QueryResult: ...
    def semantic_view_metrics(self) -> QueryResult: ...
    def fetch_columns(self) -> list[Row]: ...
    def fetch_registry_models(self) -> list[Row]: ...
    def fetch_test_log(self, batch_version: str) -> list[Row]: ...
    def list_semantic_views(self) -> list[Row]: ...
    def describe_semantic_view(self, schema: str, name: str) -> list[Row]: ...
