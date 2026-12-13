"""Executable data contract: quality checks over the tables Revora reads (M7).

The checks come only from `contracts.py` (id and label candidates, the five verified INCIDENTS
columns, the severity vocabulary, relationship column candidates) and from the ontology's
relationship codes. No column is invented here.

| Code | Table(s) | Severity | Check |
|------|----------|----------|-------|
| Q001 | entity tables | error | An id column from the contract's candidates is present |
| Q002 | entity tables | error | Id is not null or blank |
| Q003 | entity tables | error | Id is unique within the table |
| Q004 | entity tables | warning | A label column is present and not blank |
| Q005 | INCIDENTS | error | SEVERITY is CRITICAL / HIGH / MEDIUM / LOW (case-insensitive, as in the semantic view) |
| Q006 | INCIDENTS | error | STATUS is not blank |
| Q007 | INCIDENTS | error | OPENED_AT parses as an ISO-8601 timestamp |
| Q008 | INCIDENTS | error | APPLICATION_ID references an existing application |
| Q009 | ENTITY_RELATIONSHIPS | error | Source and target types are known entity types |
| Q010 | ENTITY_RELATIONSHIPS | warning | RELATIONSHIP_TYPE maps to an ontology property (same as G003) |
| Q011 | ENTITY_RELATIONSHIPS | error | Source and target ids exist in their entity tables |
| Q012 | ENTITY_RELATIONSHIPS | warning | No duplicate (source, relationship, target) rows |
| Q013 | all | warning | No cell starts with a spreadsheet formula trigger (= + - @ tab CR) |

Q013 is defence in depth: Revora never evaluates cells, but rows can be exported to CSV.
A value that is numeric, such as "-5", is not flagged.
"""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from ..contracts import (
    ENTITY_TABLES,
    INCIDENT_STATUSES,
    RELATIONSHIP_CANDIDATES,
    SEVERITIES,
    first_present,
    normalize_type,
)
from .ontology import Ontology

Row = Mapping[str, Any]
RELATIONSHIPS = "ENTITY_RELATIONSHIPS"
TABLE_CLASS = {t.table: t.class_name for t in ENTITY_TABLES.values()}
TABLES = (*TABLE_CLASS, RELATIONSHIPS)
MAX_SAMPLES = 5
FORMULA = re.compile(r"^[=+\-@\t\r]")
NUMBER = re.compile(r"^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$")

CHECKS: dict[str, tuple[str, str]] = {
    "Q001": ("error", "An id column from the contract is present"),
    "Q002": ("error", "Ids are not null or blank"),
    "Q003": ("error", "Ids are unique"),
    "Q004": ("warning", "Every row has a label"),
    "Q005": ("error", "SEVERITY is CRITICAL, HIGH, MEDIUM or LOW"),
    "Q006": ("error", "STATUS is not blank"),
    "Q007": ("error", "OPENED_AT is an ISO-8601 timestamp"),
    "Q008": ("error", "APPLICATION_ID references an existing application"),
    "Q009": ("error", "Relationship endpoint types are known entity types"),
    "Q010": ("warning", "RELATIONSHIP_TYPE maps to an ontology property"),
    "Q011": ("error", "Relationship endpoints exist"),
    "Q012": ("warning", "No duplicate relationship rows"),
    "Q013": ("warning", "No formula-like cells (CSV injection)"),
    "Q014": ("error", "STATUS is a known lifecycle value (the batch 003 V01 vocabulary)"),
}


@dataclass
class CheckResult:
    code: str
    table: str
    severity: str
    description: str
    checked: int = 0
    failed: int = 0
    samples: list[str] = field(default_factory=list)
    failed_rows: set[int] = field(default_factory=set, repr=False)

    @property
    def passed(self) -> bool:
        return self.failed == 0

    def fail(self, row_index: int, sample: str) -> None:
        self.failed += 1
        self.failed_rows.add(row_index)
        if len(self.samples) < MAX_SAMPLES:
            self.samples.append(sample[:200])


@dataclass
class QualityReport:
    checks: list[CheckResult]
    rows: dict[str, int]

    @property
    def errors(self) -> int:
        return sum(c.failed for c in self.checks if c.severity == "error")

    @property
    def warnings(self) -> int:
        return sum(c.failed for c in self.checks if c.severity == "warning")

    def rejected_rows(self, table: str) -> set[int]:
        out: set[int] = set()
        for c in self.checks:
            if c.table == table and c.severity == "error":
                out |= c.failed_rows
        return out


def _blank(v: Any) -> bool:
    return v is None or str(v).strip() == ""


def _get(row: Row, column: str | None) -> Any:
    if column is None:
        return None
    upper = {k.upper(): k for k in row}
    k = upper.get(column.upper())
    return None if k is None else row[k]


def _column(rows: Sequence[Row], candidates: Iterable[str]) -> str | None:
    present = {k.upper() for r in rows[:50] for k in r}
    return next((c for c in candidates if c in present), None)


def _ts(v: Any) -> bool:
    try:
        datetime.fromisoformat(str(v).strip().replace("Z", "+00:00"))
    except ValueError:
        return False
    return True


def entity_ids(table: str, rows: Sequence[Row]) -> set[str]:
    t = ENTITY_TABLES[TABLE_CLASS[table]]
    col = _column(rows, t.id_columns)
    return {str(_get(r, col)).strip() for r in rows if not _blank(_get(r, col))} if col else set()


def check_tables(
    tables: Mapping[str, Sequence[Row]],
    onto: Ontology,
    *,
    reference_ids: Mapping[str, set[str]] | None = None,
) -> QualityReport:
    """Run every applicable check. `reference_ids` (class name → ids) adds ids that exist outside
    `tables`, e.g. the currently loaded data when a dry-run batch holds a single table."""
    results: dict[tuple[str, str], CheckResult] = {}

    def res(code: str, table: str) -> CheckResult:
        key = (code, table)
        if key not in results:
            sev, desc = CHECKS[code]
            results[key] = CheckResult(code, table, sev, desc)
        return results[key]

    known: dict[str, set[str]] = {c: set(v) for c, v in (reference_ids or {}).items()}
    for table, rows in tables.items():
        if table in TABLE_CLASS:
            known.setdefault(TABLE_CLASS[table], set()).update(entity_ids(table, rows))

    for table, rows in tables.items():
        for i, r in enumerate(rows):
            q13 = res("Q013", table)
            q13.checked += 1
            bad = [k for k, v in r.items() if isinstance(v, str) and FORMULA.match(v) and not NUMBER.match(v.strip())]
            if bad:
                q13.fail(i, f"row {i + 1}: {', '.join(sorted(bad))}")

        if table in TABLE_CLASS:
            t = ENTITY_TABLES[TABLE_CLASS[table]]
            id_col = _column(rows, t.id_columns)
            q1 = res("Q001", table)
            q1.checked = 1
            if id_col is None and rows:
                q1.fail(0, f"expected one of {', '.join(t.id_columns)}")
                continue
            label_col = _column(rows, t.label_columns)
            seen: Counter[str] = Counter()
            for i, r in enumerate(rows):
                v = _get(r, id_col)
                q2 = res("Q002", table)
                q2.checked += 1
                if _blank(v):
                    q2.fail(i, f"row {i + 1}")
                    continue
                seen[str(v).strip()] += 1
                q4 = res("Q004", table)
                q4.checked += 1
                if _blank(_get(r, label_col)):
                    q4.fail(i, str(v))
            q3 = res("Q003", table)
            q3.checked = len(rows)
            for i, r in enumerate(rows):
                v = _get(r, id_col)
                if not _blank(v) and seen[str(v).strip()] > 1:
                    q3.fail(i, str(v))
            if table == "INCIDENTS":
                _incident_checks(rows, res, known.get("Application"))
        elif table == RELATIONSHIPS:
            _relationship_checks(rows, res, onto, known)

    order = list(CHECKS)
    checks = sorted(
        results.values(), key=lambda c: (TABLES.index(c.table) if c.table in TABLES else 99, order.index(c.code))
    )
    return QualityReport(checks, {t: len(r) for t, r in tables.items()})


def _incident_checks(rows: Sequence[Row], res: Any, applications: set[str] | None) -> None:
    for i, r in enumerate(rows):
        ident = str(_get(r, "INCIDENT_ID") or f"row {i + 1}")
        for code, ok in (
            ("Q005", str(_get(r, "SEVERITY") or "").strip().upper() in SEVERITIES),
            ("Q006", not _blank(_get(r, "STATUS"))),
            ("Q007", not _blank(_get(r, "OPENED_AT")) and _ts(_get(r, "OPENED_AT"))),
            # A blank status is Q006's finding; Q014 judges only the values that are present.
            ("Q014", _blank(_get(r, "STATUS")) or str(_get(r, "STATUS")).strip().upper() in INCIDENT_STATUSES),
        ):
            c = res(code, "INCIDENTS")
            c.checked += 1
            if not ok:
                c.fail(i, ident)
        if applications is not None:
            c = res("Q008", "INCIDENTS")
            c.checked += 1
            if str(_get(r, "APPLICATION_ID") or "").strip() not in applications:
                c.fail(i, f"{ident} → {_get(r, 'APPLICATION_ID')}")


def _relationship_checks(rows: Sequence[Row], res: Any, onto: Ontology, known: Mapping[str, set[str]]) -> None:
    cols = {k: first_present(rows[0], v) if rows else None for k, v in RELATIONSHIP_CANDIDATES.items()}
    seen: Counter[tuple[str, str, str]] = Counter()
    for i, r in enumerate(rows):
        st, tt = normalize_type(_get(r, cols["source_type"])), normalize_type(_get(r, cols["target_type"]))
        sid, tid = str(_get(r, cols["source_id"]) or "").strip(), str(_get(r, cols["target_id"]) or "").strip()
        code = str(_get(r, cols["relationship"]) or "").strip().upper()
        label = f"{sid} {code} {tid}"
        q9 = res("Q009", RELATIONSHIPS)
        q9.checked += 1
        if st is None or tt is None:
            q9.fail(i, label)
        q10 = res("Q010", RELATIONSHIPS)
        q10.checked += 1
        if onto.property_for_code(code) is None:
            q10.fail(i, label)
        if st is not None and tt is not None and st in known and tt in known:
            q11 = res("Q011", RELATIONSHIPS)
            q11.checked += 1
            if sid not in known[st] or tid not in known[tt]:
                q11.fail(i, label)
        key = (sid, code, tid)
        seen[key] += 1
        q12 = res("Q012", RELATIONSHIPS)
        q12.checked += 1
        if seen[key] > 1:
            q12.fail(i, label)
