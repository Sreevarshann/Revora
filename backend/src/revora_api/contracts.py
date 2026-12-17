"""Data contract for the Snowflake objects Revora reads.

Verified columns: CORE.INCIDENTS (batch 003 V01) and, since 2026-12-16, the id, label and
relationship columns that Revora and the live R2RML mapping read, confirmed against Snowflake's
INFORMATION_SCHEMA through GET /api/v1/system/contract on the live service identity (the opt-in
`test_snowflake_live.py::test_live_mapping_columns_exist` repeats the check). Column names are
still resolved at runtime from candidate lists, so the labelled fixture (which uses older names
such as TITLE and SOURCE_ENTITY_ID) keeps working; those fixture names stay candidates.

Every identifier here is a constant. No identifier is ever taken from a request.
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from typing import Any

from .errors import DataContractMismatch

_IDENT = re.compile(r"^[A-Z_][A-Z0-9_]*$")


def _fqn(*parts: str) -> str:
    for p in parts:
        if not _IDENT.match(p):
            raise ValueError(f"unsafe identifier in contract: {p!r}")
    return ".".join(parts)


@dataclass(frozen=True)
class EntityTable:
    class_name: str
    schema: str
    table: str
    id_columns: tuple[str, ...]
    label_columns: tuple[str, ...]
    verified_columns: tuple[str, ...] = ()

    def fqn(self, database: str) -> str:
        return _fqn(database, self.schema, self.table)


ENTITY_TABLES: dict[str, EntityTable] = {
    t.class_name: t
    for t in (
        EntityTable(
            "Department",
            "CORE",
            "DEPARTMENTS",
            ("DEPARTMENT_ID", "ID"),
            ("DEPARTMENT_NAME", "NAME"),
            verified_columns=("DEPARTMENT_ID", "DEPARTMENT_NAME"),
        ),
        EntityTable(
            "Application",
            "CORE",
            "APPLICATIONS",
            ("APPLICATION_ID", "APP_ID", "ID"),
            ("APPLICATION_NAME", "APP_NAME", "NAME"),
            verified_columns=("APPLICATION_ID", "APPLICATION_NAME"),
        ),
        EntityTable(
            "CloudResource",
            "CORE",
            "CLOUD_RESOURCES",
            ("RESOURCE_ID", "CLOUD_RESOURCE_ID", "ID"),
            ("RESOURCE_NAME", "NAME"),
            verified_columns=("RESOURCE_ID", "RESOURCE_NAME"),
        ),
        EntityTable(
            "Incident",
            "CORE",
            "INCIDENTS",
            ("INCIDENT_ID",),
            ("INCIDENT_TITLE", "TITLE", "INCIDENT_ID"),  # TITLE: the fixture's older name
            verified_columns=("INCIDENT_ID", "INCIDENT_TITLE", "APPLICATION_ID", "SEVERITY", "STATUS", "OPENED_AT"),
        ),
    )
}

INCIDENT_COLUMNS = ("INCIDENT_ID", "APPLICATION_ID", "SEVERITY", "STATUS", "OPENED_AT")  # verified (V01)
RESOLVED_STATUSES = ("RESOLVED", "CLOSED")  # SERVICE_HEALTH_V2 rule
SEVERITIES = ("CRITICAL", "HIGH", "MEDIUM", "LOW")
# Lifecycle vocabulary accepted by batch 003's V01 source-contract gate. A status outside it would
# silently count as unresolved under the RESOLVED_STATUSES rule, so the data contract checks it too.
INCIDENT_STATUSES = (
    "OPEN",
    "NEW",
    "ACKNOWLEDGED",
    "ASSIGNED",
    "INVESTIGATING",
    "IDENTIFIED",
    "IN_PROGRESS",
    "MITIGATED",
    "MONITORING",
    "ON_HOLD",
    "RESOLVED",
    "CLOSED",
)

RELATIONSHIPS_SCHEMA, RELATIONSHIPS_TABLE = "ONTOLOGY", "ENTITY_RELATIONSHIPS"
# The live view's columns (INFORMATION_SCHEMA, 2026-12-16); the fixture uses the *_ENTITY_* names.
RELATIONSHIP_VERIFIED_COLUMNS = ("SOURCE_CLASS", "SOURCE_ID", "RELATIONSHIP", "TARGET_CLASS", "TARGET_ID")
RELATIONSHIP_CANDIDATES: dict[str, tuple[str, ...]] = {
    "source_type": (
        "SOURCE_ENTITY_TYPE",
        "SOURCE_TYPE",
        "SOURCE_CLASS",
        "FROM_ENTITY_TYPE",
        "FROM_TYPE",
        "SUBJECT_TYPE",
    ),
    "source_id": ("SOURCE_ENTITY_ID", "SOURCE_ID", "FROM_ENTITY_ID", "FROM_ID", "SUBJECT_ID"),
    "relationship": ("RELATIONSHIP_TYPE", "RELATIONSHIP", "PREDICATE", "RELATION_TYPE", "RELATION"),
    "target_type": ("TARGET_ENTITY_TYPE", "TARGET_TYPE", "TARGET_CLASS", "TO_ENTITY_TYPE", "TO_TYPE", "OBJECT_TYPE"),
    "target_id": ("TARGET_ENTITY_ID", "TARGET_ID", "TO_ENTITY_ID", "TO_ID", "OBJECT_ID"),
}

GOVERNANCE_SCHEMA = "GOVERNANCE"
REGISTRY_TABLE = "OSSIE_MODEL_REGISTRY"  # created by batch 002 (verified DDL)
TEST_LOG_TABLE = "OSSIE_RT_TEST_LOG"  # created by batch 002 (verified DDL)

# Entity-type spellings accepted in relationship rows -> ontology class name.
TYPE_ALIASES: dict[str, str] = {
    "DEPARTMENT": "Department",
    "DEPARTMENTS": "Department",
    "DEPT": "Department",
    "APPLICATION": "Application",
    "APPLICATIONS": "Application",
    "APP": "Application",
    "CLOUD_RESOURCE": "CloudResource",
    "CLOUDRESOURCE": "CloudResource",
    "CLOUD_RESOURCES": "CloudResource",
    "RESOURCE": "CloudResource",
    "INCIDENT": "Incident",
    "INCIDENTS": "Incident",
}


def normalize_type(value: Any) -> str | None:
    if value is None:
        return None
    key = re.sub(r"[\s-]+", "_", str(value).strip()).upper()
    return TYPE_ALIASES.get(key) or TYPE_ALIASES.get(key.replace("_", ""))


def resolve_column(columns: Iterable[str], candidates: tuple[str, ...], *, what: str) -> str:
    upper = {c.upper(): c for c in columns}
    for cand in candidates:
        if cand in upper:
            return upper[cand]
    raise DataContractMismatch(
        f"Could not find a column for {what}.",
        details={"expected_one_of": list(candidates), "available": sorted(upper)},
    )


def resolve_relationship_columns(columns: Iterable[str]) -> dict[str, str]:
    cols = list(columns)
    return {k: resolve_column(cols, v, what=f"relationship {k}") for k, v in RELATIONSHIP_CANDIDATES.items()}


def first_present(row: Mapping[str, Any], candidates: tuple[str, ...]) -> str | None:
    upper = {k.upper(): k for k in row}
    for c in candidates:
        if c in upper and row[upper[c]] not in (None, ""):
            return upper[c]
    return None
