"""Static checks for snowflake/admin/011: it may only revoke, and only the three inherited grants."""

import re
from pathlib import Path

SQL = (Path(__file__).resolve().parents[2] / "snowflake/admin/011_public_role_hardening.sql").read_text()
CODE = [ln.strip() for ln in SQL.splitlines() if ln.strip() and not ln.strip().startswith("--")]


def test_only_revokes_from_public_and_verifies():
    assert CODE[0] == "USE ROLE ACCOUNTADMIN;"
    assert CODE[-1] == "SHOW GRANTS TO ROLE PUBLIC;"
    assert CODE[1:-1] == [
        "REVOKE USE AI FUNCTIONS ON ACCOUNT FROM ROLE PUBLIC;",
        "REVOKE DATABASE ROLE SNOWFLAKE.CORTEX_USER FROM ROLE PUBLIC;",
        "REVOKE ROLE SNOWFLAKE_LEARNING_ROLE FROM ROLE PUBLIC;",
    ]


def test_no_grants_ddl_or_dml():
    body = " ".join(CODE[1:])
    assert not re.search(r"\b(GRANT|CREATE|DROP|ALTER|INSERT|UPDATE|DELETE|MERGE)\b", body.replace("SHOW GRANTS", ""))
