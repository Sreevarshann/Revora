"""Static review of the prepared Section D promotion worksheet.

`snowflake/worksheets/mission9_service_health_v2_promotion.sql` promotes SERVICE_HEALTH_V2 into
REVORA_DB.SEMANTICS. Nothing here runs SQL. The tests prove that the worksheet keeps the reviewed
batch 003 Section D rules, adds the Mission 8 hardening (Run All safe, registry hash against Git,
exact vector, every pre-existing view fingerprinted), imports the registry text unmodified into
SEMANTICS only, and writes nothing else. Whether Snowflake accepts it is only shown by a run."""

from __future__ import annotations

import hashlib
import importlib.util
import re
import sys
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[2]
BATCH = (ROOT / "snowflake/batches/003_service_health_v2.sql").read_text(encoding="utf-8")
PATH = ROOT / "snowflake/worksheets/mission9_service_health_v2_promotion.sql"
SHEET = PATH.read_text(encoding="utf-8")
MODEL = yaml.safe_load((ROOT / "semantic/service_health_v2.ossie.yaml").read_text(encoding="utf-8"))
METRICS = sorted(m["name"] for m in MODEL["semantic_model"][0]["metrics"])
LOGGED = {"D00", "V06", "V07", "V08", "V09", "V10", "D99"}


def _code(sql: str) -> str:
    return "\n".join(line.split("--", 1)[0] for line in sql.splitlines())


def _block(text: str, test_id: str) -> str:
    start = text.index(f"-- {test_id} ·")
    end = text.index("\n$$;", start) + len("\n$$;")
    return text[start:end]


def _fail_condition(block: str) -> str:
    at = block.index("'FAIL'")
    cond = block[block.rindex("IF (", 0, at) : block.rindex(") THEN", 0, at)]
    return " ".join(cond.split())


def test_imports_the_unmodified_registry_text_into_semantics_only():
    calls = re.findall(r"SYSTEM\$CREATE_SEMANTIC_VIEW_FROM_OSSIE_YAML\('([^']*)', :(\w+)\)", _code(SHEET))
    assert calls == [("REVORA_DB.SEMANTICS", "y")]
    v06 = _block(SHEET, "V06")
    assert "REGEXP_REPLACE" not in v06.upper() and "REPLACE(" not in v06.upper()


@pytest.mark.parametrize(
    "pattern",
    [
        r"\bDROP\b",
        r"\bGRANT\b",
        r"\bREVOKE\b",
        r"\bCREATE\b",
        r"\bDELETE\b",
        r"\bTRUNCATE\b",
        r"\bUPDATE\b",
        r"\bMERGE\b",
        r"\bALTER\s+(?!SESSION\b)\w+",
        r"\bRAISE\b",
        r"REVORA_DB\.QUALITY'",
    ],
)
def test_no_statement_beyond_its_scope(pattern):
    code = _code(SHEET).replace("SYSTEM$CREATE_SEMANTIC_VIEW_FROM_OSSIE_YAML", "SYSTEM$IMPORT")
    assert not re.search(pattern, code, re.I)


def test_writes_only_log_rows_as_accountadmin_and_ends_with_the_report():
    code = _code(SHEET)
    assert set(re.findall(r"INSERT INTO ([\w.]+)", code)) == {"REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG"}
    assert re.findall(r"USE ROLE (\w+)", code) == ["ACCOUNTADMIN"]
    assert code.rstrip().endswith("ORDER BY seq;")


def test_expected_hash_is_the_batch_embedded_model():
    block = re.search(r"\$\$(# OSSIE-YAML-BEGIN.*?# OSSIE-YAML-END)\$\$", BATCH, re.S)
    assert block is not None
    sha = hashlib.sha256(block.group(1).encode("utf-8")).hexdigest()
    assert re.findall(r"expected_sha VARCHAR DEFAULT '([0-9a-f]{64})'", SHEET) == [sha, sha]


def test_preflight_requires_the_verified_rehearsal_and_safe_target():
    d00 = _block(SHEET, "D00")
    for needle in (
        "batch_version = '002-r2'",
        "test_id IN ('V01', 'V02', 'V03', 'V04', 'V05')",
        "batch_version = '003-r1-ws' AND test_id = 'R01'",
        "stored_sha IS DISTINCT FROM expected_sha",
        "actual_sha IS DISTINCT FROM stored_sha",
        "SERVICE_HEALTH|SERVICE_HEALTH_OSSIE_TEST|OSSIE_RT_SERVICE_HEALTH_V2",
        "prior_v06 = 0 OR target_owner IS DISTINCT FROM 'ACCOUNTADMIN'",
    ):
        assert needle in d00, needle
    for gate in (
        "IF (role_now <> 'ACCOUNTADMIN') THEN",
        "IF (rt_pass <> 11 OR rt_total <> 11) THEN",
        "IF (v_pass <> 5) THEN",
        "IF (r01_ok = 0) THEN",
        "IF (reg_rows <> 1) THEN",
        "IF (sh <> 1) THEN",
        "IF (sh_test <> 1) THEN",
    ):
        assert gate in d00, gate
    assert "IF (problems <> '') THEN" in d00


def test_v06_gates_on_preflight_and_rechecks_the_registry_before_importing():
    v06 = _block(SHEET, "V06")
    call = v06.index("CALL SYSTEM$")
    assert v06.index("test_id = 'D00'") < v06.index("IF (d_ok = 0) THEN") < v06.index("'BLOCKED'") < call
    guard = v06.index("registry guard failed")
    assert guard < call
    for needle in (
        "reg_rows <> 1 OR y IS NULL",
        "sha IS DISTINCT FROM expected_sha",
        "SHA2(y, 256) IS DISTINCT FROM sha",
    ):
        assert needle in v06[:guard], needle


@pytest.mark.parametrize(("test_id", "prerequisite"), [("V07", "V06"), ("V08", "V06"), ("V09", "V08")])
def test_each_check_gates_on_its_predecessor(test_id, prerequisite):
    block = _block(SHEET, test_id)
    blocked = block.index("'BLOCKED'")
    assert block.index(f"test_id = '{prerequisite}'") < block.index("IF (ok = 0) THEN") < blocked
    assert blocked < block.index("'PASS'", blocked)


@pytest.mark.parametrize("test_id", ["V07", "V10"])
def test_keeps_the_reviewed_batch_rules(test_id):
    assert _fail_condition(_block(SHEET, test_id)) == _fail_condition(_block(BATCH, test_id))


def test_v08_keeps_the_batch_rule_and_adds_the_exact_vector():
    added = " OR r <> 1 OR c <> 2 OR h <> 1 OR m <> 1 OR l <> 1 OR uc <> 2"
    assert _fail_condition(_block(SHEET, "V08")) == _fail_condition(_block(BATCH, "V08")) + added


def test_v09_requires_every_model_metric_as_a_whole_word():
    v09 = _block(SHEET, "V09")
    assert sorted(re.findall(r"\('(\w+_incidents)'\)", v09)) == METRICS
    assert "'(^|[^a-z0-9_])' || rec.name || '([^a-z0-9_]|$)'" in v09


def test_postcheck_rebuilds_exactly_the_preflight_fingerprint():
    def fingerprint(block: str) -> str:
        m = re.search(r":?= 'role=' \|\|.*?' views=' \|\| COALESCE\(snap, '<none>'\);", block, re.S)
        assert m is not None
        return " ".join(m.group(0).split()).split("= ", 1)[1]

    assert fingerprint(_block(SHEET, "D00")) == fingerprint(_block(SHEET, "D99"))
    for test_id in ("D00", "D99"):  # the target is the only view left out of the fingerprint
        assert "IFF(\"name\" = 'SERVICE_HEALTH_V2' AND \"schema_name\" = 'SEMANTICS', NULL," in _block(SHEET, test_id)
    assert _fail_condition(_block(SHEET, "D99")) == "IF (now_pr IS DISTINCT FROM before_pr OR v2_n <> 1"


def test_report_covers_every_logged_check_and_the_batch_verdict():
    logged = set(re.findall(r"SELECT '003-r1(?:-pr)?', '(\w+)'", SHEET))
    assert logged == LOGGED
    rpt = SHEET[SHEET.index("-- RPT ·") :]
    reported = set(re.findall(r"\('([A-Z]\d\d)', \d+\)", rpt))
    assert reported == logged | {"V00", "V01", "V02", "V03", "V04", "V05"}
    assert len(reported) == 13 and "= 13, 'PROMOTED'" in rpt


def test_passes_the_ossie_sql_safety_check(capsys):
    spec = importlib.util.spec_from_file_location("ossie_check", ROOT / "tools/ossie_check.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules.setdefault("ossie_check", module)
    spec.loader.exec_module(module)
    args = ["--allow-import-target", "REVORA_DB.SEMANTICS", "--allow-model", "SERVICE_HEALTH_V2"]
    assert module.main(["sql-safety", str(PATH), *args]) == 0, capsys.readouterr().out
