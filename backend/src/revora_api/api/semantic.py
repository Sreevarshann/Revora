from __future__ import annotations

import logging
import re
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends, Query, Request, Response

from ..auth.model import Principal, Role
from ..auth.policy import bearer_token, require
from ..deps import AppContext, ctx
from ..errors import ApiError, BadRequest, DataSourceNotConfigured, NotFound
from ..logging_setup import log
from ..ossie import roundtrip
from ..ossie.checker import compare_texts, validate_text
from ..ossie.diff import diff_models, pair_models, summarize_changes, summarize_compatibility
from ..ossie.guards import dicts
from ..ossie.library import parse
from ..ossie.proposals import PROPOSAL_ID, Proposal, Review, sha256
from ..ossie.untrusted import check_untrusted_yaml
from ..ratelimit import expensive
from ..schemas import (
    CompareOut,
    CompareRequest,
    ModelDetailOut,
    ModelEntryOut,
    ModelLibraryOut,
    ModelPairDiff,
    ProposalDetailOut,
    ProposalDiffOut,
    ProposalHistoryOut,
    ProposalOut,
    ProposalRequest,
    Provenance,
    ReviewHistoryOut,
    ReviewOut,
    ReviewRequest,
    RoundTripOut,
    SemanticViewDetailOut,
    SemanticViewOut,
    SemanticViewsOut,
    ValidateRequest,
    ValidationOut,
    ValidationSummary,
)

router = APIRouter(prefix="/api/v1/semantic", tags=["semantic"], dependencies=[Depends(require(Role.VIEWER))])
PROTECTED = {"SERVICE_HEALTH", "SERVICE_HEALTH_OSSIE_TEST"}


@router.get("/models", response_model=ModelLibraryOut, summary="Ossie model library (Git + registry)")
def models(c: AppContext = Depends(ctx)) -> ModelLibraryOut:
    entries, reg_err = c.library.entries()
    notes = []
    if c.repo.source != "snowflake":
        status = "not_applicable"
        notes.append("The Snowflake model registry is only read when REVORA_DATA_SOURCE=snowflake.")
    elif reg_err:
        status = f"unavailable ({reg_err})"
        notes.append("Showing Git-tracked models only; the Snowflake registry could not be read.")
    else:
        status = "ok"
    return ModelLibraryOut(
        models=[ModelEntryOut.model_validate(c.library.describe(e)) for e in entries],
        registry_status=status,
        notes=notes,
    )


@router.get("/models/{model_id:path}", response_model=ModelDetailOut)
def model(model_id: str, c: AppContext = Depends(ctx)) -> ModelDetailOut:
    e = c.library.get(model_id)
    d = c.library.describe(e, include_validation=False)
    v = validate_text(e.text, c.settings.ossie_schema_path)
    return ModelDetailOut(
        **d,
        validation=ValidationSummary(
            status=v["status"], error_count=v["error_count"], warning_count=v["warning_count"]
        ),
        yaml=e.text,
        document=parse(e.text),
        validation_report=ValidationOut(**v),
    )


@router.post(
    "/validate",
    dependencies=[Depends(require(Role.ANALYST)), Depends(expensive)],
    response_model=ValidationOut,
    summary="Validate Ossie YAML against the pinned 0.1.1 schema and Revora lint (no execution)",
)
def validate(body: ValidateRequest, c: AppContext = Depends(ctx)) -> ValidationOut:
    check_untrusted_yaml(body.yaml)
    return ValidationOut(**validate_text(body.yaml, c.settings.ossie_schema_path))


def _text(c: AppContext, model_id: str | None, text: str | None, side: str) -> tuple[str, str]:
    if bool(model_id) == bool(text):
        raise BadRequest(f"Provide exactly one of {side}_id or {side}_yaml.")
    if model_id:
        return model_id, c.library.get(model_id).text
    check_untrusted_yaml(str(text), field=f"{side}_yaml")
    return f"{side}:inline", str(text)


def _structural(a_text: str, b_text: str) -> tuple[list[ModelPairDiff], list[str], list[str]]:
    a_doc, b_doc = parse(a_text), parse(b_text)
    pairs = pair_models(a_doc, b_doc)
    paired_a = {str(x.get("name")) for x, _ in pairs}
    paired_b = {str(y.get("name")) for _, y in pairs}
    out = []
    for x, y in pairs:
        ch = diff_models(x, y)
        out.append(
            ModelPairDiff.model_validate(
                {
                    "a_model": x.get("name"),
                    "b_model": y.get("name"),
                    "changes": ch,
                    "counts": summarize_changes(ch),
                    "compatibility": summarize_compatibility(ch),
                }
            )
        )
    unpaired_a = sorted(
        str(m.get("name")) for m in dicts(a_doc.get("semantic_model")) if str(m.get("name")) not in paired_a
    )
    unpaired_b = sorted(
        str(m.get("name")) for m in dicts(b_doc.get("semantic_model")) if str(m.get("name")) not in paired_b
    )
    return out, unpaired_a, unpaired_b


@router.post(
    "/compare",
    dependencies=[Depends(require(Role.ANALYST)), Depends(expensive)],
    response_model=CompareOut,
    summary="Structural + metric-preservation comparison",
)
def compare(body: CompareRequest, c: AppContext = Depends(ctx)) -> CompareOut:
    for side, mid, txt in (("a", body.a_id, body.a_yaml), ("b", body.b_id, body.b_yaml)):
        if bool(mid) == bool(txt):
            raise BadRequest(f"Provide exactly one of {side}_id or {side}_yaml.")
    a_name, a_text = _text(c, body.a_id, body.a_yaml, "a")
    b_name, b_text = _text(c, body.b_id, body.b_yaml, "b")
    out_pairs, unpaired_a, unpaired_b = _structural(a_text, b_text)
    validator = compare_texts(a_text, b_text, body.mode)
    return CompareOut(
        a=a_name,
        b=b_name,
        mode=body.mode,
        identical_text=a_text == b_text,
        pairs=out_pairs,
        unpaired_a=unpaired_a,
        unpaired_b=unpaired_b,
        validator=ValidationOut(**validator),
        equivalent=validator.get("details", {}).get("equivalent"),
    )


# ------------------------------------------------------------------ proposals (M6)
AUDIT = logging.getLogger("revora.audit")
REQUIRE_EDITOR = require(Role.EDITOR)
REQUIRE_ADMIN = require(Role.ADMIN)
STORAGE_SUPABASE = (
    "Supabase Postgres (durable; immutable rows enforced by row-level security; never written to Snowflake or Git)"
)
STORAGE_MEMORY = "process memory (bounded; lost on restart; never written to Snowflake or Git)"
STORAGE_LOG = (
    "local append-only log (development only; checksummed and verified on start; never written to Snowflake or Git)"
)


def _storage(c: AppContext) -> str:
    # The file path is a server detail and is never returned.
    if c.settings.supabase_url is not None:
        return STORAGE_SUPABASE
    return STORAGE_LOG if c.proposals.persistent else STORAGE_MEMORY


class ProposalInvalid(ApiError):
    status_code = 422
    code = "PROPOSAL_INVALID"


class ParentChanged(ApiError):
    status_code = 409
    code = "PARENT_CHANGED"


class BaseChanged(ApiError):
    status_code = 409
    code = "BASE_CHANGED"


def _proposal_out(p: Proposal, c: AppContext, *, created: bool = True) -> ProposalOut:
    v = p.validation
    return ProposalOut(
        id=p.id,
        root_model_id=p.root_model_id,
        parent_id=p.parent_id,
        parent_sha256=p.parent_sha256,
        sha256=p.sha256,
        generation=p.generation,
        author=p.author,
        message=p.message,
        created_at=p.created_at,
        validation=ValidationSummary(
            status=v["status"], error_count=v["error_count"], warning_count=v["warning_count"]
        ),
        created=created,
        storage=_storage(c),
    )


def _parent_text(c: AppContext, p: Proposal) -> str:
    text = c.proposals.get(p.parent_id).text if PROPOSAL_ID.match(p.parent_id) else c.library.get(p.parent_id).text
    if sha256(text) != p.parent_sha256:
        raise ParentChanged(
            "The parent model has changed since this proposal was made, so a diff against it would mislead.",
            details={"parent_id": p.parent_id, "recorded_sha256": p.parent_sha256, "current_sha256": sha256(text)},
        )
    return text


@router.post(
    "/proposals",
    dependencies=[Depends(expensive)],
    response_model=ProposalOut,
    status_code=201,
    summary="Submit an edited model as an immutable proposed version (validated; nothing is applied)",
    responses={200: {"description": "An identical proposal on the same parent already exists"}},
)
def create_proposal(
    body: ProposalRequest,
    request: Request,
    response: Response,
    c: AppContext = Depends(ctx),
    principal: Principal = Depends(REQUIRE_EDITOR),
) -> ProposalOut:
    check_untrusted_yaml(body.yaml)
    if PROPOSAL_ID.match(body.base_id):
        parent = c.proposals.get(body.base_id)
        root, parent_text, generation = parent.root_model_id, parent.text, parent.generation + 1
    else:
        entry = c.library.get(body.base_id)
        root, parent_text, generation = entry.id, entry.text, 1
    if body.base_sha256 is not None and body.base_sha256 != sha256(parent_text):
        raise BaseChanged(
            "The base model changed while you were editing. Reload it and reapply your edit.",
            details={
                "base_id": body.base_id,
                "expected_sha256": body.base_sha256,
                "current_sha256": sha256(parent_text),
            },
        )
    if body.yaml == parent_text:
        raise BadRequest("The proposal is identical to its parent; there is nothing to propose.")
    v = validate_text(body.yaml, c.settings.ossie_schema_path)
    if v["error_count"]:
        errors = [f for f in v.get("findings", []) if str(f.get("severity", "error")).lower() == "error"]
        raise ProposalInvalid(
            "The edited model does not validate, so it was not stored.",
            details={"error_count": v["error_count"], "errors": errors[:20]},
        )
    p, created = c.proposals.add(
        root_model_id=root,
        parent_id=body.base_id,
        parent_text=parent_text,
        text=body.yaml,
        author=principal.subject,
        message=body.message,
        validation=v,
        generation=generation,
        auth_token=bearer_token(request),
    )
    if created:
        log(AUDIT, logging.INFO, "proposal_created", proposal=p.id, parent=p.parent_id, subject=principal.subject)
    else:
        response.status_code = 200
    return _proposal_out(p, c, created=created)


@router.get("/proposals", response_model=ProposalHistoryOut, summary="Proposal history, oldest first")
def proposal_history(
    c: AppContext = Depends(ctx), model: str | None = Query(None, max_length=300)
) -> ProposalHistoryOut:
    return ProposalHistoryOut(
        root_model_id=model,
        proposals=[_proposal_out(p, c) for p in c.proposals.history(model)],
        capacity=c.proposals.max_items,
        used=len(c.proposals),
        storage=_storage(c),
    )


class SelfReview(ApiError):
    status_code = 403
    code = "SELF_REVIEW"


def _review_out(r: Review) -> ReviewOut:
    return ReviewOut(
        proposal_id=r.proposal_id, decision=r.decision, comment=r.comment, reviewer=r.reviewer, created_at=r.created_at
    )


@router.post(
    "/proposals/{proposal_id}/reviews",
    dependencies=[Depends(expensive)],
    response_model=ReviewOut,
    status_code=201,
    summary="Record a review decision (administrators; never on your own proposal; nothing is applied)",
)
def review_proposal(
    proposal_id: str,
    body: ReviewRequest,
    request: Request,
    c: AppContext = Depends(ctx),
    principal: Principal = Depends(REQUIRE_ADMIN),
) -> ReviewOut:
    p = c.proposals.get(proposal_id)
    if p.author == principal.subject:
        raise SelfReview("A proposal cannot be reviewed by its author.", details={"proposal_id": proposal_id})
    r = c.proposals.add_review(
        proposal_id=proposal_id,
        decision=body.decision,
        comment=body.comment,
        reviewer=principal.subject,
        auth_token=bearer_token(request),
    )
    log(AUDIT, logging.INFO, "proposal_reviewed", proposal=proposal_id, decision=r.decision, subject=principal.subject)
    return _review_out(r)


@router.get("/proposals/{proposal_id}/reviews", response_model=ReviewHistoryOut, summary="Review history, oldest first")
def proposal_reviews(proposal_id: str, c: AppContext = Depends(ctx)) -> ReviewHistoryOut:
    items = c.proposals.reviews(proposal_id)
    return ReviewHistoryOut(
        proposal_id=proposal_id,
        reviews=[_review_out(r) for r in items],
        state=items[-1].decision if items else "pending",
    )


@router.get("/proposals/{proposal_id}", response_model=ProposalDetailOut)
def proposal(proposal_id: str, c: AppContext = Depends(ctx)) -> ProposalDetailOut:
    p = c.proposals.get(proposal_id)
    return ProposalDetailOut(
        **_proposal_out(p, c).model_dump(), yaml=p.text, validation_report=ValidationOut(**p.validation)
    )


@router.get("/proposals/{proposal_id}/diff", response_model=ProposalDiffOut, summary="Structural diff against parent")
def proposal_diff(proposal_id: str, c: AppContext = Depends(ctx)) -> ProposalDiffOut:
    p = c.proposals.get(proposal_id)
    parent_text = _parent_text(c, p)
    pairs, unpaired_parent, unpaired_proposal = _structural(parent_text, p.text)
    totals: dict[str, int] = {}
    for pair in pairs:
        for k, n in pair.counts.items():
            totals[k] = totals.get(k, 0) + n
    return ProposalDiffOut(
        proposal_id=p.id,
        parent_id=p.parent_id,
        identical_text=parent_text == p.text,
        pairs=pairs,
        unpaired_parent=unpaired_parent,
        unpaired_proposal=unpaired_proposal,
        totals=totals,
    )


@router.get(
    "/proposals/{proposal_id}/export",
    response_class=Response,
    responses={200: {"content": {"application/yaml": {}}}},
    summary="Download the proposal's exact YAML",
)
def proposal_export(proposal_id: str, c: AppContext = Depends(ctx)) -> Response:
    p = c.proposals.get(proposal_id)
    stem = re.sub(r"[^A-Za-z0-9._-]+", "-", p.root_model_id.rsplit("/", 1)[-1]).strip("-.")[:80] or "model"
    stem = stem.removesuffix(".yaml").removesuffix(".yml")
    return Response(
        p.text,
        media_type="application/yaml",
        headers={
            "Content-Disposition": f'attachment; filename="{stem}.{p.id}.yaml"',
            "X-Content-SHA256": p.sha256,
            "Cache-Control": "no-store",
        },
    )


@router.get("/roundtrip", response_model=RoundTripOut, summary="Batch 002 round-trip evidence")
def roundtrip_lab(c: AppContext = Depends(ctx)) -> RoundTripOut:
    data = roundtrip.load(c.settings, c.repo)
    src = "git:semantic/fixtures/ossie_rt_fixture.ossie.yaml"
    return RoundTripOut(**data, source_model_id=src)


def _view(r: dict[str, Any]) -> SemanticViewOut:
    name = str(r.get("name"))
    return SemanticViewOut(
        database=r.get("database_name"),
        schema_name=r.get("schema_name"),
        name=name,
        created_on=None if r.get("created_on") is None else str(r.get("created_on")),
        comment=r.get("comment"),
        protected=name.upper() in PROTECTED,
    )


def _require_snowflake(c: AppContext) -> None:
    if c.repo.source != "snowflake":
        raise DataSourceNotConfigured("Semantic views are only available when the data source is Snowflake.")


def _prov(c: AppContext, obj: str) -> Provenance:
    return Provenance(source=c.repo.source, generated_at=datetime.now(UTC).isoformat(timespec="seconds"), objects=[obj])


@router.get("/views", response_model=SemanticViewsOut, summary="Snowflake semantic views (read-only)")
def views(c: AppContext = Depends(ctx)) -> SemanticViewsOut:
    _require_snowflake(c)
    rows = c.repo.list_semantic_views()
    return SemanticViewsOut(
        views=[_view(r) for r in rows],
        provenance=_prov(c, f"SHOW SEMANTIC VIEWS IN DATABASE {c.settings.snowflake_database}"),
    )


@router.get("/views/{schema}/{name}", response_model=SemanticViewDetailOut)
def view(schema: str, name: str, c: AppContext = Depends(ctx)) -> SemanticViewDetailOut:
    _require_snowflake(c)
    rows = c.repo.describe_semantic_view(schema, name)
    listing = next(
        (r for r in c.repo.list_semantic_views() if str(r.get("schema_name")) == schema and str(r.get("name")) == name),
        None,
    )
    if listing is None:
        raise NotFound("Semantic view not found.", details={"schema": schema, "name": name})
    metrics = [r for r in rows if str(r.get("object_kind", "")).upper() in ("METRIC", "DERIVED_METRIC")]
    return SemanticViewDetailOut(
        view=_view(listing),
        objects=rows,
        metrics=metrics,
        provenance=_prov(c, f"DESCRIBE SEMANTIC VIEW {schema}.{name}"),
    )
