from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends

from ..auth.model import Role
from ..auth.policy import require
from ..deps import AppContext, ctx
from ..schemas import ApplicationHealthOut, DepartmentExposureOut, IncidentImpactOut
from ..services import intelligence as intel
from .convert import prov

router = APIRouter(prefix="/api/v1/intelligence", tags=["intelligence"], dependencies=[Depends(require(Role.VIEWER))])


def _with_prov(c: AppContext, fn: Any, *args: Any) -> dict[str, Any]:
    built = c.graphs.get()
    out: dict[str, Any] = fn(built.graph, *args)
    out["provenance"] = prov(built)
    return out


@router.get("/incidents/{entity_id}/impact", response_model=IncidentImpactOut)
def incident_impact(entity_id: str, c: AppContext = Depends(ctx)) -> IncidentImpactOut:
    return IncidentImpactOut(**_with_prov(c, intel.incident_impact, entity_id, c.settings.max_graph_depth))


@router.get("/applications/{entity_id}/health", response_model=ApplicationHealthOut)
def application_health(entity_id: str, c: AppContext = Depends(ctx)) -> ApplicationHealthOut:
    return ApplicationHealthOut(**_with_prov(c, intel.application_health, entity_id, c.settings.max_graph_depth))


@router.get("/departments/{entity_id}/exposure", response_model=DepartmentExposureOut)
def department_exposure(entity_id: str, c: AppContext = Depends(ctx)) -> DepartmentExposureOut:
    return DepartmentExposureOut(**_with_prov(c, intel.department_exposure, entity_id))
