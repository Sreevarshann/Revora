"""Live, read-only Snowflake integration tests. Opt-in: REVORA_SNOWFLAKE_IT=1 plus the
REVORA_SNOWFLAKE_* settings. They never write: every statement also passes
assert_read_only before it reaches the driver. Until they have been run, the live
integration is UNVERIFIED."""

from __future__ import annotations

import os

import pytest

from revora_api.data.snowflake import SnowflakeRepository
from revora_api.settings import Settings

pytestmark = [
    pytest.mark.snowflake,
    pytest.mark.skipif(os.environ.get("REVORA_SNOWFLAKE_IT") != "1", reason="live Snowflake tests are opt-in"),
]


@pytest.fixture(scope="module")
def repo() -> SnowflakeRepository:
    s = Settings()
    assert not s.snowflake_missing(), f"missing settings: {s.snowflake_missing()}"
    return SnowflakeRepository(s)


def test_ping_uses_a_non_admin_role(repo):
    info = repo.ping()
    assert info["ROLE"] not in {"ACCOUNTADMIN", "SECURITYADMIN", "SYSADMIN", "ORGADMIN"}


def test_incident_summary_matches_verified_counts(repo):
    s = repo.incident_summary()
    assert s["TOTAL_INCIDENTS"] == 5 and s["UNRESOLVED_INCIDENTS"] == 4


def test_contract_tables_are_visible(repo):
    tables = {(r["TABLE_SCHEMA"], r["TABLE_NAME"]) for r in repo.fetch_columns()}
    assert ("CORE", "INCIDENTS") in tables and ("ONTOLOGY", "ENTITY_RELATIONSHIPS") in tables


def test_bounded_reads_repeat_exactly(repo):
    # ORDER BY ALL must give the same truncated slice on every read (Mission 6, A2).
    from revora_api.contracts import ENTITY_TABLES

    table = next(iter(ENTITY_TABLES.values()))
    first, second = repo.fetch_entities(table, 2), repo.fetch_entities(table, 2)
    assert first.rows == second.rows
    rel_a, rel_b = repo.fetch_relationships(3), repo.fetch_relationships(3)
    assert rel_a.rows == rel_b.rows


def test_every_contract_entity_table_is_readable(repo):
    from revora_api.contracts import ENTITY_TABLES

    for table in ENTITY_TABLES.values():
        res = repo.fetch_entities(table, 1)
        assert res.columns, table.class_name


def test_semantic_view_listing_is_complete(repo):
    # Raises DataSourceUnavailable instead of returning a partial list (Mission 6, A1).
    assert isinstance(repo.list_semantic_views(), list)


def test_native_semantic_view_metrics_equal_the_core_calculation(repo):
    # Needs SELECT on SEMANTICS.SERVICE_HEALTH_V2 (script 010). Verified vector 5/4/1/2/1/1/1/2.
    native = repo.semantic_view_metrics()
    assert native.query_id
    row = {k.upper(): int(v) for k, v in native.rows[0].items()}
    assert row == {k.upper(): int(v) for k, v in repo.incident_summary().items()}
    assert [
        row[k]
        for k in (
            "TOTAL_INCIDENTS",
            "UNRESOLVED_INCIDENTS",
            "RESOLVED_INCIDENTS",
            "CRITICAL_INCIDENTS",
            "HIGH_INCIDENTS",
            "MEDIUM_INCIDENTS",
            "LOW_INCIDENTS",
            "UNRESOLVED_CRITICAL_INCIDENTS",
        )
    ] == [5, 4, 1, 2, 1, 1, 1, 2]


def test_live_graph_builds_without_contract_errors(repo):
    """The entity graph from live CORE tables and ONTOLOGY.ENTITY_RELATIONSHIPS: every relationship
    row maps to an ontology property and both endpoints exist (regression for 2026-12-15)."""
    from pathlib import Path

    from revora_api.domain.ontology import load_ontology
    from revora_api.services.graph_service import GraphService

    onto = load_ontology(Path(__file__).resolve().parents[2] / "ontology" / "revora.ttl")
    built = GraphService(repo, onto, repo.settings).get()
    g = built.graph
    bad = [f for f in g.findings if f.code in {"G001", "G002", "G003", "G004"}]
    assert not bad, bad
    props = {e.property for e in g.edges.values()}
    assert {"ownedBy", "runsOn", "affects"} <= props


def test_live_mapping_columns_exist(repo):
    """Every column the live R2RML mapping names exists in INFORMATION_SCHEMA, and every column
    the contract calls verified is present."""
    from revora_api.contracts import ENTITY_TABLES, RELATIONSHIP_VERIFIED_COLUMNS, RELATIONSHIPS_TABLE
    from revora_api.domain.ontology import load_ontology
    from revora_api.domain.r2rml import parse_mapping, validate_mapping

    s = Settings()
    have: dict[str, set[str]] = {}
    for r in repo.fetch_columns():
        have.setdefault(str(r["TABLE_NAME"]), set()).add(str(r["COLUMN_NAME"]))
    report = validate_mapping(
        parse_mapping(s.mappings_path.read_text(encoding="utf-8")), load_ontology(s.ontology_path)
    )
    assert report.conforms
    for use in report.columns:
        assert use.column in have[use.table.split(".")[-1]], use
    for t in ENTITY_TABLES.values():
        assert set(t.verified_columns) <= have[t.table], t.table
    assert set(RELATIONSHIP_VERIFIED_COLUMNS) <= have[RELATIONSHIPS_TABLE]


def test_live_mapping_over_live_rows_equals_the_backend_rdf_view(repo):
    """The live R2RML mapping, applied to the rows Snowflake returns, yields exactly the RDF view
    the backend builds from the same rows."""
    from revora_api.contracts import ENTITY_TABLES, RELATIONSHIPS_TABLE
    from revora_api.domain.ontology import load_ontology
    from revora_api.domain.r2rml import apply_mapping, parse_mapping
    from revora_api.domain.shacl import to_rdf
    from revora_api.services.graph_service import GraphService

    s = Settings()
    onto = load_ontology(s.ontology_path)
    tables = {t.table: repo.fetch_entities(t, 1000).rows for t in ENTITY_TABLES.values()}
    tables[RELATIONSHIPS_TABLE] = repo.fetch_relationships(1000).rows
    from_mapping = apply_mapping(parse_mapping(s.mappings_path.read_text(encoding="utf-8")), tables)
    from_backend, _ = to_rdf(GraphService(repo, onto, s).get().graph)
    assert set(from_mapping) == set(from_backend)
