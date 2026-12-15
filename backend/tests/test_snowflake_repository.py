"""SnowflakeRepository against a fake connector (test double at the driver boundary).
These tests prove query construction, bounding, retry and error mapping. They don't
prove live Snowflake connectivity."""

from __future__ import annotations

import pytest
from snowflake.connector import errors as sf_errors

from revora_api.data.base import IncidentFilter
from revora_api.data.snowflake import SnowflakeRepository, build_incident_query
from revora_api.errors import DataSourceNotConfigured, DataSourcePermission, DataSourceUnavailable, NotFound
from revora_api.settings import Settings


class FakeCursor:
    def __init__(self, conn):
        self.conn = conn
        self.description = [("A",)]
        self.sfqid = f"01fake-{len(conn.calls)}"

    def execute(self, sql, params, timeout=None):
        self.conn.calls.append((sql, params, timeout))
        if self.conn.fail:
            raise self.conn.fail.pop(0)
        rows = self.conn.rows_for(sql)
        # Behave like Snowflake: a bound LIMIT parameter caps what the server returns.
        if "LIMIT %(limit)s" in sql and params and "limit" in params:
            rows = rows[: params["limit"]]
        self.rows = rows

    def fetchmany(self, n):
        return self.rows[:n]

    def close(self):
        pass


class FakeConn:
    def __init__(self, rows=None, fail=None):
        self.calls, self.closed, self._rows, self.fail = [], 0, rows or {}, list(fail or [])

    def rows_for(self, sql):
        for key, rows in self._rows.items():
            if key in sql:
                return rows
        return [{"A": 1}]

    def cursor(self, _cls):
        return FakeCursor(self)

    def close(self):
        self.closed += 1


def configured(**kw):
    return Settings(
        _env_file=None,
        snowflake_account="acct",
        snowflake_user="svc",
        snowflake_role="REVORA_APP_ROLE",
        snowflake_private_key_path="/nonexistent.p8",
        transient_retries=2,
        max_rows=3,
        **kw,
    )  # type: ignore[call-arg]


def repo_with(conn, **kw):
    return SnowflakeRepository(configured(**kw), connect=lambda _s: conn, sleep=lambda _s: None)


def test_not_configured_raises_before_connecting():
    called = []
    r = SnowflakeRepository(Settings(_env_file=None), connect=lambda s: called.append(1))  # type: ignore[call-arg]
    with pytest.raises(DataSourceNotConfigured) as ei:
        r.ping()
    assert not called and "REVORA_SNOWFLAKE_ACCOUNT" in ei.value.details["missing_settings"]


def test_incident_filters_are_bound_parameters_not_sql_text():
    sql, params = build_incident_query(
        "REVORA_DB.CORE.INCIDENTS", IncidentFilter("critical", "open'; DROP TABLE X; --", "A-1"), 10
    )
    assert "DROP" not in sql and "%(status)s" in sql and "%(severity)s" in sql
    assert params == {"limit": 11, "severity": "CRITICAL", "status": "OPEN'; DROP TABLE X; --", "application_id": "A-1"}
    assert sql.startswith("SELECT INCIDENT_ID, APPLICATION_ID, SEVERITY, STATUS, OPENED_AT FROM")


def test_rows_are_bounded_and_truncation_reported():
    conn = FakeConn(rows={"CLOUD_RESOURCES": [{"ID": i} for i in range(10)]})
    from revora_api.contracts import ENTITY_TABLES

    res = repo_with(conn).fetch_entities(ENTITY_TABLES["CloudResource"], 3)
    assert len(res.rows) == 3 and res.truncated
    sql, params, timeout = conn.calls[0]
    assert params == {"limit": 4} and timeout == 30 and "REVORA_DB.CORE.CLOUD_RESOURCES" in sql
    assert conn.closed == 1


def test_transient_errors_are_retried_then_succeed():
    conn = FakeConn(fail=[sf_errors.OperationalError("net"), sf_errors.OperationalError("net")])
    assert repo_with(conn).ping() == {"A": 1}
    assert len(conn.calls) == 3


def test_transient_errors_exhaust_retries():
    conn = FakeConn(fail=[sf_errors.OperationalError("x")] * 3)
    with pytest.raises(DataSourceUnavailable):
        repo_with(conn).ping()
    assert len(conn.calls) == 3


def test_programming_errors_are_not_retried_and_not_leaked():
    conn = FakeConn(fail=[sf_errors.ProgrammingError(msg="SQL compilation error: secret detail", errno=1003)])
    with pytest.raises(DataSourceUnavailable) as ei:
        repo_with(conn).ping()
    assert len(conn.calls) == 1 and "secret" not in ei.value.message


def test_permission_errors_map_to_permission_denied():
    conn = FakeConn(fail=[sf_errors.ProgrammingError(msg="Insufficient privileges", errno=3001)])
    with pytest.raises(DataSourcePermission):
        repo_with(conn).fetch_registry_models()


def test_describe_semantic_view_requires_exact_listed_name():
    conn = FakeConn(
        rows={
            "SHOW SEMANTIC VIEWS": [{"name": "SERVICE_HEALTH", "schema_name": "SEMANTICS"}],
            "DESCRIBE": [{"object_kind": "METRIC"}],
        }
    )
    r = repo_with(conn)
    with pytest.raises(NotFound):
        r.describe_semantic_view("SEMANTICS", 'X" ; DROP')
    assert r.describe_semantic_view("SEMANTICS", "SERVICE_HEALTH") == [{"object_kind": "METRIC"}]
    assert conn.calls[-1][0] == 'DESCRIBE SEMANTIC VIEW "REVORA_DB"."SEMANTICS"."SERVICE_HEALTH"'


def test_summary_uses_the_v2_metric_expressions():
    conn = FakeConn(rows={"TOTAL_INCIDENTS": [{"TOTAL_INCIDENTS": 5, "UNRESOLVED_INCIDENTS": 4}]})
    repo_with(conn).incident_summary()
    sql = conn.calls[0][0]
    assert "SUM(CASE WHEN UPPER(STATUS) IN ('RESOLVED', 'CLOSED') THEN 0 ELSE 1 END)" in sql
    assert "COALESCE(UPPER(STATUS), '') NOT IN ('RESOLVED', 'CLOSED')" in sql


def test_fixture_orders_incidents_like_the_snowflake_query():
    """ORDER BY OPENED_AT DESC NULLS LAST, INCIDENT_ID: ties break on ascending id in both sources."""
    from revora_api.data.base import IncidentFilter
    from revora_api.data.fixture import FixtureRepository

    rows = [
        {"INCIDENT_ID": "INC-3", "OPENED_AT": "2026-01-02T00:00:00"},
        {"INCIDENT_ID": "INC-1", "OPENED_AT": "2026-01-02T00:00:00"},
        {"INCIDENT_ID": "INC-2", "OPENED_AT": None},
        {"INCIDENT_ID": "INC-4", "OPENED_AT": "2026-01-03T00:00:00"},
        {"INCIDENT_ID": "INC-0", "OPENED_AT": None},
    ]
    repo = FixtureRepository(data={"INCIDENTS": rows})
    got = [r["INCIDENT_ID"] for r in repo.fetch_incidents(IncidentFilter(None, None, None), 10).rows]
    assert got == ["INC-4", "INC-1", "INC-3", "INC-0", "INC-2"]


@pytest.mark.parametrize(("available", "truncated"), [(2, False), (3, False), (4, True), (50, True)])
def test_truncation_is_reported_only_when_the_server_had_more_rows(available, truncated):
    """The SQL asks for one row beyond the bound; exactly `limit` rows is not truncation."""
    from revora_api.contracts import ENTITY_TABLES

    conn = FakeConn(
        rows={
            "CLOUD_RESOURCES": [{"ID": i} for i in range(available)],
            "ENTITY_RELATIONSHIPS": [{"ID": i} for i in range(available)],
            "INCIDENTS": [{"ID": i} for i in range(available)],
        }
    )
    repo = repo_with(conn)
    for res in (
        repo.fetch_entities(ENTITY_TABLES["CloudResource"], 3),
        repo.fetch_relationships(3),
        repo.fetch_incidents(IncidentFilter(None, None, None), 3),
    ):
        assert len(res.rows) == min(available, 3) and res.truncated is truncated


def _server_order(sql, rows, tie_seed):
    """Sort like Snowflake would for the two ORDER BY forms used here. Rows that tie on the sort
    key come back in an arbitrary order (shuffled by `tie_seed`), which the SQL doesn't define."""
    import random

    shuffled = list(rows)
    random.Random(tie_seed).shuffle(shuffled)
    if "ORDER BY ALL" in sql:
        return sorted(shuffled, key=lambda r: tuple((v is None, v) for v in r.values()))
    if "ORDER BY REVORA_ROW_ORDER" in sql:
        return sorted(shuffled, key=lambda r: r["REVORA_ROW_ORDER"])
    raise AssertionError(f"unexpected ordering in {sql!r}")


def _read_twice(sql, rows, limit):
    return [_server_order(sql, rows, seed)[:limit] for seed in range(20)]


def test_hash_only_ordering_is_not_a_total_order():
    # Two different rows whose 64-bit HASH(*) collides tie under ORDER BY HASH; which one lands on
    # the LIMIT boundary is undefined. This is the defect the ORDER BY ALL query removes.
    rows = [{"ID": "a", "REVORA_ROW_ORDER": 1}, {"ID": "b", "REVORA_ROW_ORDER": 7}, {"ID": "c", "REVORA_ROW_ORDER": 7}]
    reads = _read_twice("SELECT * FROM t ORDER BY REVORA_ROW_ORDER LIMIT 2", rows, 2)
    assert len({tuple(r["ID"] for r in read) for read in reads}) > 1


@pytest.mark.parametrize(
    "rows",
    [
        # distinct rows sharing a leading column
        [{"ID": "b", "N": 2}, {"ID": "a", "N": 1}, {"ID": "b", "N": 1}, {"ID": "c", "N": 0}],
        # exact duplicates: interchangeable, so the values returned are still identical
        [{"ID": "x", "N": 1}, {"ID": "x", "N": 1}, {"ID": "w", "N": 9}, {"ID": "x", "N": 1}],
        # NULLs sort last and are still ordered deterministically
        [{"ID": None, "N": 1}, {"ID": "a", "N": None}, {"ID": "a", "N": 3}, {"ID": None, "N": None}],
    ],
)
def test_bounded_table_order_is_total_so_truncated_reads_repeat(rows):
    from revora_api.contracts import ENTITY_TABLES

    conn = FakeConn(rows={"CLOUD_RESOURCES": rows})
    res = repo_with(conn).fetch_entities(ENTITY_TABLES["CloudResource"], 2)
    sql, params, _ = conn.calls[0]
    assert sql.endswith("ORDER BY ALL LIMIT %(limit)s") and params == {"limit": 3}
    assert "HASH" not in sql
    assert res.truncated and len(res.rows) == 2
    reads = _read_twice(sql, rows, 2)
    assert all(read == reads[0] for read in reads)


def test_bounded_table_returns_every_column_unchanged():
    # No helper column is added any more, so a real column with any name survives the read.
    from revora_api.contracts import ENTITY_TABLES

    rows = [{"ID": 1, "REVORA_ROW_ORDER": "user data"}]
    conn = FakeConn(rows={"CLOUD_RESOURCES": rows})
    res = repo_with(conn).fetch_entities(ENTITY_TABLES["CloudResource"], 5)
    assert res.rows == rows and not res.truncated


@pytest.mark.parametrize(
    ("call", "key"),
    [
        (lambda r: r.fetch_columns(), "COLUMNS"),
        (lambda r: r.fetch_registry_models(), "REGISTRY"),
        (lambda r: r.fetch_test_log("003"), "TEST_LOG"),
        (lambda r: r.list_semantic_views(), "SHOW SEMANTIC VIEWS"),
    ],
)
def test_catalogue_reads_fail_loudly_instead_of_returning_a_partial_list(call, key):
    # max_rows=3 (2000 for columns): one row past the bound must not be dropped silently.
    many = [{"NAME": f"r{i}", "SCHEMA_NAME": "S"} for i in range(2001)]
    repo = repo_with(FakeConn(rows={key: many}))
    with pytest.raises(DataSourceUnavailable) as exc:
        call(repo)
    assert exc.value.details["row_bound"] in (3, 2000)


def test_catalogue_reads_at_the_bound_are_complete():
    repo = repo_with(FakeConn(rows={"REGISTRY": [{"MODEL_NAME": f"m{i}"} for i in range(3)]}))
    assert len(repo.fetch_registry_models()) == 3


def _pem(passphrase: bytes | None) -> bytes:
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import rsa

    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    enc = serialization.BestAvailableEncryption(passphrase) if passphrase else serialization.NoEncryption()
    return key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, enc)


@pytest.mark.parametrize(
    ("content", "passphrase"),
    [
        (_pem(b"right"), "wrong"),  # wrong passphrase
        (_pem(b"right"), None),  # encrypted key, no passphrase configured
        (_pem(None), "unexpected"),  # passphrase for an unencrypted key
        (b"not a key", None),  # not PEM at all
    ],
)
def test_unloadable_private_key_is_a_configuration_error(tmp_path, content, passphrase):
    from revora_api.data.snowflake import _load_private_key

    path = tmp_path / "k.p8"
    path.write_bytes(content)
    settings = Settings(_env_file=None, snowflake_private_key_path=path, snowflake_private_key_passphrase=passphrase)  # type: ignore[call-arg]
    with pytest.raises(DataSourceNotConfigured) as exc:
        _load_private_key(settings)
    assert "wrong" not in str(exc.value.details) and str(path) not in exc.value.message


def test_loadable_private_key_returns_der(tmp_path):
    from revora_api.data.snowflake import _load_private_key

    path = tmp_path / "k.p8"
    path.write_bytes(_pem(b"right"))
    settings = Settings(_env_file=None, snowflake_private_key_path=path, snowflake_private_key_passphrase="right")  # type: ignore[call-arg]
    assert _load_private_key(settings)[:1] == b"\x30"  # DER SEQUENCE


@pytest.mark.parametrize(
    "sql",
    [
        "INSERT INTO T VALUES (1)",
        "  delete from T",
        "-- looks harmless\nDROP TABLE T",
        "/* SELECT */ UPDATE T SET A = 1",
        "SELECT 1; DROP TABLE T",
        "SELECT 1;",
        "CALL SYSTEM$WHATEVER()",
        "GRANT ROLE R TO USER U",
        "",
        "-- only a comment",
    ],
)
def test_non_read_statements_never_reach_the_driver(sql):
    from revora_api.errors import ApiError

    conn = FakeConn()
    with pytest.raises(ApiError) as exc:
        repo_with(conn)._run(sql, label="t")
    assert exc.value.code == "INTERNAL_ERROR" and conn.calls == []


@pytest.mark.parametrize(
    "sql",
    [
        "SELECT 'a;b' AS X",
        'DESCRIBE SEMANTIC VIEW "DB"."S"."odd;name"',
        "SELECT 'it''s; fine'",
        "  -- note\n  WITH x AS (SELECT 1) SELECT * FROM x",
        "SHOW SEMANTIC VIEWS IN DATABASE DB",
    ],
)
def test_single_read_statements_are_allowed(sql):
    from revora_api.data.snowflake import assert_read_only

    assert_read_only(sql)


def test_every_repository_query_passes_the_read_only_guard():
    from revora_api.contracts import ENTITY_TABLES

    conn = FakeConn(rows={"SHOW SEMANTIC VIEWS": [{"schema_name": "S", "name": "V"}]})
    repo = repo_with(conn)
    repo.ping()
    repo.fetch_entities(ENTITY_TABLES["CloudResource"], 2)
    repo.fetch_relationships(2)
    repo.fetch_incidents(IncidentFilter("high", "open", "APP-1"), 2)
    repo.incident_summary()
    repo.fetch_columns()
    repo.fetch_registry_models()
    repo.fetch_test_log("003")
    repo.describe_semantic_view("S", "V")
    assert len(conn.calls) == 10


def test_native_semantic_view_metrics_use_one_fixed_statement_and_report_the_query_id():
    conn = FakeConn(rows={"SEMANTIC_VIEW(": [{"TOTAL_INCIDENTS": 5, "UNRESOLVED_INCIDENTS": 4}]})
    res = repo_with(conn).semantic_view_metrics()
    sql, params, _ = conn.calls[0]
    assert sql == (
        "SELECT * FROM SEMANTIC_VIEW(REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2 METRICS TOTAL_INCIDENTS, "
        "UNRESOLVED_INCIDENTS, RESOLVED_INCIDENTS, CRITICAL_INCIDENTS, HIGH_INCIDENTS, MEDIUM_INCIDENTS, "
        "LOW_INCIDENTS, UNRESOLVED_CRITICAL_INCIDENTS)"
    )
    assert params == {}
    assert res.rows == [{"TOTAL_INCIDENTS": 5, "UNRESOLVED_INCIDENTS": 4}] and res.query_id == "01fake-0"


def test_native_metrics_name_exactly_the_promoted_models_metrics():
    import yaml

    from revora_api.data.snowflake import SEMANTIC_VIEW_METRICS
    from revora_api.settings import REPO_ROOT

    model = yaml.safe_load((REPO_ROOT / "semantic/service_health_v2.ossie.yaml").read_text())
    names = sorted(m["name"].upper() for m in model["semantic_model"][0]["metrics"])
    assert sorted(SEMANTIC_VIEW_METRICS) == names


def test_aggregate_reads_are_cached_for_the_configured_time():
    conn = FakeConn()
    r = repo_with(conn, query_cache_seconds=60)
    first = r.incident_summary_result()
    assert r.incident_summary_result() is first and len(conn.calls) == 1
    r.semantic_view_metrics()
    r.semantic_view_metrics()
    assert len(conn.calls) == 2  # each label has its own entry
    uncached = repo_with(FakeConn(), query_cache_seconds=0)
    uncached.incident_summary_result()
    uncached.incident_summary_result()
    assert len(uncached._connect(uncached.settings).calls) == 2


def test_failed_reads_are_not_cached():
    conn = FakeConn(fail=[sf_errors.ProgrammingError("no")])
    r = repo_with(conn, query_cache_seconds=60)
    with pytest.raises(DataSourceUnavailable):
        r.semantic_view_metrics()
    assert r.semantic_view_metrics().rows == [{"A": 1}]
