from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse

from .. import __version__
from ..auth.model import Principal, Role
from ..auth.policy import current_principal, require
from ..contracts import (
    ENTITY_TABLES,
    RELATIONSHIP_CANDIDATES,
    RELATIONSHIP_VERIFIED_COLUMNS,
    RELATIONSHIPS_SCHEMA,
    RELATIONSHIPS_TABLE,
)
from ..deps import AppContext, ctx
from ..errors import ApiError, DataSourceNotConfigured
from ..ratelimit import Metrics
from ..schemas import ContractReport, ContractTable, Liveness, Readiness, SystemInfo, WhoAmI

router = APIRouter()


@router.get(
    "/api/v1/system/whoami",
    response_model=WhoAmI,
    tags=["system"],
    summary="The calling principal and its roles (any authenticated caller)",
)
def whoami(p: Principal = Depends(current_principal), c: AppContext = Depends(ctx)) -> WhoAmI:
    return WhoAmI(
        subject=p.subject,
        display_name=p.display_name,
        method=p.method,
        roles=[r.label for r in sorted(p.roles)],
        highest_role=p.highest.label if p.highest else None,
        auth_mode=c.settings.auth_mode,
        expires_at=p.expires_at,
    )


@router.get("/health", response_model=Liveness, tags=["system"], summary="Process liveness (no data access)")
def health() -> Liveness:
    return Liveness(status="ok", service="revora-api", version=__version__)


@router.get(
    "/health/ready",
    response_model=Readiness,
    tags=["system"],
    responses={503: {"model": Readiness}},
    summary="Data-source readiness",
)
def ready(c: AppContext = Depends(ctx)) -> Readiness | JSONResponse:
    if c.repo.source == "fixture":
        return Readiness(
            status="ok", data_source="fixture", detail="Serving the local development fixture, not Snowflake."
        )
    missing = c.settings.snowflake_missing()
    if missing:
        body = Readiness(
            status="not_configured",
            data_source="snowflake",
            missing_settings=missing,
            detail="Snowflake credentials are not configured for this backend.",
        )
        return JSONResponse(status_code=503, content=body.model_dump())
    try:
        info = c.repo.ping()
    except ApiError as exc:
        body = Readiness(status="unavailable", data_source="snowflake", detail=f"{exc.code}: {exc.message}")
        return JSONResponse(status_code=503, content=body.model_dump())
    return Readiness(
        status="ok",
        data_source="snowflake",
        # readiness is unauthenticated; account details are only shown outside production
        snowflake=None
        if c.settings.env.value == "production"
        else {"role": info.get("ROLE"), "warehouse": info.get("WAREHOUSE"), "version": info.get("VERSION")},
    )


@router.get(
    "/api/v1/system/info", response_model=SystemInfo, tags=["system"], dependencies=[Depends(require(Role.VIEWER))]
)
def info(c: AppContext = Depends(ctx)) -> SystemInfo:
    s = c.settings
    return SystemInfo(
        service="revora-api",
        version=__version__,
        env=s.env.value,
        data_source=s.data_source.value,
        snowflake_configured=not s.snowflake_missing(),
        missing_settings=s.snowflake_missing(),
        limits={
            "max_rows": s.max_rows,
            "max_graph_depth": s.max_graph_depth,
            "max_graph_nodes": s.max_graph_nodes,
            "query_timeout_seconds": s.query_timeout_seconds,
        },
        capabilities={
            "sql_execution": "none: there is no arbitrary-SQL endpoint",
            "writes": (
                "Snowflake: none (read-only role). Revora's own records only: proposals and reviews "
                "(append-only) and each user's preferences, stored in "
                + ("Supabase under row-level security" if s.supabase_url else "process memory")
            ),
            "ossie_import": "disabled: imports run only through reviewed Snowsight batches",
            "reasoning": (
                "bounded OWL 2 RL subset (class and property rules with proofs), not OWL 2 DL; traversal is separate"
            ),
            "ai": "deterministic tools only; Snowflake Cortex is not enabled (billable, needs approval)",
            "native_ontology": "RDF/OWL/SHACL run in Revora; Snowflake Business Ontology (preview) is not used",
        },
    )


@router.get(
    "/api/v1/system/contract",
    dependencies=[Depends(require(Role.VIEWER))],
    response_model=ContractReport,
    tags=["system"],
    summary="Compare the data contract with INFORMATION_SCHEMA",
)
def contract(c: AppContext = Depends(ctx)) -> ContractReport:
    if c.repo.source == "snowflake" and c.settings.snowflake_missing():
        raise DataSourceNotConfigured(
            "Snowflake access is not configured for this backend.",
            details={"missing_settings": c.settings.snowflake_missing()},
        )
    cols: dict[tuple[str, str], list[str]] = {}
    for r in c.repo.fetch_columns():
        cols.setdefault((str(r["TABLE_SCHEMA"]), str(r["TABLE_NAME"])), []).append(str(r["COLUMN_NAME"]))
    tables: list[ContractTable] = []
    for t in ENTITY_TABLES.values():
        have = cols.get((t.schema, t.table), [])
        resolved, errors = {}, []
        for what, cands in (("id", t.id_columns), ("label", t.label_columns)):
            hit = next((x for x in cands if x in have), None)
            if hit:
                resolved[what] = hit
            elif what == "id":
                errors.append(f"no id column among {list(cands)}")
        tables.append(
            ContractTable(
                table=f"{t.schema}.{t.table}",
                present=bool(have),
                columns=have,
                verified_columns=list(t.verified_columns),
                missing_verified=[x for x in t.verified_columns if x not in have],
                resolved=resolved,
                errors=errors if have else ["table not visible"],
            )
        )
    have = cols.get((RELATIONSHIPS_SCHEMA, RELATIONSHIPS_TABLE), [])
    resolved, errors = {}, []
    for role, cands in RELATIONSHIP_CANDIDATES.items():
        hit = next((x for x in cands if x in have), None)
        if hit:
            resolved[role] = hit
        else:
            errors.append(f"no {role} column among {list(cands)}")
    tables.append(
        ContractTable(
            table=f"{RELATIONSHIPS_SCHEMA}.{RELATIONSHIPS_TABLE}",
            present=bool(have),
            columns=have,
            verified_columns=list(RELATIONSHIP_VERIFIED_COLUMNS),
            missing_verified=[x for x in RELATIONSHIP_VERIFIED_COLUMNS if x not in have],
            resolved=resolved,
            errors=errors if have else ["table not visible"],
        )
    )
    return ContractReport(
        data_source=c.repo.source,
        tables=tables,
        note=(
            "Verified columns were confirmed against INFORMATION_SCHEMA (CORE.INCIDENTS by batch 003 V01; the "
            "id, label and relationship columns on 2026-12-16). Other columns are resolved from candidate names."
            + (
                " FIXTURE: these columns describe the local fixture, not Snowflake."
                if c.repo.source == "fixture"
                else ""
            )
        ),
    )


@router.get(
    "/api/v1/system/metrics",
    dependencies=[Depends(require(Role.ADMIN))],
    tags=["system"],
    summary="In-process request metrics by route template (administrator)",
)
def metrics(request: Request) -> dict[str, object]:
    m: Metrics = request.app.state.metrics
    return {**m.snapshot(), "scope": "this process only; counters reset on restart"}
