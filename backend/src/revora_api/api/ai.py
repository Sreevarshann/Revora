"""AI boundary (M9): status, the typed tool catalogue, and direct tool execution with no model."""

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, Path
from pydantic import ValidationError

from ..ai.guard import wrap_untrusted
from ..ai.provider import UnavailableProvider
from ..ai.tools import TOOLS, describe
from ..auth.authenticators import Forbidden
from ..auth.model import Principal, Role
from ..auth.policy import require
from ..deps import AppContext, ctx
from ..errors import ApiError, NotFound
from ..logging_setup import log
from ..ratelimit import expensive
from ..schemas import AiStatusOut, AiToolCallRequest, AiToolOut, AiToolResultOut

router = APIRouter(prefix="/api/v1/ai", tags=["ai"], dependencies=[Depends(require(Role.VIEWER))])
AUDIT = logging.getLogger("revora.audit")
REQUIRE_ANALYST = require(Role.ANALYST)
POLICY = [
    "No model provider is enabled; nothing is sent to any AI service.",
    "Tools are read-only wrappers over deterministic Revora services. There are no write tools and no SQL tools.",
    "Every tool checks the caller's role, validates typed arguments (unknown keys are rejected) and caps its rows.",
    "Tool output is wrapped as untrusted data, with hidden characters removed and instruction-like text flagged.",
]


class ToolArgumentsInvalid(ApiError):
    status_code = 422
    code = "TOOL_ARGUMENTS_INVALID"


@router.get("/status", response_model=AiStatusOut, summary="Is an AI assistant available? (No.)")
def status(c: AppContext = Depends(ctx)) -> AiStatusOut:
    p = UnavailableProvider()
    return AiStatusOut(
        provider=c.settings.ai_provider, available=p.available, reason=p.reason, tools=len(TOOLS), policy=POLICY
    )


@router.get("/tools", response_model=list[AiToolOut], summary="Typed, read-only tool catalogue")
def tools() -> list[AiToolOut]:
    return [AiToolOut(**t) for t in describe()]


@router.post(
    "/tools/{name}",
    dependencies=[Depends(expensive)],
    response_model=AiToolResultOut,
    summary="Run one tool directly (no model involved) to inspect exactly what a model would receive",
)
def call_tool(
    body: AiToolCallRequest,
    name: str = Path(max_length=64, pattern=r"^[a-z_]+$"),
    c: AppContext = Depends(ctx),
    principal: Principal = Depends(REQUIRE_ANALYST),
) -> AiToolResultOut:
    tool = TOOLS.get(name)
    if tool is None:
        raise NotFound("Unknown tool.", details={"name": name, "available": sorted(TOOLS)})
    if not principal.has(tool.min_role):
        raise Forbidden("Your role does not allow this tool.", details={"required_role": tool.min_role.label})
    try:
        args = tool.args.model_validate(body.arguments)
    except ValidationError as exc:
        problems = [{"field": ".".join(map(str, e["loc"])), "message": e["msg"]} for e in exc.errors()[:10]]
        raise ToolArgumentsInvalid("The tool arguments are invalid.", details={"errors": problems}) from exc
    result = wrap_untrusted(tool.name, tool.run(c, args), max_bytes=c.settings.ai_max_tool_output_bytes)
    log(
        AUDIT,
        logging.INFO,
        "ai_tool_called",
        tool=tool.name,
        subject=principal.subject,
        argument_keys=sorted(body.arguments),
        signals=sorted(result["signals"]),
        truncated=result["truncated"],
    )
    return AiToolResultOut(**result)
