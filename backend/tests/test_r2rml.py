"""R2RML mapping: it agrees with the backend's RDF view, and every consistency check fires."""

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
MAPPING = SETTINGS.mappings_path.read_text(encoding="utf-8")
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
    verified = {(u.table, u.column) for u in report.columns if u.status == "verified"}
    assert verified == {
        ("REVORA_DB.CORE.INCIDENTS", c) for c in ("INCIDENT_ID", "APPLICATION_ID", "SEVERITY", "STATUS", "OPENED_AT")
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
    assert column_status("REVORA_DB.ONTOLOGY.ENTITY_RELATIONSHIPS", "TARGET_ENTITY_ID") == "candidate"
    assert column_status("REVORA_DB.CORE.APPLICATIONS", "OWNER_EMAIL") == "unknown"


def test_bridge_links_ossie_fields_to_columns_and_predicates(client):
    body = client.get("/api/v1/ontology/bridge").json()
    assert body["conforms"] is True and body["triples_maps"] == 9
    assert body["columns"] == {"verified": 5, "candidate": 12, "unknown": 0}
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
