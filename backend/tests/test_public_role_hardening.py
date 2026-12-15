"""Static checks for snowflake/admin/011: three revokes from PUBLIC, one admin-preserving grant."""

import re
from pathlib import Path

SQL = (Path(__file__).resolve().parents[2] / "snowflake/admin/011_public_role_hardening.sql").read_text()
CODE = [ln.strip() for ln in SQL.splitlines() if ln.strip() and not ln.strip().startswith("--")]


def test_exact_statement_sequence():
    assert CODE == [
        "USE ROLE ACCOUNTADMIN;",
        "SHOW GRANTS TO ROLE PUBLIC;",
        "GRANT DATABASE ROLE SNOWFLAKE.CORTEX_USER TO ROLE ACCOUNTADMIN;",
        "REVOKE USE AI FUNCTIONS ON ACCOUNT FROM ROLE PUBLIC;",
        "REVOKE DATABASE ROLE SNOWFLAKE.CORTEX_USER FROM ROLE PUBLIC;",
        "REVOKE ROLE SNOWFLAKE_LEARNING_ROLE FROM ROLE PUBLIC;",
        "SHOW GRANTS TO ROLE PUBLIC;",
        "SHOW GRANTS TO ROLE ACCOUNTADMIN;",
    ]


def test_no_ddl_or_dml_and_grants_only_to_the_administrator():
    body = " ".join(CODE)
    assert not re.search(r"\b(CREATE|DROP|ALTER|INSERT|UPDATE|DELETE|MERGE)\b", body)
    grants = [c for c in CODE if c.startswith("GRANT ")]
    assert grants == ["GRANT DATABASE ROLE SNOWFLAKE.CORTEX_USER TO ROLE ACCOUNTADMIN;"]


def test_header_documents_the_rollback():
    for stmt in (
        "GRANT USE AI FUNCTIONS ON ACCOUNT TO ROLE PUBLIC;",
        "GRANT DATABASE ROLE SNOWFLAKE.CORTEX_USER TO ROLE PUBLIC;",
        "GRANT ROLE SNOWFLAKE_LEARNING_ROLE TO ROLE PUBLIC;",
    ):
        assert stmt in SQL
