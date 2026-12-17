"""Static review of the Mission 8 Snowflake scripts.

- `snowflake/worksheets/mission8_controlled_execution.sql`: the approved resource monitor plus
  the consolidated batch 003 rehearsal, in one Run All worksheet.
- `snowflake/admin/010_revora_api_readonly_service_user.sql`: the backend's read-only role.

Nothing here runs SQL or contacts Snowflake. The tests prove that the worksheet keeps the
reviewed batch 003 checks, stays inside its scope (no Section B, D or E; imports into QUALITY
only), creates and attaches only the approved resource monitor,
and that the service role grants exactly what the backend's queries need. How Snowflake
executes the scripts is only shown by the human-run Snowsight evidence."""

from __future__ import annotations

import hashlib
import importlib.util
import re
import sys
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
SHEET_PATH = ROOT / "snowflake/worksheets/mission8_controlled_execution.sql"
SHEET = SHEET_PATH.read_text(encoding="utf-8")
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
        r"\bCREATE\s+(TABLE|VIEW|SCHEMA|USER|ROLE|WAREHOUSE|DATABASE|BUDGET)\b",
        r"\bALTER\s+(?!SESSION\b|WAREHOUSE REVORA_DEV_WH SET RESOURCE_MONITOR = REVORA_DEV_MONITOR')\w+",
        r"\bSUSPEND_IMMEDIATE\b",
        r"\bDEFAULT_WAREHOUSE\b",
        r"\bREVORA_DEV_ROLE\b",
        r"\bKEY\s+PAIR\b",
    ],
)
def test_worksheet_has_no_ddl_dml_or_grants_beyond_its_scope(pattern):
    assert not re.search(pattern, _code(SHEET), re.I)


def test_worksheet_creates_only_the_approved_resource_monitor():
    code = _code(SHEET)
    creates = re.findall(r"\bCREATE\s+RESOURCE\s+MONITOR\b(.*?);", code, re.S | re.I)
    assert len(creates) == 1
    assert " ".join(creates[0].split()) == (
        "IF NOT EXISTS REVORA_DEV_MONITOR WITH CREDIT_QUOTA = 5 FREQUENCY = MONTHLY "
        "START_TIMESTAMP = IMMEDIATELY TRIGGERS ON 75 PERCENT DO NOTIFY ON 100 PERCENT DO SUSPEND"
    )
    assert SHEET.index("CREATE RESOURCE MONITOR") < SHEET.index("-- C01 ·") < SHEET.index("-- P00 ·")


def test_c01_attaches_only_an_unattached_warehouse_and_verifies_it():
    c01 = _block(SHEET, "C01")
    alters = re.findall(r"\bALTER\s+WAREHOUSE\b", _code(SHEET))
    assert alters == ["ALTER WAREHOUSE"] and "ALTER WAREHOUSE" in c01
    attach = c01.index("EXECUTE IMMEDIATE 'ALTER WAREHOUSE")
    # quota and frequency are checked before anything is attached
    assert c01.index("quota IS DISTINCT FROM 5") < attach
    assert c01.index("UPPER(freq) IS DISTINCT FROM 'MONTHLY'") < attach
    # SHOW WAREHOUSES reports an unattached warehouse as the text 'null' (live, 2026-12-14)
    assert c01.rindex("LOWER(rm_before) = 'null'", 0, attach) < attach
    # a warehouse on a different monitor is refused, never re-pointed
    assert "UPPER(rm_before) <> 'REVORA_DEV_MONITOR'" in c01 and "left unchanged" in c01
    # the result is re-read before PASS
    assert attach < c01.index("UPPER(rm_after) IS DISTINCT FROM 'REVORA_DEV_MONITOR'") < c01.index("'PASS'")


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


def test_v02_checks_the_registry_hash_and_gates_on_monitor_preflight_and_v01():
    v02 = _block(SHEET, "V02")
    assert "SHA2(y, 256) IS DISTINCT FROM sha" in v02 and "sha IS DISTINCT FROM expected_sha" in v02
    assert "reg_rows <> 1 OR y IS NULL" in v02
    assert "batch_version = 'm8-ws' AND test_id = 'C01'" in v02
    assert "test_id = 'P00'" in v02 and "test_id = 'V01'" in v02
    assert v02.index("IF (c_ok = 0 OR p_ok = 0 OR v_ok = 0)") < v02.index("CALL SYSTEM$")
    assert v02.index("registry guard failed") < v02.index("CALL SYSTEM$")
    assert v02.index("rename guard failed") < v02.index("CALL SYSTEM$")


@pytest.mark.parametrize(("test_id", "prerequisite"), [("V03", "V02"), ("V04", "V02"), ("V05", "V04")])
def test_each_check_gates_on_its_predecessor_before_acting(test_id, prerequisite):
    block = _block(SHEET, test_id)
    gate = block.index(f"test_id = '{prerequisite}'")
    blocked = block.index("'BLOCKED'")
    assert gate < blocked < block.index("RETURN", blocked) < block.index("'PASS'", blocked)


@pytest.mark.parametrize("test_id", ["V00", "V01", "V03", "V05"])
def test_checks_keep_the_reviewed_batch_003_failure_rules(test_id):
    assert _fail_condition(_block(SHEET, test_id)) == _fail_condition(_block(BATCH, test_id))


def test_v04_keeps_the_batch_rule_and_adds_the_exact_vector():
    added = " OR r <> 1 OR c <> 2 OR h <> 1 OR m <> 1 OR l <> 1 OR uc <> 2"
    assert _fail_condition(_block(SHEET, "V04")) == _fail_condition(_block(BATCH, "V04")) + added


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
    logged = set(re.findall(r"SELECT '(?:003-r1(?:-ws)?|m8-ws)', '(\w+)'", SHEET))
    assert logged == {"C01", "P00", "V00", "V01", "V02", "V03", "V04", "V05", "R01"}
    rpt = SHEET[SHEET.index("-- RPT ·") :]
    assert set(re.findall(r"\('([A-Z]\d\d)', \d+\)", rpt)) == logged
    assert "= 9, 'VERIFIED'" in rpt and "= 8" not in rpt


def test_documented_vector_is_consistent_with_the_gates_and_the_live_harness():
    """5/4/1/2/1/1/1/2 is the 2026-12-10 Snowflake source profile (PROJECT_STATE). The fixture
    backend deliberately uses different synthetic data, so it is not the reference here."""
    t, u, r, c, h, m, low, uc = 5, 4, 1, 2, 1, 1, 1, 2
    assert c + h + m + low == t and r + u == t and uc <= c
    assert "t <> 5 OR u <> 4" in _block(SHEET, "V04") and "t <> 5 OR u <> 4" in _block(SHEET, "V01")
    live = (ROOT / "backend/tests/test_snowflake_live.py").read_text(encoding="utf-8")
    assert 's["TOTAL_INCIDENTS"] == 5 and s["UNRESOLVED_INCIDENTS"] == 4' in live
    assert "core=5/4/1/2/1/1/1/2" in SHEET
    assert "r <> 1 OR c <> 2 OR h <> 1 OR m <> 1 OR l <> 1 OR uc <> 2" in _block(SHEET, "V04")


def _ossie_check():
    spec = importlib.util.spec_from_file_location("ossie_check", ROOT / "tools/ossie_check.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules.setdefault("ossie_check", module)  # dataclasses resolve their module by name
    spec.loader.exec_module(module)
    return module


def test_rehearsal_portion_passes_the_ossie_sql_safety_check(tmp_path, capsys):
    rehearsal = tmp_path / "rehearsal.sql"
    rehearsal.write_text(SHEET[SHEET.index("-- P00 ·") :], encoding="utf-8")
    args = ["--allow-import-target", "REVORA_DB.QUALITY", "--allow-model", "OSSIE_RT_SERVICE_HEALTH_V2"]
    assert _ossie_check().main(["sql-safety", str(rehearsal), *args]) == 0, capsys.readouterr().out


def test_whole_worksheet_trips_sql_safety_only_for_the_approved_monitor(capsys):
    args = ["--allow-import-target", "REVORA_DB.QUALITY", "--allow-model", "OSSIE_RT_SERVICE_HEALTH_V2"]
    assert _ossie_check().main(["sql-safety", str(SHEET_PATH), *args]) == 1
    findings = re.findall(r"^FAIL  \[(Q\d+)\]", capsys.readouterr().out, re.M)
    assert sorted(findings) == ["Q003", "Q007"]  # one ALTER WAREHOUSE, one CREATE RESOURCE MONITOR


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
        "FUTURE",
        " ON ALL ",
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
    selected = {
        t.removeprefix("TABLE ").removeprefix("VIEW ")
        for p, t, _ in _grants()
        if p == "SELECT" and not t.startswith("SEMANTIC VIEW ")
    }
    assert selected == backend


SEMANTIC_VIEWS = {
    f"{DB}.SEMANTICS.SERVICE_HEALTH",
    f"{DB}.SEMANTICS.SERVICE_HEALTH_OSSIE_TEST",
    f"{DB}.SEMANTICS.SERVICE_HEALTH_V2",
    f"{DB}.QUALITY.OSSIE_RT_FIXTURE",
    f"{DB}.QUALITY.OSSIE_RT_FIXTURE_GEN2",
    f"{DB}.QUALITY.OSSIE_RT_SERVICE_HEALTH_V2",
}


def test_semantic_view_grants_name_each_existing_view_and_select_only_the_promoted_one():
    """No ON ALL / ON FUTURE grants: a view created later stays invisible until a reviewed grant
    names it. SELECT (data access) is granted on the promoted SERVICE_HEALTH_V2 only."""
    refs = [t for p, t, _ in _grants() if p == "REFERENCES"]
    assert all(t.startswith("SEMANTIC VIEW ") for t in refs)
    assert sorted(t.removeprefix("SEMANTIC VIEW ") for t in refs) == sorted(SEMANTIC_VIEWS)
    semantic_select = [t for p, t, _ in _grants() if p == "SELECT" and t.startswith("SEMANTIC VIEW ")]
    assert semantic_select == [f"SEMANTIC VIEW {DB}.SEMANTICS.SERVICE_HEALTH_V2"]
    code = _code(ADMIN).upper()
    assert "SEMANTIC VIEWS IN SCHEMA" not in code and "ON FUTURE" not in code


def test_object_kinds_match_the_live_account():
    """ENTITY_RELATIONSHIPS is a view in Snowflake (live inspection, 2026-12-14); GRANT ... ON TABLE
    on a view fails, so the kind must match."""
    kinds = {
        t.split()[1]: t.split()[0] for p, t, _ in _grants() if p == "SELECT" and not t.startswith("SEMANTIC VIEW ")
    }
    assert kinds[f"{DB}.{RELATIONSHIPS_SCHEMA}.{RELATIONSHIPS_TABLE}"] == "VIEW"
    assert {k for n, k in kinds.items() if n != f"{DB}.{RELATIONSHIPS_SCHEMA}.{RELATIONSHIPS_TABLE}"} == {"TABLE"}


def test_schema_usage_matches_tables_and_semantic_view_schemas():
    usage = {
        t.removeprefix("SCHEMA ").split(".")[1] for p, t, _ in _grants() if p == "USAGE" and t.startswith("SCHEMA")
    }
    tables = {t.split(".")[1] for p, t, _ in _grants() if p == "SELECT"}
    views = {t.split(".")[1] for p, t, _ in _grants() if p == "REFERENCES"}
    assert usage == tables | views == {"CORE", "ONTOLOGY", "GOVERNANCE", "SEMANTICS", "QUALITY"}


@pytest.mark.parametrize("user", ["REVORA_API_SVC", "REVORA_API_DEV_SVC"])
def test_service_users_are_key_pair_only_with_no_secondary_roles(user):
    created = re.search(rf"CREATE USER IF NOT EXISTS {user}\b(.*?);", _code(ADMIN), re.S)
    altered = re.search(rf"ALTER USER {user} SET TYPE(.*?);", _code(ADMIN), re.S)
    assert created is not None and altered is not None
    for props in (" ".join(created.group(1).split()), "TYPE " + " ".join(altered.group(1).split())):
        assert "TYPE = SERVICE" in props and f"DEFAULT_ROLE = {ROLE}" in props
        assert "DEFAULT_SECONDARY_ROLES = ()" in props
        assert "PASSWORD" not in props


def test_production_and_development_identities_are_separate():
    assert re.findall(r"GRANT ROLE (\w+) TO (ROLE|USER) (\w+);", _code(ADMIN)) == [
        (ROLE, "ROLE", "SYSADMIN"),
        (ROLE, "USER", "REVORA_API_SVC"),
        (ROLE, "USER", "REVORA_API_DEV_SVC"),
    ]
    keys = re.findall(r"ALTER USER (\w+) SET RSA_PUBLIC_KEY = '<(\w+)>';", _code(ADMIN))
    assert keys == [
        ("REVORA_API_SVC", "PASTE_PROD_PUBLIC_KEY_BODY"),
        ("REVORA_API_DEV_SVC", "PASTE_DEV_PUBLIC_KEY_BODY"),
    ]


def test_no_key_material_is_committed():
    assert "<PASTE_PROD_PUBLIC_KEY_BODY>" in ADMIN and "<PASTE_DEV_PUBLIC_KEY_BODY>" in ADMIN
    assert not re.search(r"MII[A-Za-z0-9+/]{20,}", ADMIN + SHEET)
    assert "PRIVATE KEY" not in (ADMIN + SHEET).upper()


CLEANUP = (ROOT / "snowflake/admin/012_credential_cleanup.sql").read_text(encoding="utf-8")


def test_cleanup_changes_only_the_recon_key_its_role_and_the_production_keys():
    code = _code(CLEANUP)
    statements = [s.strip() for s in re.findall(r"^\s*((?:ALTER|DROP|REVOKE|GRANT|CREATE)\b[^;]*;)", code, re.M | re.I)]
    assert statements == [
        "DROP ROLE IF EXISTS REVORA_RECON_RO;",
        "ALTER USER REVORA_API_SVC UNSET RSA_PUBLIC_KEY;",
        "ALTER USER REVORA_API_SVC UNSET RSA_PUBLIC_KEY_2;",
    ]
    for dml in ("DELETE", "UPDATE", "INSERT", "TRUNCATE", "MERGE"):
        assert not re.search(rf"\b{dml}\b", code, re.I)
    # The only dynamic statement removes the named inspection key from the caller, nothing else.
    assert "REMOVE KEY PAIR REVORA_RECON_KEY'" in code
    assert code.count("EXECUTE IMMEDIATE :stmt") == 1


def test_cleanup_never_touches_the_active_development_identity():
    code = _code(CLEANUP)
    dev_lines = [ln.strip() for ln in code.splitlines() if "REVORA_API_DEV_SVC" in ln]
    assert dev_lines == ["DESC USER REVORA_API_DEV_SVC;"]
    for untouched in ("REVORA_API_READER", "REVORA_DEV_WH", "RESOURCE MONITOR", "ROLE PUBLIC", "DISABLE"):
        assert untouched not in code.upper()
