"""Vercel build step for the `backend` service (pyproject.toml [tool.vercel.scripts] build).

The backend reads source-controlled artefacts from the repository root at runtime: the OWL
ontology, SHACL shapes and R2RML mappings (ontology/), the Ossie models (semantic/), the
vendored Ossie 0.1.1 schema (vendor/), the shared checker (tools/ossie_check.py) and the
captured Snowflake evidence (snowflake/captures/). A service bundle contains only backend/, so
this copies them into backend/bundle/ with the same relative layout; revora_api.settings finds
them there. It fails, and so fails the deployment, if anything is missing: a deployment without
its ontology or schema must never start."""

from __future__ import annotations

import shutil
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
ROOT = BACKEND.parent
OUT = BACKEND / "bundle"
ARTEFACTS = ("ontology", "semantic", "vendor", "tools/ossie_check.py", "snowflake/captures")
REQUIRED = (
    "ontology/revora.ttl",
    "ontology/shapes.ttl",
    "ontology/mappings.r2rml.ttl",
    "semantic/service_health_v2.ossie.yaml",
    "vendor/ossie-0.1.1/osi-schema.json",
    "tools/ossie_check.py",
)


def main() -> int:
    missing = [a for a in ARTEFACTS if not (ROOT / a).exists()]
    if missing:
        print(f"vercel_bundle: missing in the repository checkout: {missing}", file=sys.stderr)
        return 1
    if OUT.exists():
        shutil.rmtree(OUT)
    for rel in ARTEFACTS:
        src, dst = ROOT / rel, OUT / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        if src.is_dir():
            shutil.copytree(src, dst, ignore=shutil.ignore_patterns("__pycache__", "*.pyc", ".DS_Store"))
        else:
            shutil.copy2(src, dst)
    absent = [r for r in REQUIRED if not (OUT / r).is_file()]
    if absent:
        print(f"vercel_bundle: bundle incomplete: {absent}", file=sys.stderr)
        return 1
    files = sum(1 for p in OUT.rglob("*") if p.is_file())
    print(f"vercel_bundle: copied {files} files into {OUT.relative_to(BACKEND)}/")
    return 0


if __name__ == "__main__":
    sys.exit(main())
