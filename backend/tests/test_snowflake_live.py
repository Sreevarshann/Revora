"""Live, read-only Snowflake integration tests. Opt-in: REVORA_SNOWFLAKE_IT=1 plus the
REVORA_SNOWFLAKE_* settings. They never write. Until they've been run, the live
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
