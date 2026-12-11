"""Data quality and dry-run ingestion (M7). Read-only: nothing here writes anywhere."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends

from ..auth.model import Role
from ..auth.policy import require
from ..contracts import ENTITY_TABLES, RELATIONSHIPS_SCHEMA, RELATIONSHIPS_TABLE
from ..deps import AppContext, ctx
from ..domain.ingest import parse_batch
from ..domain.quality import CHECKS, TABLE_CLASS, QualityReport, check_tables, entity_ids
from ..errors import ApiError
from ..schemas import DryRunOut, DryRunRequest, Provenance, QualityCheckOut, QualityOut

router = APIRouter(prefix="/api/v1/data", tags=["data"], dependencies=[Depends(require(Role.VIEWER))])


def _load(c: AppContext) -> tuple[dict[str, list[dict[str, Any]]], Provenance]:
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


def _checks(report: QualityReport) -> list[QualityCheckOut]:
    return [
        QualityCheckOut(
            code=r.code,
            table=r.table,
            severity=r.severity,
            description=r.description,
            passed=r.passed,
            checked=r.checked,
            failed=r.failed,
            samples=r.samples,
        )
        for r in report.checks
    ]


@router.get("/quality", response_model=QualityOut, summary="Run the executable data contract over the current source")
def quality(c: AppContext = Depends(ctx)) -> QualityOut:
    tables, prov = _load(c)
    report = check_tables(tables, c.ontology)
    return QualityOut(
        passed=report.errors == 0,
        errors=report.errors,
        warnings=report.warnings,
        rows=report.rows,
        checks=_checks(report),
        catalogue={k: v[1] for k, v in CHECKS.items()},
        provenance=prov,
    )


@router.post(
    "/dry-run",
    dependencies=[Depends(require(Role.ANALYST))],
    response_model=DryRunOut,
    summary="Check a CSV or JSON batch against the data contract and report what would load. Writes nothing.",
)
def dry_run(body: DryRunRequest, c: AppContext = Depends(ctx)) -> DryRunOut:
    rows = parse_batch(body.format, body.content, max_rows=c.settings.dry_run_max_rows)
    notes = ["Dry run: nothing was written to Snowflake, Git or anywhere else."]
    reference: dict[str, set[str]] | None = None
    ref_source: str | None = None
    try:
        current, prov = _load(c)
        ref_source = prov.source
        reference = {TABLE_CLASS[t]: entity_ids(t, r) for t, r in current.items() if t in TABLE_CLASS}
        if prov.source == "fixture":
            notes.append("Reference ids for existence checks come from the local synthetic fixture, not Snowflake.")
        if prov.truncated:
            notes.append("Reference data was truncated, so existence checks may report false misses.")
    except ApiError as exc:
        # Never fall back to other data: existence checks are skipped and the reason is stated.
        notes.append(f"Reference data unavailable ({exc.code}); existence checks (Q008, Q011) were skipped.")
    batch: dict[str, list[dict[str, Any]]] = {body.table: rows}
    report = check_tables(batch, c.ontology, reference_ids=reference if reference is not None else None)
    if reference is None:
        report.checks = [r for r in report.checks if r.code not in ("Q008", "Q011")]
    rejected = report.rejected_rows(body.table)
    existing: set[str] = set()
    if body.table in TABLE_CLASS and reference is not None:
        existing = reference.get(TABLE_CLASS[body.table], set())
    ids: list[str | None] = [None] * len(rows)
    if body.table in TABLE_CLASS:
        t = ENTITY_TABLES[TABLE_CLASS[body.table]]
        col = next((k for k in t.id_columns if rows and k in rows[0]), None)
        ids = [str(r.get(col, "")).strip() if col else None for r in rows]
    accepted = [i for i in range(len(rows)) if i not in rejected]
    would_update = sum(1 for i in accepted if ids[i] and ids[i] in existing)
    return DryRunOut(
        table=body.table,
        format=body.format,
        rows_received=len(rows),
        would_insert=len(accepted) - would_update,
        would_update=would_update,
        rejected=len(rejected),
        rejected_rows=sorted(i + 1 for i in rejected)[:100],
        errors=report.errors,
        warnings=report.warnings,
        checks=_checks(report),
        reference_source=ref_source,
        written=False,
        notes=notes,
    )
