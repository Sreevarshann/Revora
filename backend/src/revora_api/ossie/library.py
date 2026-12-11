"""Model library: Git-tracked Ossie models (semantic/, captured exports) and, when Snowflake
is the data source, the GOVERNANCE.OSSIE_MODEL_REGISTRY rows."""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from typing import Any

import yaml

from ..data.base import Repository
from ..errors import BadRequest, NotFound
from ..settings import Settings
from .checker import validate_text


@dataclass
class ModelEntry:
    id: str
    origin: str  # "git" | "capture" | "snowflake_registry"
    location: str
    text: str
    revision: str | None = None

    @property
    def sha256(self) -> str:
        return hashlib.sha256(self.text.encode("utf-8")).hexdigest()


def parse(text: str) -> dict[str, Any]:
    try:
        doc = yaml.safe_load(text)
    except yaml.YAMLError as exc:
        raise BadRequest("Model is not valid YAML.", details={"error": str(exc).splitlines()[0]}) from exc
    if not isinstance(doc, dict):
        raise BadRequest("Model YAML must be a mapping at the top level.")
    return doc


def dialects_of(expr: Any) -> dict[str, str]:
    if isinstance(expr, dict):
        return {
            str(d.get("dialect")): str(d.get("expression")) for d in expr.get("dialects") or [] if isinstance(d, dict)
        }
    return {}


def summarize(doc: dict[str, Any]) -> dict[str, Any]:
    models = [m for m in doc.get("semantic_model") or [] if isinstance(m, dict)]
    out = []
    for m in models:
        ds = [d for d in m.get("datasets") or [] if isinstance(d, dict)]
        dia: set[str] = set()
        for d in ds:
            for f in d.get("fields") or []:
                dia |= set(dialects_of(f.get("expression")))
        for met in m.get("metrics") or []:
            dia |= set(dialects_of(met.get("expression")))
        ext = bool(m.get("custom_extensions")) or any(d.get("custom_extensions") for d in ds)
        out.append(
            {
                "name": m.get("name"),
                "description": m.get("description"),
                "datasets": len(ds),
                "fields": sum(len(d.get("fields") or []) for d in ds),
                "relationships": len(m.get("relationships") or []),
                "metrics": len(m.get("metrics") or []),
                "dialects": sorted(dia),
                "has_custom_extensions": ext,
            }
        )
    return {"ossie_version": str(doc.get("version")) if doc.get("version") is not None else None, "models": out}


class ModelLibrary:
    def __init__(self, settings: Settings, repo: Repository) -> None:
        self.settings, self.repo = settings, repo

    def git_entries(self) -> list[ModelEntry]:
        return self._git_entries()

    def _git_entries(self) -> list[ModelEntry]:
        root = self.settings.repo_root
        entries: list[ModelEntry] = []
        for origin, base, pattern in (
            ("git", self.settings.semantic_dir, "**/*.ossie.yaml"),
            ("capture", self.settings.captures_dir, "**/*.yaml"),
        ):
            if not base.exists():
                continue
            for p in sorted(base.glob(pattern)):
                rel = p.relative_to(root).as_posix()
                entries.append(
                    ModelEntry(id=f"{origin}:{rel}", origin=origin, location=rel, text=p.read_text(encoding="utf-8"))
                )
        return entries

    def _registry_entries(self) -> tuple[list[ModelEntry], str | None]:
        if self.repo.source != "snowflake":
            return [], None
        try:
            rows = self.repo.fetch_registry_models()
        except Exception as exc:  # noqa: BLE001 - registry is optional for the library
            return [], getattr(exc, "code", "DATA_SOURCE_UNAVAILABLE")
        return [
            ModelEntry(
                id=f"registry:{r['MODEL_NAME']}@{r['MODEL_REVISION']}",
                origin="snowflake_registry",
                location=f"{self.settings.snowflake_database}.GOVERNANCE.OSSIE_MODEL_REGISTRY",
                text=str(r.get("YAML_TEXT") or ""),
                revision=str(r["MODEL_REVISION"]),
            )
            for r in rows
        ], None

    def entries(self) -> tuple[list[ModelEntry], str | None]:
        reg, err = self._registry_entries()
        return self._git_entries() + reg, err

    def get(self, model_id: str) -> ModelEntry:
        for e in self.entries()[0]:
            if e.id == model_id:
                return e
        raise NotFound("Model not found.", details={"id": model_id})

    def describe(self, e: ModelEntry, *, include_validation: bool = True) -> dict[str, Any]:
        doc = parse(e.text)
        out: dict[str, Any] = {
            "id": e.id,
            "origin": e.origin,
            "location": e.location,
            "revision": e.revision,
            "sha256": e.sha256,
            **summarize(doc),
        }
        if include_validation:
            v = validate_text(e.text, self.settings.ossie_schema_path)
            out["validation"] = {
                "status": v["status"],
                "error_count": v["error_count"],
                "warning_count": v["warning_count"],
            }
        return out
