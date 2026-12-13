"""M7: executable data contract, batch parsing and dry-run ingestion (fixture data only)."""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from revora_api.auth.model import Role
from revora_api.data.fixture import DEFAULT_FIXTURE, FixtureRepository
from revora_api.domain.ingest import parse_batch
from revora_api.domain.ontology import load_ontology
from revora_api.domain.quality import check_tables
from revora_api.errors import ApiError, DataSourceNotConfigured
from revora_api.main import create_app
from revora_api.settings import Settings

DATA: dict[str, Any] = {k: v for k, v in json.loads(Path(DEFAULT_FIXTURE).read_text()).items() if isinstance(v, list)}


@pytest.fixture(scope="module")
def onto():
    return load_ontology(Settings(env="test", _env_file=None).ontology_path)  # type: ignore[call-arg]


def failing(tables: dict[str, Any], onto) -> dict[str, int]:
    return {c.code: c.failed for c in check_tables(tables, onto).checks if c.failed}


def test_fixture_passes_with_only_the_planted_unmapped_code(onto):
    report = check_tables(DATA, onto)
    assert report.errors == 0
    assert failing(DATA, onto) == {"Q010": 1}  # D-PLAT MONITORS R-K8S-01, also reported as G003
    assert all(c.checked > 0 for c in report.checks)


def mutate(table: str, index: int, **changes: Any) -> dict[str, Any]:
    t = copy.deepcopy(DATA)
    t[table][index].update(changes)
    return t


@pytest.mark.parametrize(
    ("tables", "code"),
    [
        (mutate("DEPARTMENTS", 0, DEPARTMENT_ID=""), "Q002"),
        (mutate("DEPARTMENTS", 1, DEPARTMENT_ID=DATA["DEPARTMENTS"][0]["DEPARTMENT_ID"]), "Q003"),
        (mutate("APPLICATIONS", 0, APPLICATION_NAME="  "), "Q004"),
        (mutate("INCIDENTS", 0, SEVERITY="SEV1"), "Q005"),
        (mutate("INCIDENTS", 0, STATUS=None), "Q006"),
        (mutate("INCIDENTS", 0, OPENED_AT="last tuesday"), "Q007"),
        (mutate("INCIDENTS", 0, APPLICATION_ID="A-GHOST"), "Q008"),
        (mutate("ENTITY_RELATIONSHIPS", 0, SOURCE_ENTITY_TYPE="SPACESHIP"), "Q009"),
        (mutate("ENTITY_RELATIONSHIPS", 0, RELATIONSHIP_TYPE="HAUNTS"), "Q010"),
        (mutate("ENTITY_RELATIONSHIPS", 0, TARGET_ENTITY_ID="D-GHOST"), "Q011"),
        (mutate("APPLICATIONS", 0, APPLICATION_NAME='=HYPERLINK("http://x")'), "Q013"),
        (mutate("INCIDENTS", 0, STATUS="Resolvd"), "Q014"),
    ],
    ids=[
        "blank-id",
        "dup-id",
        "blank-label",
        "severity",
        "status",
        "timestamp",
        "dangling-app",
        "unknown-type",
        "unknown-code",
        "dangling-endpoint",
        "formula",
        "status-typo",
    ],
)
def test_each_check_fires_exactly_where_planted(onto, tables, code):
    got = failing(tables, onto)
    expected = {"Q010": 2 if code == "Q010" else 1}
    if code != "Q010":
        expected[code] = 1
    if code in ("Q002", "Q003"):  # the department lost its id, so relationships to it now dangle
        expected["Q011"] = 2
    if code == "Q003":  # both rows that share the id are flagged
        expected["Q003"] = 2
    assert got == expected


def test_missing_id_column_and_duplicate_relationships(onto):
    t = copy.deepcopy(DATA)
    t["CLOUD_RESOURCES"] = [{"LABEL": "x"}]
    t["ENTITY_RELATIONSHIPS"].append(dict(DATA["ENTITY_RELATIONSHIPS"][0]))
    got = failing(t, onto)
    assert got.get("Q001") == 1 and got.get("Q012") == 1


def test_lowercase_severity_and_negative_numbers_are_fine(onto):
    t = mutate("INCIDENTS", 0, SEVERITY="critical", TITLE="-5")
    assert failing(t, onto) == {"Q010": 1}


# ------------------------------------------------------------------ parsing
def test_csv_and_json_parse_to_upper_case_rows():
    assert parse_batch("csv", "department_id,DEPARTMENT_NAME\nD-1,Ops\n\n", max_rows=10) == [
        {"DEPARTMENT_ID": "D-1", "DEPARTMENT_NAME": "Ops"}
    ]
    assert parse_batch("json", '[{"department_id": "D-1", "n": 2}]', max_rows=10) == [{"DEPARTMENT_ID": "D-1", "N": 2}]


@pytest.mark.parametrize(
    ("fmt", "content"),
    [
        ("csv", ""),
        ("csv", "a,A\n1,2"),
        ("csv", "a b\n1"),
        ("csv", "a,b\n1"),
        ("csv", "a\n" + "x\n" * 11),
        ("csv", 'a\n"unterminated\n'),
        ("csv", ",".join(f"c{i}" for i in range(65))),
        ("csv", "a\n" + "x" * 4097),
        ("json", '{"a": 1}'),
        ("json", '[{"a": {"b": 1}}]'),
        ("json", "[1]"),
        ("json", "[" * 100_000),
        ("json", '[{"a; DROP": 1}]'),
    ],
    ids=[
        "empty",
        "dup-header",
        "bad-header",
        "ragged",
        "too-many-rows",
        "bad-quote",
        "too-many-cols",
        "long-cell",
        "not-array",
        "nested",
        "not-object",
        "deep",
        "bad-key",
    ],
)
def test_batch_parser_rejects(fmt, content):
    with pytest.raises(ApiError) as exc:
        parse_batch(fmt, content, max_rows=10)
    assert exc.value.status_code == 400


# ------------------------------------------------------------------ API
def make(settings: Settings, role: Role = Role.ANALYST) -> TestClient:
    s = settings.model_copy(update={"dev_role": role})
    return TestClient(create_app(s, FixtureRepository(), graph_ttl_seconds=0))


def test_quality_endpoint_is_labelled_fixture(client):
    body = client.get("/api/v1/data/quality").json()
    assert body["passed"] is True and body["errors"] == 0 and body["warnings"] == 1
    assert body["provenance"]["source"] == "fixture" and "FIXTURE" in body["provenance"]["notes"][0]
    assert set(body["catalogue"]) == {f"Q{n:03d}" for n in range(1, 15)}


def test_dry_run_reports_inserts_updates_and_rejections_without_writing(settings):
    c = make(settings)
    csv_text = (
        "INCIDENT_ID,APPLICATION_ID,SEVERITY,STATUS,OPENED_AT,TITLE\n"
        "INC-1001,A-ATLAS,HIGH,OPEN,2026-12-01T00:00:00Z,existing id\n"
        "INC-9001,A-ATLAS,low,OPEN,2026-12-01T00:00:00Z,new\n"
        "INC-9002,A-GHOST,HIGH,OPEN,2026-12-01T00:00:00Z,dangling app\n"
        "INC-9003,A-ATLAS,SEV0,OPEN,soon,two errors one row\n"
        "INC-9004,A-ATLAS,LOW,OPEN,2026-12-01T00:00:00Z,=1+1\n"
    )
    before = json.loads(Path(DEFAULT_FIXTURE).read_text())
    r = c.post("/api/v1/data/dry-run", json={"table": "INCIDENTS", "format": "csv", "content": csv_text})
    body = r.json()
    assert r.status_code == 200, body
    assert (body["rows_received"], body["would_update"], body["would_insert"], body["rejected"]) == (5, 1, 2, 2)
    assert body["rejected_rows"] == [3, 4] and body["warnings"] == 1 and body["written"] is False
    assert body["reference_source"] == "fixture" and any("synthetic fixture" in n for n in body["notes"])
    assert json.loads(Path(DEFAULT_FIXTURE).read_text()) == before  # nothing written


def test_dry_run_without_reference_data_skips_existence_checks_and_says_so(settings, monkeypatch):
    c = make(settings)

    def unavailable(*args: Any, **kwargs: Any) -> Any:
        raise DataSourceNotConfigured("Snowflake is not configured.")

    monkeypatch.setattr(c.app.state.ctx.repo, "fetch_entities", unavailable)  # type: ignore[attr-defined]
    content = json.dumps(
        [
            {
                "INCIDENT_ID": "I-1",
                "APPLICATION_ID": "A-GHOST",
                "SEVERITY": "LOW",
                "STATUS": "OPEN",
                "OPENED_AT": "2026-12-01T00:00:00Z",
            }
        ]
    )
    body = c.post("/api/v1/data/dry-run", json={"table": "INCIDENTS", "format": "json", "content": content}).json()
    assert body["reference_source"] is None and body["rejected"] == 0
    assert all(ch["code"] not in ("Q008", "Q011") for ch in body["checks"])
    assert any("DATA_SOURCE_NOT_CONFIGURED" in n and "skipped" in n for n in body["notes"])


def test_dry_run_requires_analyst_and_a_known_table(settings):
    viewer = make(settings, Role.VIEWER)
    req = {"table": "DEPARTMENTS", "format": "csv", "content": "DEPARTMENT_ID\nD-1\n"}
    assert viewer.post("/api/v1/data/dry-run", json=req).status_code == 403
    assert viewer.get("/api/v1/data/quality").status_code == 200
    analyst = make(settings)
    assert analyst.post("/api/v1/data/dry-run", json=req | {"table": "USERS"}).status_code == 422
    assert analyst.post("/api/v1/data/dry-run", json=req | {"format": "xlsx"}).status_code == 422


def test_status_vocabulary_matches_the_batch_003_gate():
    """Q014 and batch 003's V01 must accept the same statuses, or the local contract and the
    Snowflake gate would disagree about the same data."""
    import re
    from pathlib import Path

    from revora_api.contracts import INCIDENT_STATUSES, RESOLVED_STATUSES

    sql = (Path(__file__).resolve().parents[2] / "snowflake/batches/003_service_health_v2.sql").read_text()
    block = re.search(r"UPPER\(status\) NOT IN \(([^)]*)\)", sql)
    assert block is not None
    assert tuple(re.findall(r"'([A-Z_]+)'", block.group(1))) == INCIDENT_STATUSES
    assert set(RESOLVED_STATUSES) <= set(INCIDENT_STATUSES)


def test_known_statuses_pass_case_insensitively(onto):
    t = copy.deepcopy(DATA)
    t["INCIDENTS"][0]["STATUS"] = " in_progress "
    assert "Q014" not in failing(t, onto)
