"""Fixture repository for local UI development and tests ONLY.

Every response built from it carries provenance.source = "fixture", and the settings
refuse it in production. It serves a synthetic dataset whose counts deliberately differ
from REVORA_DB so it can't be mistaken for live data."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Literal

from ..contracts import INCIDENT_COLUMNS, RESOLVED_STATUSES, EntityTable
from ..errors import DataSourceNotConfigured, NotFound
from .base import IncidentFilter, QueryResult, Row

DEFAULT_FIXTURE = Path(__file__).resolve().parent.parent / "fixtures" / "dev_dataset.json"


class FixtureRepository:
    source: Literal["fixture"] = "fixture"

    def __init__(self, path: Path = DEFAULT_FIXTURE, data: dict[str, Any] | None = None) -> None:
        self.data: dict[str, Any] = data if data is not None else json.loads(path.read_text(encoding="utf-8"))

    def _table(self, name: str) -> list[Row]:
        return [dict(r) for r in self.data.get(name, [])]

    def ping(self) -> Row:
        return {"ROLE": None, "WAREHOUSE": None, "VERSION": "fixture"}

    def fetch_entities(self, table: EntityTable, limit: int) -> QueryResult:
        rows = self._table(table.table)
        return QueryResult(rows[:limit], len(rows) > limit, list(rows[0]) if rows else [])

    def fetch_relationships(self, limit: int) -> QueryResult:
        rows = self._table("ENTITY_RELATIONSHIPS")
        return QueryResult(rows[:limit], len(rows) > limit, list(rows[0]) if rows else [])

    def fetch_incidents(self, flt: IncidentFilter, limit: int) -> QueryResult:
        rows = [{c: r.get(c) for c in INCIDENT_COLUMNS} for r in self._table("INCIDENTS")]
        if flt.severity:
            rows = [r for r in rows if str(r["SEVERITY"]).upper() == flt.severity.upper()]
        if flt.status:
            rows = [r for r in rows if str(r["STATUS"]).upper() == flt.status.upper()]
        if flt.application_id:
            rows = [r for r in rows if str(r["APPLICATION_ID"]) == flt.application_id]
        # Same order as the Snowflake query: OPENED_AT DESC NULLS LAST, then INCIDENT_ID ascending.
        # Two stable sorts, because the tie-breaker runs the opposite way to the primary key.
        rows.sort(key=lambda r: str(r["INCIDENT_ID"]))
        rows.sort(key=lambda r: (r["OPENED_AT"] is not None, str(r["OPENED_AT"] or "")), reverse=True)
        return QueryResult(rows[:limit], len(rows) > limit, list(INCIDENT_COLUMNS))

    def incident_summary(self) -> Row:
        rows = self._table("INCIDENTS")

        def unresolved(r: Row) -> bool:
            return str(r.get("STATUS") or "").upper() not in RESOLVED_STATUSES

        def sev(r: Row, s: str) -> bool:
            return str(r.get("SEVERITY") or "").upper() == s

        return {
            "TOTAL_INCIDENTS": len(rows),
            "UNRESOLVED_INCIDENTS": sum(unresolved(r) for r in rows),
            "RESOLVED_INCIDENTS": sum(not unresolved(r) for r in rows),
            "CRITICAL_INCIDENTS": sum(sev(r, "CRITICAL") for r in rows),
            "HIGH_INCIDENTS": sum(sev(r, "HIGH") for r in rows),
            "MEDIUM_INCIDENTS": sum(sev(r, "MEDIUM") for r in rows),
            "LOW_INCIDENTS": sum(sev(r, "LOW") for r in rows),
            "UNRESOLVED_CRITICAL_INCIDENTS": sum(sev(r, "CRITICAL") and unresolved(r) for r in rows),
        }

    def incident_summary_result(self) -> QueryResult:
        row = self.incident_summary()
        return QueryResult([row], False, list(row))

    def semantic_view_metrics(self) -> QueryResult:
        # No fixture stand-in: a native semantic-view answer must come from Snowflake or not at all.
        raise DataSourceNotConfigured(
            "Native semantic view queries need the Snowflake data source; the fixture has no semantic views."
        )

    def fetch_columns(self) -> list[Row]:
        out: list[Row] = []
        for schema, table in (
            ("CORE", "DEPARTMENTS"),
            ("CORE", "APPLICATIONS"),
            ("CORE", "CLOUD_RESOURCES"),
            ("CORE", "INCIDENTS"),
            ("ONTOLOGY", "ENTITY_RELATIONSHIPS"),
        ):
            rows = self._table(table)
            for pos, col in enumerate(rows[0] if rows else [], start=1):
                out.append(
                    {
                        "TABLE_SCHEMA": schema,
                        "TABLE_NAME": table,
                        "COLUMN_NAME": col,
                        "DATA_TYPE": "TEXT",
                        "ORDINAL_POSITION": pos,
                    }
                )
        return out

    def fetch_registry_models(self) -> list[Row]:
        return []  # the fixture has no Snowflake registry; Studio reads Git models instead

    def fetch_test_log(self, batch_version: str) -> list[Row]:
        return []

    def list_semantic_views(self) -> list[Row]:
        return []

    def describe_semantic_view(self, schema: str, name: str) -> list[Row]:
        raise NotFound("Semantic views are not available from the fixture data source.")
