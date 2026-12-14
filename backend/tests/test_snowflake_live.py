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
    assert info["ROLE"] not in {"ACCOUNTADMIN", "SECURITYADMIN", "ORGADMIN"}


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
