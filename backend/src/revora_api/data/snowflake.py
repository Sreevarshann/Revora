"""Read-only Snowflake repository.

- Key-pair authentication only. The private key is read from a file outside the repo.
- One short-lived connection per repository call. No connection is shared between threads.
- Every statement has a server-side timeout (STATEMENT_TIMEOUT_IN_SECONDS) and a row bound.
- Values are always bound parameters. Identifiers come only from `contracts`, or from a
  SHOW result that the code matched exactly (semantic view names).
- Transient network failures are retried with backoff. SQL and permission errors are not.
"""

from __future__ import annotations

import base64
import binascii
import logging
import threading
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from functools import lru_cache
from typing import Any, Literal

from ..contracts import (
    GOVERNANCE_SCHEMA,
    INCIDENT_COLUMNS,
    REGISTRY_TABLE,
    RELATIONSHIPS_SCHEMA,
    RELATIONSHIPS_TABLE,
    RESOLVED_STATUSES,
    TEST_LOG_TABLE,
    EntityTable,
    _fqn,
)
from ..errors import (
    ApiError,
    DataSourceNotConfigured,
    DataSourcePermission,
    DataSourceUnavailable,
    NotFound,
)
from ..logging_setup import log
from ..settings import Settings
from .base import IncidentFilter, QueryResult, Row

logger = logging.getLogger("revora.snowflake")

# Snowflake error numbers that mean "object missing or not authorised" / "insufficient privileges".
PERMISSION_ERRNOS = {2003, 2043, 3001, 3041}

_RESOLVED_SQL = ", ".join(f"'{s}'" for s in RESOLVED_STATUSES)
# The same expressions as the SERVICE_HEALTH_V2 metrics (semantic/service_health_v2.ossie.yaml).
INCIDENT_SUMMARY_SQL = f"""
SELECT COUNT(INCIDENT_ID) AS TOTAL_INCIDENTS,
       SUM(CASE WHEN UPPER(STATUS) IN ({_RESOLVED_SQL}) THEN 0 ELSE 1 END) AS UNRESOLVED_INCIDENTS,
       SUM(CASE WHEN UPPER(STATUS) IN ({_RESOLVED_SQL}) THEN 1 ELSE 0 END) AS RESOLVED_INCIDENTS,
       SUM(CASE WHEN UPPER(SEVERITY) = 'CRITICAL' THEN 1 ELSE 0 END) AS CRITICAL_INCIDENTS,
       SUM(CASE WHEN UPPER(SEVERITY) = 'HIGH' THEN 1 ELSE 0 END) AS HIGH_INCIDENTS,
       SUM(CASE WHEN UPPER(SEVERITY) = 'MEDIUM' THEN 1 ELSE 0 END) AS MEDIUM_INCIDENTS,
       SUM(CASE WHEN UPPER(SEVERITY) = 'LOW' THEN 1 ELSE 0 END) AS LOW_INCIDENTS,
       SUM(CASE WHEN UPPER(SEVERITY) = 'CRITICAL'
                 AND COALESCE(UPPER(STATUS), '') NOT IN ({_RESOLVED_SQL}) THEN 1 ELSE 0 END)
         AS UNRESOLVED_CRITICAL_INCIDENTS
FROM {{table}}
"""  # noqa: S608 - built from constants only, no request data


# The governed native path: the eight SERVICE_HEALTH_V2 metrics queried through the promoted
# semantic view itself (Snowflake evaluates the view's own definitions). A fixed statement built
# from constants: no request value ever reaches it. The metrics are derived metrics, which
# Snowflake references by their unqualified names.
SEMANTIC_VIEW_SCHEMA = "SEMANTICS"
SEMANTIC_VIEW_NAME = "SERVICE_HEALTH_V2"
SEMANTIC_VIEW_METRICS = (
    "TOTAL_INCIDENTS",
    "UNRESOLVED_INCIDENTS",
    "RESOLVED_INCIDENTS",
    "CRITICAL_INCIDENTS",
    "HIGH_INCIDENTS",
    "MEDIUM_INCIDENTS",
    "LOW_INCIDENTS",
    "UNRESOLVED_CRITICAL_INCIDENTS",
)
_METRIC_LIST = ", ".join(SEMANTIC_VIEW_METRICS)
SEMANTIC_VIEW_METRICS_SQL = f"SELECT * FROM SEMANTIC_VIEW({{view}} METRICS {_METRIC_LIST})"  # noqa: S608 - constants


READ_KEYWORDS = frozenset({"SELECT", "WITH", "SHOW", "DESCRIBE"})


def _strip_leading_comments(sql: str) -> str:
    text = sql.lstrip()
    while text.startswith(("--", "/*")):
        if text.startswith("--"):
            nl = text.find("\n")
            text = "" if nl == -1 else text[nl + 1 :].lstrip()
        else:
            end = text.find("*/")
            text = "" if end == -1 else text[end + 2 :].lstrip()
    return text


def _has_statement_separator(sql: str) -> bool:
    """True if `;` appears outside single- or double-quoted text (a second statement)."""
    quote: str | None = None
    for ch in sql:
        if quote:
            if ch == quote:
                quote = None  # a doubled quote closes and reopens: same result
        elif ch in "'\"":
            quote = ch
        elif ch == ";":
            return True
    return False


def assert_read_only(sql: str) -> None:
    """Defence in depth on top of the least-privilege role: every statement this repository
    sends is one SELECT / WITH / SHOW / DESCRIBE. A violation is a bug in Revora, so it is an
    internal error and the statement never reaches the driver."""
    body = _strip_leading_comments(sql)
    keyword = body.split(None, 1)[0].upper() if body else ""
    if keyword not in READ_KEYWORDS or _has_statement_separator(body):
        raise ApiError("Refused a statement that is not a single read.", details={"keyword": keyword[:16]})


def build_incident_query(table: str, flt: IncidentFilter, limit: int) -> tuple[str, dict[str, Any]]:
    """Return SQL + bound parameters. Filters are values, never identifiers."""
    clauses: list[str] = []
    # One row more than the bound, so _run can tell "exactly `limit` rows" from "truncated".
    params: dict[str, Any] = {"limit": limit + 1}
    if flt.severity:
        clauses.append("UPPER(SEVERITY) = %(severity)s")
        params["severity"] = flt.severity.upper()
    if flt.status:
        clauses.append("UPPER(STATUS) = %(status)s")
        params["status"] = flt.status.upper()
    if flt.application_id:
        clauses.append("TO_VARCHAR(APPLICATION_ID) = %(application_id)s")
        params["application_id"] = flt.application_id
    where = f" WHERE {' AND '.join(clauses)}" if clauses else ""
    sql = (
        f"SELECT {', '.join(INCIDENT_COLUMNS)} FROM {table}{where} "  # noqa: S608 - constant identifiers
        "ORDER BY OPENED_AT DESC NULLS LAST, INCIDENT_ID LIMIT %(limit)s"
    )
    return sql, params


def _key_pem(settings: Settings) -> bytes:
    """The PEM bytes of the private key, from the file path or from the environment value."""
    inline = settings.snowflake_private_key
    if inline is not None:
        raw = inline.get_secret_value().strip()
        if raw.startswith("-----BEGIN"):
            return raw.replace("\\n", "\n").encode()
        try:
            return base64.b64decode(raw, validate=True)
        except (ValueError, binascii.Error) as exc:
            raise DataSourceNotConfigured("Snowflake private key value is neither PEM nor base64 PEM.") from exc
    path = settings.snowflake_private_key_path
    if path is None:
        raise DataSourceNotConfigured("Snowflake private key is not configured.")
    try:
        return path.expanduser().read_bytes()
    except OSError as exc:
        raise DataSourceNotConfigured("Snowflake private key file cannot be read.") from exc


@lru_cache(maxsize=4)
def _decrypt_key(pem: bytes, passphrase: str | None) -> bytes:
    """Decrypts once per process: a warm serverless instance reuses the DER bytes instead of
    paying the key-derivation cost on every connection."""
    from cryptography.exceptions import UnsupportedAlgorithm
    from cryptography.hazmat.primitives import serialization

    try:
        key = serialization.load_pem_private_key(pem, password=passphrase.encode() if passphrase else None)
    except (ValueError, TypeError, UnsupportedAlgorithm) as exc:
        # Wrong or missing passphrase, or not a PEM private key. A configuration fault, not an
        # outage, and never retried. The cryptography message is not passed on.
        raise DataSourceNotConfigured("Snowflake private key cannot be loaded.") from exc
    return key.private_bytes(
        encoding=serialization.Encoding.DER,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    )


def _load_private_key(settings: Settings) -> bytes:
    passphrase = settings.snowflake_private_key_passphrase
    return _decrypt_key(_key_pem(settings), passphrase.get_secret_value() if passphrase else None)


def default_connect(settings: Settings) -> Any:
    import snowflake.connector

    return snowflake.connector.connect(
        account=settings.snowflake_account,
        user=settings.snowflake_user,
        role=settings.snowflake_role,
        warehouse=settings.snowflake_warehouse,
        database=settings.snowflake_database,
        private_key=_load_private_key(settings),
        login_timeout=settings.login_timeout_seconds,
        network_timeout=settings.query_timeout_seconds + 10,
        client_session_keep_alive=False,
        application="revora-api",
        session_parameters={
            "QUERY_TAG": "revora-api",
            "STATEMENT_TIMEOUT_IN_SECONDS": settings.query_timeout_seconds,
        },
    )


def _classify(exc: Exception) -> ApiError:
    """Map driver exceptions to client-safe errors (the driver message is only logged)."""
    try:
        from snowflake.connector import errors as sf_errors
    except ImportError:  # pragma: no cover
        return DataSourceUnavailable("Snowflake is unavailable.")
    errno = getattr(exc, "errno", None)
    if errno in PERMISSION_ERRNOS:
        return DataSourcePermission(
            "The configured Snowflake role cannot read a required object.",
            details={"snowflake_errno": errno},
        )
    if isinstance(exc, sf_errors.ProgrammingError):
        return DataSourceUnavailable("A Snowflake query failed.", details={"snowflake_errno": errno})
    return DataSourceUnavailable("Snowflake is unavailable.")


def _is_transient(exc: Exception) -> bool:
    try:
        from snowflake.connector import errors as sf_errors
    except ImportError:  # pragma: no cover
        return False
    if isinstance(exc, sf_errors.ProgrammingError):
        return False
    return isinstance(exc, (sf_errors.OperationalError, sf_errors.InterfaceError, TimeoutError, ConnectionError))


class SnowflakeRepository:
    source: Literal["snowflake"] = "snowflake"

    def __init__(
        self,
        settings: Settings,
        connect: Callable[[Settings], Any] = default_connect,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self.settings = settings
        self._connect = connect
        self._sleep = sleep
        self.db = settings.snowflake_database
        # Short result cache for the aggregate reads the Overview polls, so repeated page loads
        # (and anonymous demo traffic) don't each resume the warehouse. Keyed by fixed labels.
        self._cache: dict[str, tuple[float, QueryResult]] = {}
        self._cache_lock = threading.Lock()

    def _cached(self, label: str, run: Callable[[], QueryResult]) -> QueryResult:
        ttl = self.settings.query_cache_seconds
        now = time.monotonic()
        with self._cache_lock:
            hit = self._cache.get(label)
            if ttl > 0 and hit and now - hit[0] < ttl:
                return hit[1]
        res = run()
        with self._cache_lock:
            self._cache[label] = (time.monotonic(), res)
        return res

    # ------------------------------------------------------------------ plumbing
    @contextmanager
    def _connection(self) -> Iterator[Any]:
        missing = self.settings.snowflake_missing()
        if missing:
            raise DataSourceNotConfigured(
                "Snowflake access is not configured for this backend.", details={"missing_settings": missing}
            )
        conn = self._connect(self.settings)
        try:
            yield conn
        finally:
            try:
                conn.close()
            except Exception as exc:  # noqa: BLE001 - closing must never mask the real error
                log(logger, logging.WARNING, "close failed", error=type(exc).__name__)

    def _run(
        self, sql: str, params: dict[str, Any] | None = None, *, limit: int | None = None, label: str
    ) -> QueryResult:
        assert_read_only(sql)
        attempts = self.settings.transient_retries + 1
        for attempt in range(1, attempts + 1):
            started = time.perf_counter()
            try:
                with self._connection() as conn:
                    from snowflake.connector import DictCursor

                    cur = conn.cursor(DictCursor)
                    try:
                        cur.execute(sql, params or {}, timeout=self.settings.query_timeout_seconds)
                        bound = limit if limit is not None else self.settings.max_rows
                        rows = cur.fetchmany(bound + 1)
                        columns = [d[0] for d in (cur.description or [])]
                        query_id = getattr(cur, "sfqid", None)
                    finally:
                        cur.close()
                log(
                    logger,
                    logging.INFO,
                    "query ok",
                    query=label,
                    rows=len(rows),
                    ms=round((time.perf_counter() - started) * 1000),
                    query_id=query_id,
                )
                return QueryResult(
                    rows=[dict(r) for r in rows[:bound]],
                    truncated=len(rows) > bound,
                    columns=columns,
                    query_id=query_id if isinstance(query_id, str) else None,
                )
            except ApiError:
                raise
            except Exception as exc:  # noqa: BLE001 - classified below, never leaked
                transient = _is_transient(exc)
                log(
                    logger,
                    logging.WARNING,
                    "query failed",
                    query=label,
                    attempt=attempt,
                    error=type(exc).__name__,
                    errno=getattr(exc, "errno", None),
                    transient=transient,
                )
                if transient and attempt < attempts:
                    self._sleep(0.5 * 2 ** (attempt - 1))
                    continue
                raise _classify(exc) from exc
        raise DataSourceUnavailable("Snowflake is unavailable.")  # pragma: no cover

    @staticmethod
    def _complete(res: QueryResult, label: str) -> list[Row]:
        """Rows of a read whose callers need the whole result (catalogues, registry, test log).
        A partial list would look complete to them, for example as missing contract columns,
        so a truncated result is an error instead."""
        if res.truncated:
            raise DataSourceUnavailable(
                "Snowflake returned more rows than Revora reads for this request.",
                details={"query": label, "row_bound": len(res.rows)},
            )
        return res.rows

    # ------------------------------------------------------------------ queries
    def ping(self) -> Row:
        res = self._run(
            "SELECT CURRENT_ROLE() AS ROLE, CURRENT_WAREHOUSE() AS WAREHOUSE, CURRENT_VERSION() AS VERSION",
            label="ping",
        )
        return res.rows[0] if res.rows else {}

    def _bounded_table(self, fqn: str, limit: int, label: str) -> QueryResult:
        """`SELECT *` with a total order, so a truncated read returns the same rows every time.

        The id column isn't known before the read (contracts list candidates), so the rows are
        sorted with `ORDER BY ALL`: by every select-list column, left to right. Two rows can tie
        only if every column is equal, and such rows are interchangeable, so the returned values
        are the same on every read. An earlier version sorted by `HASH(*)` alone; HASH is 64-bit
        and collisions are possible, so two different rows could tie and either one could fall
        on the LIMIT boundary. Values of mixed types inside one VARIANT column have no guaranteed
        order (Snowflake ORDER BY docs); the batch DDL in this repo declares no VARIANT columns.
        Not yet run against live Snowflake (no service user exists)."""
        sql = f"SELECT * FROM {fqn} ORDER BY ALL LIMIT %(limit)s"  # noqa: S608 - contract identifiers
        return self._run(sql, {"limit": limit + 1}, limit=limit, label=label)

    def fetch_entities(self, table: EntityTable, limit: int) -> QueryResult:
        return self._bounded_table(table.fqn(self.db), limit, f"entities:{table.class_name}")

    def fetch_relationships(self, limit: int) -> QueryResult:
        return self._bounded_table(_fqn(self.db, RELATIONSHIPS_SCHEMA, RELATIONSHIPS_TABLE), limit, "relationships")

    def fetch_incidents(self, flt: IncidentFilter, limit: int) -> QueryResult:
        sql, params = build_incident_query(_fqn(self.db, "CORE", "INCIDENTS"), flt, limit)
        return self._run(sql, params, limit=limit, label="incidents")

    def incident_summary_result(self) -> QueryResult:
        sql = INCIDENT_SUMMARY_SQL.format(table=_fqn(self.db, "CORE", "INCIDENTS"))
        return self._cached("incident_summary", lambda: self._run(sql, label="incident_summary"))

    def incident_summary(self) -> Row:
        res = self.incident_summary_result()
        return res.rows[0] if res.rows else {}

    def semantic_view_metrics(self) -> QueryResult:
        """One row: the eight SERVICE_HEALTH_V2 metrics evaluated natively by Snowflake through
        the promoted semantic view. Needs SELECT on that view (script 010)."""
        sql = SEMANTIC_VIEW_METRICS_SQL.format(view=_fqn(self.db, SEMANTIC_VIEW_SCHEMA, SEMANTIC_VIEW_NAME))
        return self._cached("semantic_view_metrics", lambda: self._run(sql, limit=1, label="semantic_view_metrics"))

    def fetch_columns(self) -> list[Row]:
        sql = (
            f"SELECT TABLE_SCHEMA, TABLE_NAME, COLUMN_NAME, DATA_TYPE, ORDINAL_POSITION "  # noqa: S608
            f"FROM {_fqn(self.db, 'INFORMATION_SCHEMA', 'COLUMNS')} "
            "WHERE TABLE_SCHEMA IN ('CORE', 'ONTOLOGY', 'GOVERNANCE') "
            "ORDER BY TABLE_SCHEMA, TABLE_NAME, ORDINAL_POSITION"
        )
        return self._complete(self._run(sql, limit=2000, label="columns"), "columns")

    def fetch_registry_models(self) -> list[Row]:
        sql = (
            "SELECT MODEL_NAME, MODEL_REVISION, OSSIE_VERSION, YAML_SHA256, YAML_TEXT "  # noqa: S608
            f"FROM {_fqn(self.db, GOVERNANCE_SCHEMA, REGISTRY_TABLE)} ORDER BY MODEL_NAME, MODEL_REVISION"
        )
        return self._complete(self._run(sql, label="registry"), "registry")

    def fetch_test_log(self, batch_version: str) -> list[Row]:
        sql = (
            "SELECT BATCH_VERSION, TEST_ID, TEST_NAME, STATUS, DETAIL, RUN_AT "  # noqa: S608
            f"FROM {_fqn(self.db, GOVERNANCE_SCHEMA, TEST_LOG_TABLE)} "
            "WHERE BATCH_VERSION = %(batch)s "
            "QUALIFY ROW_NUMBER() OVER (PARTITION BY TEST_ID ORDER BY RUN_AT DESC) = 1 ORDER BY TEST_ID"
        )
        return self._complete(self._run(sql, {"batch": batch_version}, label="test_log"), "test_log")

    def list_semantic_views(self) -> list[Row]:
        res = self._run(f"SHOW SEMANTIC VIEWS IN DATABASE {_fqn(self.db)}", label="show_semantic_views")
        return [{k.lower(): v for k, v in r.items()} for r in self._complete(res, "show_semantic_views")]

    def describe_semantic_view(self, schema: str, name: str) -> list[Row]:
        known = {(str(v.get("schema_name")), str(v.get("name"))) for v in self.list_semantic_views()}
        if (schema, name) not in known:
            raise NotFound("Semantic view not found.", details={"schema": schema, "name": name})
        quoted = ".".join('"' + p.replace('"', '""') + '"' for p in (self.db, schema, name))
        res = self._run(f"DESCRIBE SEMANTIC VIEW {quoted}", limit=2000, label="describe_semantic_view")
        return [{k.lower(): v for k, v in r.items()} for r in self._complete(res, "describe_semantic_view")]
