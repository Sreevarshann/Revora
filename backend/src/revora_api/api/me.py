from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel

from ..auth.authenticators import Forbidden
from ..auth.model import Principal
from ..auth.policy import bearer_token, current_principal
from ..deps import AppContext, ctx
from ..services.preferences import ExplorerMode, Preferences, Theme

router = APIRouter(prefix="/api/v1/me", tags=["me"])


class PreferencesBody(BaseModel):
    theme: Theme = "system"
    explorer_mode: ExplorerMode = "simple"


def _signed_in(p: Principal = Depends(current_principal)) -> Principal:
    if p.method == "anonymous":
        raise Forbidden("Sign in to keep preferences.", details={"required_role": "signed_in"})
    return p


@router.get("/preferences", response_model=PreferencesBody, summary="Your display preferences")
def get_preferences(
    request: Request, c: AppContext = Depends(ctx), p: Principal = Depends(_signed_in)
) -> PreferencesBody:
    prefs = c.preferences.get(p.subject, bearer_token(request))
    return PreferencesBody(theme=prefs.theme, explorer_mode=prefs.explorer_mode)


@router.post("/preferences", response_model=PreferencesBody, summary="Save your display preferences")
def save_preferences(
    body: PreferencesBody, request: Request, c: AppContext = Depends(ctx), p: Principal = Depends(_signed_in)
) -> PreferencesBody:
    saved = c.preferences.put(p.subject, Preferences(body.theme, body.explorer_mode), bearer_token(request))
    return PreferencesBody(theme=saved.theme, explorer_mode=saved.explorer_mode)
