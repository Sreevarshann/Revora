import pytest
from pydantic import ValidationError

from revora_api.contracts import _fqn, normalize_type, resolve_column, resolve_relationship_columns
from revora_api.errors import DataContractMismatch
from revora_api.settings import Settings


def mk(**kw):
    return Settings(_env_file=None, **kw)  # type: ignore[call-arg]


@pytest.mark.parametrize("role", ["ACCOUNTADMIN", "securityadmin", "SYSADMIN", "sysadmin"])
def test_admin_roles_are_refused(role):
    with pytest.raises(ValidationError):
        mk(snowflake_role=role)


def test_identifier_injection_is_refused():
    with pytest.raises(ValidationError):
        mk(snowflake_database="REVORA_DB; DROP TABLE X")


def test_fixture_source_refused_in_production():
    with pytest.raises(ValidationError):
        mk(env="production", data_source="fixture")


def test_wildcard_cors_refused_in_production():
    with pytest.raises(ValidationError):
        mk(env="production", cors_origins=["*"])


def test_missing_snowflake_settings_are_named_not_valued():
    s = mk(snowflake_account="acct")
    assert "REVORA_SNOWFLAKE_ACCOUNT" not in s.snowflake_missing()
    assert "REVORA_SNOWFLAKE_PRIVATE_KEY_PATH" in s.snowflake_missing()


def test_resolve_column_picks_first_candidate_case_insensitively():
    assert resolve_column(["name", "Department_Id"], ("DEPARTMENT_ID", "ID"), what="x") == "Department_Id"


def test_resolve_column_mismatch_lists_expected_and_available():
    with pytest.raises(DataContractMismatch) as ei:
        resolve_column(["A"], ("B", "C"), what="thing")
    assert ei.value.details == {"expected_one_of": ["B", "C"], "available": ["A"]}


def test_relationship_columns_resolve_from_candidates():
    cols = resolve_relationship_columns(["FROM_TYPE", "FROM_ID", "PREDICATE", "TO_TYPE", "TO_ID"])
    assert cols == {
        "source_type": "FROM_TYPE",
        "source_id": "FROM_ID",
        "relationship": "PREDICATE",
        "target_type": "TO_TYPE",
        "target_id": "TO_ID",
    }


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("Cloud Resource", "CloudResource"),
        ("cloud-resource", "CloudResource"),
        ("APPLICATION", "Application"),
        ("dept", "Department"),
        ("widget", None),
        (None, None),
    ],
)
def test_normalize_type(raw, expected):
    assert normalize_type(raw) == expected


def test_fqn_rejects_unsafe_identifiers():
    with pytest.raises(ValueError):
        _fqn("REVORA_DB", "CORE", 'X"; DROP')
