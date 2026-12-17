"""R2RML mappings: each agrees with the backend's RDF view of its own schema, and every
consistency check fires. `MAPPING` is the labelled fixture's mapping; `LIVE` maps the live
Snowflake schema (INCIDENT_TITLE, and the SOURCE_CLASS/SOURCE_ID/... relationship view)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from revora_api.data.fixture import FixtureRepository
from revora_api.domain.ontology import Ontology, load_ontology
from revora_api.domain.r2rml import apply_mapping, column_status, parse_mapping, validate_mapping
from revora_api.domain.shacl import to_rdf
from revora_api.services.graph_service import GraphService
from revora_api.settings import Settings

SETTINGS = Settings(env="test", data_source="fixture", _env_file=None)  # type: ignore[call-arg]
MAPPING = SETTINGS.fixture_mappings_path.read_text(encoding="utf-8")
LIVE = SETTINGS.mappings_path.read_text(encoding="utf-8")
# INFORMATION_SCHEMA columns of the live tables, read through the live service identity on
# 2026-12-16 (GET /api/v1/system/contract). The opt-in live test re-reads them.
LIVE_COLUMNS = {
    "DEPARTMENTS": {"DEPARTMENT_ID", "DEPARTMENT_NAME", "BUSINESS_UNIT"},
    "APPLICATIONS": {"APPLICATION_ID", "APPLICATION_NAME", "DEPARTMENT_ID", "CRITICALITY", "STATUS"},
    "CLOUD_RESOURCES": {
        "RESOURCE_ID",
        "RESOURCE_NAME",
        "RESOURCE_TYPE",
        "APPLICATION_ID",
        "MONTHLY_COST_USD",
        "STATUS",
    },
    "INCIDENTS": {"INCIDENT_ID", "INCIDENT_TITLE", "APPLICATION_ID", "SEVERITY", "STATUS", "OPENED_AT"},
    "ENTITY_RELATIONSHIPS": {"SOURCE_CLASS", "SOURCE_ID", "RELATIONSHIP", "TARGET_CLASS", "TARGET_ID"},
}
LIVE_CLASS = {"APPLICATION": "Application", "CLOUD_RESOURCE": "CloudResource", "DEPARTMENT": "Department"}
FIXTURE = Path(__file__).parents[1] / "src" / "revora_api" / "fixtures" / "dev_dataset.json"


@pytest.fixture(scope="module")
def onto() -> Ontology:
    return load_ontology(SETTINGS.ontology_path)


def codes(text: str, onto: Ontology) -> set[str]:
    return {f.code for f in validate_mapping(parse_mapping(text), onto).findings}


def test_mapping_is_consistent(onto):
    report = validate_mapping(parse_mapping(MAPPING), onto)
    assert report.conforms and report.findings == []
    assert len(report.maps) == 9
    candidates = {(u.table.split(".")[-1], u.column) for u in report.columns if u.status == "candidate"}
    # The fixture's older names are candidates, never presented as verified Snowflake columns.
    assert candidates == {("INCIDENTS", "TITLE")} | {
        ("ENTITY_RELATIONSHIPS", c)
        for c in (
            "SOURCE_ENTITY_ID",
            "TARGET_ENTITY_ID",
            "RELATIONSHIP_TYPE",
            "SOURCE_ENTITY_TYPE",
            "TARGET_ENTITY_TYPE",
        )
    }


def test_mapping_over_fixture_rows_equals_the_backend_rdf_view(onto):
    tables = {k: v for k, v in json.loads(FIXTURE.read_text()).items() if isinstance(v, list)}
    from_mapping = apply_mapping(parse_mapping(MAPPING), tables)
    from_backend, _ = to_rdf(GraphService(FixtureRepository(), onto, SETTINGS).get().graph)
    assert len(from_backend) > 100
    assert set(from_mapping) == set(from_backend)


def test_unknown_class_and_predicate_are_reported(onto):
    bad = MAPPING.replace("rr:class rev:Department", "rr:class rev:Team").replace(
        "rr:predicate rev:severity", "rr:predicate rev:priority"
    )
    assert {"R001", "R002", "R007"} <= codes(bad, onto)


def test_range_violation_is_reported(onto):
    bad = MAPPING.replace(
        'rr:template "https://revora.dev/data/CloudResource/{TARGET_ENTITY_ID}"',
        'rr:template "https://revora.dev/data/Department/{TARGET_ENTITY_ID}"',
    )
    assert "R004" in codes(bad, onto)


def test_relationship_codes_must_match_the_ontology(onto):
    bad = MAPPING.replace("IN ('HOSTED_ON', 'RUNS_ON', 'USES')", "IN ('RUNS_ON')")
    assert codes(bad, onto) == {"R006"}


def test_columns_outside_the_contract_are_reported(onto):
    bad = MAPPING.replace('rr:column "TITLE"', 'rr:column "SUMMARY"')
    assert codes(bad, onto) == {"R005"}


def test_unmapped_property_is_a_warning(onto):
    start = MAPPING.index("rmap:Owns a rr:TriplesMap")
    end = MAPPING.index("rmap:RunsOn a rr:TriplesMap")
    report = validate_mapping(parse_mapping(MAPPING[:start] + MAPPING[end:]), onto)
    assert report.conforms
    assert [(f.code, f.severity, f.subject) for f in report.findings] == [("R008", "warning", "owns")]


def test_column_status():
    assert column_status("REVORA_DB.CORE.INCIDENTS", "severity") == "verified"
    assert column_status("REVORA_DB.CORE.INCIDENTS", "TITLE") == "candidate"
    assert column_status("REVORA_DB.CORE.INCIDENTS", "INCIDENT_TITLE") == "verified"
    assert column_status("REVORA_DB.ONTOLOGY.ENTITY_RELATIONSHIPS", "TARGET_ENTITY_ID") == "candidate"
    assert column_status("REVORA_DB.ONTOLOGY.ENTITY_RELATIONSHIPS", "TARGET_ID") == "verified"
    assert column_status("REVORA_DB.CORE.APPLICATIONS", "OWNER_EMAIL") == "unknown"


def test_bridge_links_ossie_fields_to_columns_and_predicates(client):
    body = client.get("/api/v1/ontology/bridge").json()
    assert body["conforms"] is True and body["triples_maps"] == 9
    assert body["columns"] == {"verified": 11, "candidate": 6, "unknown": 0}
    assert body["mapping_source"] == "ontology/mappings.fixture.r2rml.ttl"
    incident = next(k for k in body["classes"] if k["class_name"] == "Incident")
    assert incident["attributes"][0]["predicate"] == "rev:entityId"
    opened = next(a for a in incident["attributes"] if a["column"] == "OPENED_AT")
    assert opened["datatype"] == "xsd:dateTime"
    [ds] = incident["ossie"]
    assert (ds["model"], ds["dataset"]) == ("SERVICE_HEALTH_V2", "incidents")
    links = {f["name"]: (f["column"], f["predicate"]) for f in ds["fields"]}
    assert links["severity"] == ("SEVERITY", "rev:severity")
    assert links["application_id"] == ("APPLICATION_ID", "rev:affects")
    sources = {(r["property"], r["source"]) for r in incident["relationships"]}
    assert sources == {("rev:affects", "foreign_key"), ("rev:affects", "relationship_table")}


def test_bridge_is_served_from_git_even_when_snowflake_is_not_configured():
    from fastapi.testclient import TestClient

    from revora_api.main import create_app

    c = TestClient(create_app(Settings(_env_file=None, env="test")))  # type: ignore[call-arg]
    assert c.get("/api/v1/graph").status_code == 503
    assert c.get("/api/v1/ontology/bridge").json()["conforms"] is True
    r = c.get("/api/v1/ontology/mappings")
    assert r.status_code == 200 and "rr:TriplesMap" in r.text


def test_inferred_only_properties_may_not_be_mapped_from_tables(onto):
    extra = """
rmap:AffectedBy a rr:TriplesMap ;
    rr:logicalTable [ rr:tableName "REVORA_DB.CORE.INCIDENTS" ] ;
    rr:subjectMap [ rr:template "https://revora.dev/data/Application/{APPLICATION_ID}" ] ;
    rr:predicateObjectMap [ rr:predicate rev:affectedBy ;
                            rr:objectMap [ rr:template "https://revora.dev/data/Incident/{INCIDENT_ID}" ] ] .
"""
    report = validate_mapping(parse_mapping(MAPPING + extra), onto)
    r009 = [f for f in report.findings if f.code == "R009"]
    assert len(r009) == 1 and r009[0].severity == "error" and not report.conforms


def _live_shaped_tables() -> dict[str, list[dict[str, object]]]:
    """The fixture rows rewritten into the live schema: INCIDENT_TITLE, the SOURCE_CLASS/...
    relationship view with camelCase codes, `runsOn` rows stored as inverse `supports` rows, and
    explicit `affects` rows, as in Snowflake."""
    data = json.loads(FIXTURE.read_text())
    tables = {k: [dict(r) for r in v] for k, v in data.items() if isinstance(v, list)}
    for r in tables["INCIDENTS"]:
        r["INCIDENT_TITLE"] = r.pop("TITLE")
    rels = []
    for r in tables["ENTITY_RELATIONSHIPS"]:
        src, tgt = (
            LIVE_CLASS.get(r["SOURCE_ENTITY_TYPE"], r["SOURCE_ENTITY_TYPE"]),
            LIVE_CLASS.get(r["TARGET_ENTITY_TYPE"], r["TARGET_ENTITY_TYPE"]),
        )
        row = {"SOURCE_CLASS": src, "SOURCE_ID": r["SOURCE_ENTITY_ID"], "RELATIONSHIP": r["RELATIONSHIP_TYPE"]}
        row |= {"TARGET_CLASS": tgt, "TARGET_ID": r["TARGET_ENTITY_ID"]}
        if r["RELATIONSHIP_TYPE"] == "OWNED_BY":
            row["RELATIONSHIP"] = "ownedBy"
        if r["RELATIONSHIP_TYPE"] == "RUNS_ON":
            row = {"SOURCE_CLASS": tgt, "SOURCE_ID": row["TARGET_ID"], "RELATIONSHIP": "supports"} | {
                "TARGET_CLASS": src,
                "TARGET_ID": row["SOURCE_ID"],
            }
        rels.append(row)
    for i in tables["INCIDENTS"]:
        rels.append(
            {"SOURCE_CLASS": "Incident", "SOURCE_ID": i["INCIDENT_ID"], "RELATIONSHIP": "affects"}
            | {"TARGET_CLASS": "Application", "TARGET_ID": i["APPLICATION_ID"]}
        )
    tables["ENTITY_RELATIONSHIPS"] = rels
    return tables


def test_live_mapping_is_consistent_and_names_only_verified_live_columns(onto):
    report = validate_mapping(parse_mapping(LIVE), onto)
    assert report.conforms and report.findings == []
    assert len(report.maps) == 10
    assert {u.status for u in report.columns} == {"verified"}
    for u in report.columns:
        assert u.column in LIVE_COLUMNS[u.table.split(".")[-1]], u


def test_live_mapping_over_live_shaped_rows_equals_the_backend_rdf_view(onto):
    tables = _live_shaped_tables()
    for name, rows in tables.items():  # every column of the rewritten rows exists live
        assert set(rows[0]) <= LIVE_COLUMNS[name], name
    assert set(tables["ENTITY_RELATIONSHIPS"][0]) == LIVE_COLUMNS["ENTITY_RELATIONSHIPS"]
    from_mapping = apply_mapping(parse_mapping(LIVE), tables)
    repo = FixtureRepository(data=tables)
    from_backend, _ = to_rdf(GraphService(repo, onto, SETTINGS).get().graph)
    assert len(from_backend) > 100
    assert set(from_mapping) == set(from_backend)
    # Same facts as the fixture schema: the two mappings describe one model.
    fixture_tables = {k: v for k, v in json.loads(FIXTURE.read_text()).items() if isinstance(v, list)}
    assert set(from_mapping) == set(apply_mapping(parse_mapping(MAPPING), fixture_tables))


def test_inverse_map_must_use_the_inverse_code_and_swap_types(onto):
    assert codes(LIVE.replace("IN ('SUPPORTS')", "IN ('RUNS_ON')"), onto) == {"R006"}
    swapped = LIVE.replace(
        "  AND UPPER(SOURCE_CLASS) IN ('CLOUDRESOURCE', 'CLOUD_RESOURCE', 'CLOUD_RESOURCES', 'RESOURCE')\n"
        "  AND UPPER(TARGET_CLASS) IN ('APP', 'APPLICATION', 'APPLICATIONS')",
        "  AND UPPER(SOURCE_CLASS) IN ('APP', 'APPLICATION', 'APPLICATIONS')\n"
        "  AND UPPER(TARGET_CLASS) IN ('CLOUDRESOURCE', 'CLOUD_RESOURCE', 'CLOUD_RESOURCES', 'RESOURCE')",
    )
    assert swapped != LIVE and codes(swapped, onto) == {"R006"}


def test_the_old_fixture_title_column_is_not_in_the_live_mapping():
    assert 'rr:column "TITLE"' not in LIVE and 'rr:column "INCIDENT_TITLE"' in LIVE
    assert "SOURCE_ENTITY_ID" not in LIVE and "RELATIONSHIP_TYPE" not in LIVE


def test_backend_serves_the_mapping_of_its_data_source():
    assert SETTINGS.active_mappings_path == SETTINGS.fixture_mappings_path
    live = Settings(env="test", data_source="snowflake", _env_file=None)  # type: ignore[call-arg]
    assert live.active_mappings_path == live.mappings_path
