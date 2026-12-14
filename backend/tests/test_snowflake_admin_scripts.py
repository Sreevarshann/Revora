"""Static review of the Mission 8 Snowflake scripts.

- `snowflake/batches/003_rehearsal_worksheet.sql`: the consolidated batch 003 rehearsal.
- `snowflake/admin/010_revora_api_readonly_service_user.sql`: the backend's read-only role.

Nothing here runs SQL or contacts Snowflake. The tests prove that the worksheet keeps the
reviewed batch 003 checks, stays inside its scope (no Section B, D or E; imports into QUALITY
only), and that the service role grants exactly what the backend's queries need. How Snowflake
executes the scripts is only shown by the human-run Snowsight evidence."""

from __future__ import annotations

import hashlib
import re
from pathlib import Path

import pytest
import yaml

from revora_api.contracts import (
    ENTITY_TABLES,
    GOVERNANCE_SCHEMA,
    REGISTRY_TABLE,
    RELATIONSHIPS_SCHEMA,
    RELATIONSHIPS_TABLE,
    TEST_LOG_TABLE,
)
from revora_api.settings import FORBIDDEN_ROLES, Settings

ROOT = Path(__file__).resolve().parents[2]
BATCH = (ROOT / "snowflake/batches/003_service_health_v2.sql").read_text(encoding="utf-8")
SHEET = (ROOT / "snowflake/batches/003_rehearsal_worksheet.sql").read_text(encoding="utf-8")
ADMIN = (ROOT / "snowflake/admin/010_revora_api_readonly_service_user.sql").read_text(encoding="utf-8")
MODEL = yaml.safe_load((ROOT / "semantic/service_health_v2.ossie.yaml").read_text(encoding="utf-8"))
METRICS = sorted(m["name"].upper() for m in MODEL["semantic_model"][0]["metrics"])
DB = "REVORA_DB"
ROLE = "REVORA_API_READER"


def _code(sql: str) -> str:
    """SQL without `--` comments (no string in these scripts contains `--`)."""
    return "\n".join(line.split("--", 1)[0] for line in sql.splitlines())


def _block(text: str, test_id: str) -> str:
    start = text.index(f"-- {test_id} ·")
    end = text.index("\n$$;", start) + len("\n$$;")
    return text[start:end]


def _fail_condition(block: str) -> str:
    """The IF condition that decides FAIL, normalised for whitespace."""
    at = block.index("'FAIL'")
    cond = block[block.rindex("IF (", 0, at) : block.rindex(") THEN", 0, at)]
    return " ".join(cond.split())


# --------------------------------------------------------------------------- worksheet scope


def test_worksheet_imports_only_the_rehearsal_view_into_quality():
    code = _code(SHEET)
    calls = re.findall(r"SYSTEM\$CREATE_SEMANTIC_VIEW_FROM_OSSIE_YAML\('([^']*)', :(\w+)\)", code)
    assert calls == [("REVORA_DB.QUALITY", "renamed")]
    assert "OSSIE_RT_SERVICE_HEALTH_V2" in _block(SHEET, "V02")


def test_worksheet_runs_no_section_b_d_or_e():
    code = _code(SHEET)
    assert "MERGE INTO" not in code.upper()  # Section B
    assert "READ_OSSIE_YAML" not in code.upper()  # Section D export
    for test_id in ("V06", "V07", "V08", "V09", "V10"):
        assert f"'{test_id}'" not in code
    assert "REVORA_DB.SEMANTICS'" not in code  # never an import target


@pytest.mark.parametrize(
    "pattern",
    [
        r"\bDROP\b",
        r"\bGRANT\b",
        r"\bREVOKE\b",
        r"\bCREATE\s+OR\s+REPLACE\b",
        r"\bDELETE\b",
        r"\bTRUNCATE\b",
        r"\bUPDATE\b",
        r"\bCREATE\s+(TABLE|VIEW|SCHEMA|USER|ROLE)\b",
        r"\bALTER\s+(?!SESSION\b)\w+",
    ],
)
def test_worksheet_has_no_ddl_dml_or_grants_beyond_its_scope(pattern):
    assert not re.search(pattern, _code(SHEET), re.I)


def test_worksheet_only_inserts_into_the_test_log_and_uses_accountadmin_once():
    code = _code(SHEET)
    assert set(re.findall(r"INSERT INTO ([\w.]+)", code)) == {"REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG"}
    assert re.findall(r"USE ROLE (\w+)", code) == ["ACCOUNTADMIN"]


def test_worksheet_never_raises_so_run_all_reaches_the_report():
    code = _code(SHEET)
    assert "RAISE" not in code.upper()
    assert code.rstrip().endswith("ORDER BY seq;")


# --------------------------------------------------------------------------- worksheet logic


def test_expected_registry_hash_is_the_hash_of_the_batch_embedded_model():
    block = re.search(r"\$\$(# OSSIE-YAML-BEGIN.*?# OSSIE-YAML-END)\$\$", BATCH, re.S)
    assert block is not None
    sha = hashlib.sha256(block.group(1).encode("utf-8")).hexdigest()
    assert re.findall(r"expected_sha VARCHAR DEFAULT '([0-9a-f]{64})'", SHEET) == [sha, sha]


def test_v02_checks_the_registry_hash_and_gates_on_preflight_and_v01():
    v02 = _block(SHEET, "V02")
    assert "SHA2(y, 256) IS DISTINCT FROM sha" in v02 and "sha IS DISTINCT FROM expected_sha" in v02
    assert "reg_rows <> 1 OR y IS NULL" in v02
    assert "test_id = 'P00'" in v02 and "test_id = 'V01'" in v02
    assert v02.index("IF (p_ok = 0 OR v_ok = 0)") < v02.index("CALL SYSTEM$")
    assert v02.index("registry guard failed") < v02.index("CALL SYSTEM$")
    assert v02.index("rename guard failed") < v02.index("CALL SYSTEM$")


@pytest.mark.parametrize(("test_id", "prerequisite"), [("V03", "V02"), ("V04", "V02"), ("V05", "V04")])
def test_each_check_gates_on_its_predecessor_before_acting(test_id, prerequisite):
    block = _block(SHEET, test_id)
    gate = block.index(f"test_id = '{prerequisite}'")
    blocked = block.index("'BLOCKED'")
    assert gate < blocked < block.index("RETURN", blocked) < block.index("'PASS'", blocked)


@pytest.mark.parametrize("test_id", ["V00", "V01", "V03", "V04", "V05"])
def test_checks_keep_the_reviewed_batch_003_failure_rules(test_id):
    assert _fail_condition(_block(SHEET, test_id)) == _fail_condition(_block(BATCH, test_id))


@pytest.mark.parametrize("test_id", ["V03", "V04"])
def test_checks_name_every_model_metric(test_id):
    block = _block(SHEET, test_id).upper()
    assert all(m in block for m in METRICS)
    assert len(METRICS) == 8


def test_v05_doubles_embedded_quotes_in_identifiers():
    v05 = _block(SHEET, "V05")
    assert "REPLACE(rec.name, '\"', '\"\"')" in v05 and "REPLACE(rec.parent, '\"', '\"\"')" in v05


def test_postcheck_rebuilds_exactly_the_preflight_fingerprint():
    def fingerprint(block: str) -> str:
        m = re.search(r":?= 'role=' \|\|.*?' views=' \|\| COALESCE\(snap, '<none>'\);", block, re.S)
        assert m is not None
        return " ".join(m.group(0).split()).split("= ", 1)[1]

    assert fingerprint(_block(SHEET, "P00")) == fingerprint(_block(SHEET, "R01"))


def test_report_expects_every_logged_check_and_the_documented_vector():
    logged = set(re.findall(r"SELECT '003-r1(?:-ws)?', '(\w+)'", SHEET))
    assert logged == {"P00", "V00", "V01", "V02", "V03", "V04", "V05", "R01"}
    rpt = SHEET[SHEET.index("-- RPT ·") :]
    assert set(re.findall(r"\('([PVR]\d\d)', \d\)", rpt)) == logged
    assert "= 8, 'VERIFIED'" in rpt


def test_documented_vector_is_consistent_with_the_gates_and_the_live_harness():
    """5/4/1/2/1/1/1/2 is the 2026-12-10 Snowflake source profile (PROJECT_STATE). The fixture
    backend deliberately uses different synthetic data, so it is not the reference here."""
    t, u, r, c, h, m, low, uc = 5, 4, 1, 2, 1, 1, 1, 2
    assert c + h + m + low == t and r + u == t and uc <= c
    assert "t <> 5 OR u <> 4" in _block(SHEET, "V04") and "t <> 5 OR u <> 4" in _block(SHEET, "V01")
    live = (ROOT / "backend/tests/test_snowflake_live.py").read_text(encoding="utf-8")
    assert 's["TOTAL_INCIDENTS"] == 5 and s["UNRESOLVED_INCIDENTS"] == 4' in live
    assert "core=5/4/1/2/1/1/1/2" in SHEET


# --------------------------------------------------------------------------- service role


def _grants() -> list[tuple[str, str, str]]:
    """(privilege, target, grantee) for every object grant."""
    return re.findall(r"GRANT (\w+) ON (.+?) TO ROLE (\w+);", _code(ADMIN))


def test_role_name_is_accepted_by_the_backend_and_is_not_an_admin_role():
    assert ROLE not in FORBIDDEN_ROLES
    assert Settings(_env_file=None, snowflake_role=ROLE).snowflake_role == ROLE
    code = _code(ADMIN).upper()
    assert "ACCOUNTADMIN" not in code and "ORGADMIN" not in code


def test_only_usage_select_and_references_are_granted_and_only_to_the_reader():
    grants = _grants()
    assert grants
    assert {p for p, _, _ in grants} == {"USAGE", "SELECT", "REFERENCES"}
    assert {g for _, _, g in grants} == {ROLE}
    code = _code(ADMIN).upper()
    for forbidden in (
        "OWNERSHIP",
        "ALL PRIVILEGES",
        "FUTURE TABLES",
        "ALL TABLES",
        "INSERT",
        "MODIFY",
        "OPERATE",
        "MONITOR",
        "IMPORTED PRIVILEGES",
        "PASSWORD",
        "WITH GRANT OPTION",
    ):
        assert forbidden not in code, forbidden


def test_select_grants_are_exactly_the_tables_the_backend_reads():
    backend = {t.fqn(DB) for t in ENTITY_TABLES.values()} | {
        f"{DB}.{RELATIONSHIPS_SCHEMA}.{RELATIONSHIPS_TABLE}",
        f"{DB}.{GOVERNANCE_SCHEMA}.{REGISTRY_TABLE}",
        f"{DB}.{GOVERNANCE_SCHEMA}.{TEST_LOG_TABLE}",
    }
    selected = {t.removeprefix("TABLE ").removeprefix("VIEW ") for p, t, _ in _grants() if p == "SELECT"}
    assert selected == backend


def test_object_kinds_match_the_live_account():
    """ENTITY_RELATIONSHIPS is a view in Snowflake (live inspection, 2026-12-14); GRANT ... ON TABLE
    on a view fails, so the kind must match."""
    kinds = {t.split()[1]: t.split()[0] for p, t, _ in _grants() if p == "SELECT"}
    assert kinds[f"{DB}.{RELATIONSHIPS_SCHEMA}.{RELATIONSHIPS_TABLE}"] == "VIEW"
    assert {k for n, k in kinds.items() if n != f"{DB}.{RELATIONSHIPS_SCHEMA}.{RELATIONSHIPS_TABLE}"} == {"TABLE"}


def test_schema_usage_matches_tables_and_semantic_view_schemas():
    usage = {
        t.removeprefix("SCHEMA ").split(".")[1] for p, t, _ in _grants() if p == "USAGE" and t.startswith("SCHEMA")
    }
    tables = {t.split(".")[1] for p, t, _ in _grants() if p == "SELECT"}
    views = {re.search(r"SCHEMA \w+\.(\w+)", t).group(1) for p, t, _ in _grants() if p == "REFERENCES"}  # type: ignore[union-attr]
    assert usage == tables | views == {"CORE", "ONTOLOGY", "GOVERNANCE", "SEMANTICS", "QUALITY"}
    assert all("SEMANTIC VIEWS" in t for p, t, _ in _grants() if p == "REFERENCES")


def test_service_user_is_key_pair_only_with_no_secondary_roles():
    user = re.search(r"CREATE USER IF NOT EXISTS REVORA_API_SVC(.*?);", _code(ADMIN), re.S)
    assert user is not None
    props = " ".join(user.group(1).split())
    assert "TYPE = SERVICE" in props and f"DEFAULT_ROLE = {ROLE}" in props
    assert "DEFAULT_SECONDARY_ROLES = ()" in props
    assert re.findall(r"GRANT ROLE (\w+) TO (ROLE|USER) (\w+);", _code(ADMIN)) == [
        (ROLE, "ROLE", "SYSADMIN"),
        (ROLE, "USER", "REVORA_API_SVC"),
    ]


def test_no_key_material_is_committed():
    assert "<PASTE_PUBLIC_KEY_BODY>" in ADMIN
    assert not re.search(r"MII[A-Za-z0-9+/]{20,}", ADMIN + SHEET)
    assert "PRIVATE KEY" not in (ADMIN + SHEET).upper()
