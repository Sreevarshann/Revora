"""Round-trip laboratory evidence for batch 002 (Apache Ossie metric round trip).

Sources, in order of preference:
1. GOVERNANCE.OSSIE_RT_TEST_LOG in Snowflake (when Snowflake is the data source and reachable);
2. snowflake/captures/002/test_log_transcribed_from_report.csv, a transcription of the
   operator's Snowsight report. It's labelled as such and isn't a raw download.
"""

from __future__ import annotations

import csv
from typing import Any

from ..data.base import Repository
from ..settings import Settings

STAGES = [
    ("T00", "baseline", "Protected view baseline"),
    ("T01", "source", "Synthetic source fixture"),
    ("T02", "source", "Registered model hash"),
    ("T03", "import_gen1", "Gen-1 import: native metrics"),
    ("T04", "import_gen1", "Gen-1 metrics queryable"),
    ("T05", "import_gen1", "Gen-1 values 5/4/2/3"),
    ("T06", "export", "Gen-1 export as Ossie 0.1.1"),
    ("T07", "import_gen2", "Gen-2 import from the export"),
    ("T08", "import_gen2", "Gen-2: native metrics preserved"),
    ("T09", "import_gen2", "Gen-2 values 5/4/2/3"),
    ("T10", "baseline", "Protected view unchanged"),
]
BATCH = "002-r2"


def load(settings: Settings, repo: Repository) -> dict[str, Any]:
    rows: list[dict[str, Any]] = []
    origin, note = None, None
    if repo.source == "snowflake":
        try:
            rows = [{k.upper(): v for k, v in r.items()} for r in repo.fetch_test_log(BATCH)]
            origin = "snowflake:GOVERNANCE.OSSIE_RT_TEST_LOG"
        except Exception as exc:  # noqa: BLE001 - fall back to the capture, and say so
            note = f"Snowflake test log unavailable ({getattr(exc, 'code', type(exc).__name__)}); showing capture."
    if not rows:
        path = settings.captures_dir / "002" / "test_log_transcribed_from_report.csv"
        if path.exists():
            with path.open(encoding="utf-8") as fh:
                rows = [
                    {k.upper(): v for k, v in r.items()} for r in csv.DictReader(fh) if r.get("BATCH_VERSION") == BATCH
                ]
            origin = "capture:snowflake/captures/002/test_log_transcribed_from_report.csv"
            note = (note + " " if note else "") + (
                "Transcribed from the operator's Snowsight report; "
                "the raw log download (batch 003 A3) is not captured yet."
            )
    by_id = {str(r.get("TEST_ID")): r for r in rows}
    tests = []
    for tid, stage, name in STAGES:
        r = by_id.get(tid)
        tests.append(
            {
                "test_id": tid,
                "stage": stage,
                "name": name,
                "status": (str(r.get("STATUS")) if r else "MISSING"),
                "detail": (str(r.get("DETAIL")) if r and r.get("DETAIL") is not None else None),
            }
        )
    passed = sum(t["status"] == "PASS" for t in tests)
    return {
        "batch_version": BATCH,
        "evidence_origin": origin,
        "note": note,
        "tests": tests,
        "passed": passed,
        "total": len(STAGES),
        "verdict": "ROUND-TRIP VERIFIED" if passed == len(STAGES) else "NOT VERIFIED",
        "scope": (
            "Verified for the tested fixture only: two datasets, one relationship, four model-level "
            "COUNT/SUM metrics. This doesn't claim that every Ossie feature is lossless."
        ),
        "known_incompatibilities": [
            "Table-scoped (dataset-level) metrics are exported into custom_extensions and are not rebuilt "
            "as native metrics on import (root cause of the SERVICE_HEALTH_OSSIE_TEST defect).",
            "Documented, not yet observed in a capture: the Snowflake export emits only the SNOWFLAKE "
            "dialect (ANSI_SQL is a portability loss).",
            "Untested: time-dimension semantics, multiple relationships, labels/datatypes, other tools.",
        ],
    }
