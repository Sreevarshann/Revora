from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Query

from ..auth.model import Role
from ..auth.policy import require
from ..contracts import RESOLVED_STATUSES, SEVERITIES
from ..data.base import IncidentFilter
from ..deps import AppContext, ctx
from ..errors import BadRequest
from ..schemas import IncidentListOut, IncidentOut, IncidentSummaryOut, Provenance
from ..services.graph_service import provenance_notes

router = APIRouter(prefix="/api/v1/incidents", tags=["incidents"], dependencies=[Depends(require(Role.VIEWER))])
TABLE = "CORE.INCIDENTS"


def _prov(c: AppContext, truncated: bool = False) -> Provenance:
    return Provenance(
        source=c.repo.source,
        generated_at=datetime.now(UTC).isoformat(timespec="seconds"),
        objects=[f"{c.settings.snowflake_database}.{TABLE}"],
        truncated=truncated,
        notes=provenance_notes(c.repo.source),
    )


@router.get("", response_model=IncidentListOut)
def list_incidents(
    severity: str | None = Query(None, description="CRITICAL | HIGH | MEDIUM | LOW"),
    status: str | None = Query(None, max_length=40, pattern=r"^[A-Za-z_ ]+$"),
    application_id: str | None = Query(None, max_length=64),
    limit: int = Query(100, ge=1, le=1000),
    c: AppContext = Depends(ctx),
) -> IncidentListOut:
    if severity and severity.upper() not in SEVERITIES:
        raise BadRequest("Unknown severity.", details={"allowed": list(SEVERITIES)})
    limit = min(limit, c.settings.max_rows)
    res = c.repo.fetch_incidents(IncidentFilter(severity, status, application_id), limit)
    items = [
        IncidentOut(
            incident_id=str(r["INCIDENT_ID"]),
            application_id=None if r.get("APPLICATION_ID") is None else str(r["APPLICATION_ID"]),
            severity=r.get("SEVERITY"),
            status=r.get("STATUS"),
            opened_at=None if r.get("OPENED_AT") is None else str(r["OPENED_AT"]),
            unresolved=str(r.get("STATUS") or "").upper() not in RESOLVED_STATUSES,
        )
        for r in res.rows
    ]
    return IncidentListOut(incidents=items, truncated=res.truncated, provenance=_prov(c, res.truncated))


@router.get(
    "/summary",
    response_model=IncidentSummaryOut,
    summary="SERVICE_HEALTH_V2 metric definitions evaluated on CORE.INCIDENTS",
)
def summary(c: AppContext = Depends(ctx)) -> IncidentSummaryOut:
    row = c.repo.incident_summary()
    metrics = {k.lower(): int(v or 0) for k, v in row.items()}
    resolved = ", ".join(RESOLVED_STATUSES)
    return IncidentSummaryOut(
        metrics=metrics,
        definitions={
            "total_incidents": "COUNT(incident_id)",
            "unresolved_incidents": f"SUM(CASE WHEN UPPER(status) IN ({resolved}) THEN 0 ELSE 1 END)",
            "resolved_incidents": f"SUM(CASE WHEN UPPER(status) IN ({resolved}) THEN 1 ELSE 0 END)",
            "critical/high/medium/low_incidents": "SUM(CASE WHEN UPPER(severity) = '<LEVEL>' THEN 1 ELSE 0 END)",
            "unresolved_critical_incidents": (
                "SUM(CASE WHEN UPPER(severity) = 'CRITICAL' AND "
                f"COALESCE(UPPER(status), '') NOT IN ({resolved}) THEN 1 ELSE 0 END)"
            ),
        },
        semantic_model="semantic/service_health_v2.ossie.yaml (SERVICE_HEALTH_V2)",
        computed_by=(
            "Evaluated in Python over the local development fixture with the same definitions. This is not "
            "Snowflake data."
            if c.repo.source == "fixture"
            else "Direct read-only SQL on CORE.INCIDENTS using the SERVICE_HEALTH_V2 metric expressions. The V2 "
            "semantic view is not yet created in Snowflake (batch 003 V02 is blocked), so these numbers don't come "
            "from the semantic view."
        ),
        provenance=_prov(c),
    )
