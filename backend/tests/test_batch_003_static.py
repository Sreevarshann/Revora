"""Static review of Batch 003 Section C (V02-V05) against the files it must agree with.

Nothing here runs SQL. These tests prove that the batch, the Ossie model and the backend use the
same metric names and status rules, and that each check gates on the right predecessor. They do
not prove how Snowflake executes the batch; that needs the human-run Snowsight evidence."""

from __future__ import annotations

import re
from pathlib import Path

import pytest
import yaml

from revora_api.contracts import INCIDENT_STATUSES, RESOLVED_STATUSES
from revora_api.data.snowflake import INCIDENT_SUMMARY_SQL

ROOT = Path(__file__).resolve().parents[2]
BATCH = (ROOT / "snowflake/batches/003_service_health_v2.sql").read_text(encoding="utf-8")
MODEL_TEXT = (ROOT / "semantic/service_health_v2.ossie.yaml").read_text(encoding="utf-8")
MODEL = yaml.safe_load(MODEL_TEXT)
METRICS = [m["name"].upper() for m in MODEL["semantic_model"][0]["metrics"]]


def _block(test_id: str) -> str:
    """From the check's header comment to the end of its EXECUTE IMMEDIATE block."""
    start = BATCH.index(f"-- {test_id} ·")
    end = BATCH.index("\n$$;", start) + len("\n$$;")
    return BATCH[start:end]


def _status_lists(text: str) -> list[tuple[str, ...]]:
    return [
        tuple(re.findall(r"'([A-Z_]+)'", m))
        for m in re.findall(r"UPPER\((?:\w+\.)?status\)(?:, '[^']*'\))?\s+(?:NOT\s+)?IN\s*\(([^)]*)\)", text, re.I)
    ]


def test_model_has_the_eight_metrics_the_batch_checks():
    assert len(METRICS) == 8 and len(set(METRICS)) == 8


def test_v02_rename_guard_matches_exactly_one_name_line_in_the_registered_text():
    # Mirror of V02: REGEXP_REPLACE(..., 'i') then REGEXP_COUNT('^[ -]*name:[ ]*"?NEW"?[ ]*$', 'm') = 1.
    renamed = re.sub("SERVICE_HEALTH_V2", "OSSIE_RT_SERVICE_HEALTH_V2", MODEL_TEXT, flags=re.I)
    hits = re.findall(r'^[ -]*name:[ ]*"?OSSIE_RT_SERVICE_HEALTH_V2"?[ ]*$', renamed, re.M)
    assert len(hits) == 1
    assert yaml.safe_load(renamed)["semantic_model"][0]["name"] == "OSSIE_RT_SERVICE_HEALTH_V2"
    # The rename must not change any metric, dataset or field name.
    assert [m["name"].upper() for m in yaml.safe_load(renamed)["semantic_model"][0]["metrics"]] == METRICS


@pytest.mark.parametrize("test_id", ["V03", "V04"])
def test_batch_checks_name_every_model_metric(test_id):
    block = _block(test_id).upper()
    assert all(re.search(rf"\b{m}\b", block) for m in METRICS), test_id


@pytest.mark.parametrize(("test_id", "prerequisite"), [("V02", "V01"), ("V03", "V02"), ("V04", "V02"), ("V05", "V04")])
def test_each_check_gates_on_its_predecessor_and_records_blocked(test_id, prerequisite):
    block = _block(test_id)
    assert f"test_id = '{prerequisite}'" in block
    assert re.search(rf"'{test_id}', '[^']+', 'BLOCKED'", block)
    # Only the latest predecessor row counts, so an old PASS can't unblock a later failure.
    assert "QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1" in block


@pytest.mark.parametrize("test_id", ["V02", "V03", "V04", "V05"])
def test_pass_is_logged_only_after_the_failure_check_and_errors_reraise(test_id):
    block = _block(test_id)
    fail_at = block.index("'FAIL'")
    pass_at = block.index("'PASS'", block.index("RAISE prereq_failed"))
    assert fail_at < pass_at
    assert block.rstrip().endswith("$$;") and "RAISE;\nEND;" in block


def test_every_status_rule_uses_the_contract_vocabularies():
    lists = _status_lists(BATCH) + _status_lists(MODEL_TEXT) + _status_lists(INCIDENT_SUMMARY_SQL)
    resolved = [s for s in lists if s != INCIDENT_STATUSES]
    assert resolved and all(s == RESOLVED_STATUSES for s in resolved), set(resolved)
    assert INCIDENT_STATUSES in lists  # V01 vocabulary


def test_v04_direct_query_uses_the_model_expressions():
    # V04 compares the semantic view with a hand-written query; both must count the same thing.
    block = _block("V04")
    for severity in ("CRITICAL", "HIGH", "MEDIUM", "LOW"):
        assert f"UPPER(severity) = '{severity}'" in block
        assert f"UPPER(incidents.severity) = '{severity}'" in MODEL_TEXT
