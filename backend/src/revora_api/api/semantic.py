from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends

from ..auth.model import Role
from ..auth.policy import require
from ..deps import AppContext, ctx
from ..errors import BadRequest, DataSourceNotConfigured, NotFound
from ..ossie import roundtrip
from ..ossie.checker import compare_texts, validate_text
from ..ossie.diff import diff_models, pair_models, summarize_changes
from ..ossie.guards import dicts
from ..ossie.library import parse
from ..ossie.untrusted import check_untrusted_yaml
from ..schemas import (
    CompareOut,
    CompareRequest,
    ModelDetailOut,
    ModelEntryOut,
    ModelLibraryOut,
    Provenance,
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
    dependencies=[Depends(require(Role.ANALYST))],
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


@router.post(
    "/compare",
    dependencies=[Depends(require(Role.ANALYST))],
    response_model=CompareOut,
    summary="Structural + metric-preservation comparison",
)
def compare(body: CompareRequest, c: AppContext = Depends(ctx)) -> CompareOut:
    for side, mid, txt in (("a", body.a_id, body.a_yaml), ("b", body.b_id, body.b_yaml)):
        if bool(mid) == bool(txt):
            raise BadRequest(f"Provide exactly one of {side}_id or {side}_yaml.")
    a_name, a_text = _text(c, body.a_id, body.a_yaml, "a")
    b_name, b_text = _text(c, body.b_id, body.b_yaml, "b")
    a_doc, b_doc = parse(a_text), parse(b_text)
    pairs = pair_models(a_doc, b_doc)
    paired_a = {str(x.get("name")) for x, _ in pairs}
    paired_b = {str(y.get("name")) for _, y in pairs}
    out_pairs = []
    for x, y in pairs:
        ch = diff_models(x, y)
        out_pairs.append(
            {"a_model": x.get("name"), "b_model": y.get("name"), "changes": ch, "counts": summarize_changes(ch)}
        )
    validator = compare_texts(a_text, b_text, body.mode)
    return CompareOut(
        a=a_name,
        b=b_name,
        mode=body.mode,
        identical_text=a_text == b_text,
        pairs=out_pairs,  # type: ignore[arg-type]
        unpaired_a=sorted(
            str(m.get("name")) for m in dicts(a_doc.get("semantic_model")) if str(m.get("name")) not in paired_a
        ),
        unpaired_b=sorted(
            str(m.get("name")) for m in dicts(b_doc.get("semantic_model")) if str(m.get("name")) not in paired_b
        ),
        validator=ValidationOut(**validator),
        equivalent=validator.get("details", {}).get("equivalent"),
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
