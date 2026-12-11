"""Loads the contract tables from the configured source, with provenance (shared by M7 and M9)."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from ..contracts import ENTITY_TABLES, RELATIONSHIPS_SCHEMA, RELATIONSHIPS_TABLE
from ..deps import AppContext
from ..schemas import Provenance


def load_tables(c: AppContext) -> tuple[dict[str, list[dict[str, Any]]], Provenance]:
    limit = c.settings.quality_max_rows
    db = c.settings.snowflake_database
    tables: dict[str, list[dict[str, Any]]] = {}
    objects, truncated = [], False
    for t in ENTITY_TABLES.values():
        res = c.repo.fetch_entities(t, limit)
        tables[t.table] = res.rows
        objects.append(t.fqn(db))
        truncated |= res.truncated
    rel = c.repo.fetch_relationships(limit)
    tables[RELATIONSHIPS_TABLE] = rel.rows
    objects.append(f"{db}.{RELATIONSHIPS_SCHEMA}.{RELATIONSHIPS_TABLE}")
    truncated |= rel.truncated
    notes = (
        ["LOCAL DEVELOPMENT FIXTURE: synthetic data, not read from Snowflake."] if c.repo.source == "fixture" else []
    )
    if truncated:
        notes.append(f"At least one table has more than {limit} rows; only the first {limit} were checked.")
    prov = Provenance(
        source=c.repo.source,
        generated_at=datetime.now(UTC).isoformat(timespec="seconds"),
        objects=objects,
        truncated=truncated,
        notes=notes,
    )
    return tables, prov
