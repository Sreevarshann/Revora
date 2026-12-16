"""API contract tests against the labelled fixture repository."""

from revora_api.main import create_app
from revora_api.settings import Settings


def test_liveness_is_independent_of_data(client):
    assert client.get("/health").json() == {"status": "ok", "service": "revora-api", "version": "0.1.0"}


def test_snowflake_mode_without_credentials_is_not_ready_and_errors_are_structured():
    from fastapi.testclient import TestClient

    c = TestClient(create_app(Settings(_env_file=None, env="test")))  # type: ignore[call-arg]
    r = c.get("/health/ready")
    assert r.status_code == 503 and r.json()["status"] == "not_configured"
    g = c.get("/api/v1/graph")
    assert g.status_code == 503
    body = g.json()["error"]
    assert body["code"] == "DATA_SOURCE_NOT_CONFIGURED" and body["request_id"] == g.headers["x-request-id"]
    assert "REVORA_SNOWFLAKE_ACCOUNT" in body["details"]["missing_settings"]
    # the ontology itself is still served from Git, without instance counts
    o = c.get("/api/v1/ontology").json()
    assert o["instance_counts_provenance"] is None and len(o["classes"]) == 8


def test_every_data_response_is_labelled_as_fixture(client):
    for path in ["/api/v1/graph", "/api/v1/incidents", "/api/v1/incidents/summary", "/api/v1/ontology/relationships"]:
        prov = client.get(path).json()["provenance"]
        assert prov["source"] == "fixture" and any("FIXTURE" in n for n in prov["notes"]), path


def test_ontology_counts_include_subclasses(client):
    classes = {c["name"]: c for c in client.get("/api/v1/ontology").json()["classes"]}
    assert classes["Application"]["direct_instances"] == 6
    assert classes["TechnologyAsset"]["total_instances"] == 12  # 6 applications + 6 resources
    assert classes["BusinessEntity"]["total_instances"] == 22


def test_graph_filters_and_class_expansion(client):
    g = client.get("/api/v1/graph", params={"classes": "TechnologyAsset"}).json()
    assert {n["class_name"] for n in g["nodes"]} == {"Application", "CloudResource"}
    bad = client.get("/api/v1/graph", params={"classes": "Nope"})
    assert bad.status_code == 400 and bad.json()["error"]["code"] == "BAD_REQUEST"


def test_unmapped_relationship_code_is_reported_not_hidden(client):
    g = client.get("/api/v1/graph").json()
    assert any(f["code"] == "G003" and "MONITORS" in f["message"] for f in g["findings"])


def test_incident_foreign_key_and_relationship_evidence(client):
    d = client.get("/api/v1/graph/entities/Incident:INC-1001").json()
    affects = [e for e in d["edges"] if e["property"] == "affects"]
    assert affects and affects[0]["evidence"][0]["kind"] == "foreign_key"


def test_neighbourhood_bounds_are_clamped_to_settings(client):
    r = client.get("/api/v1/graph/neighborhood/Incident:INC-1001", params={"depth": 6})
    assert r.status_code == 200 and max(n["hops"] for n in r.json()["nodes"]) <= 3
    assert client.get("/api/v1/graph/neighborhood/Incident:INC-1001", params={"depth": 9}).status_code == 422


def test_path_endpoint(client):
    r = client.get("/api/v1/graph/path", params={"from": "Incident:INC-1002", "to": "Department:D-PAY"}).json()
    assert r["found"] and r["steps"][-1]["to"] == "Department:D-PAY"
    assert client.get("/api/v1/graph/path", params={"from": "X:1", "to": "Department:D-PAY"}).status_code == 404


def test_incident_summary_matches_fixture_and_states_its_method(client):
    s = client.get("/api/v1/incidents/summary").json()
    assert s["metrics"]["total_incidents"] == 6 and s["metrics"]["unresolved_incidents"] == 4
    assert s["metrics"]["unresolved_critical_incidents"] == 2
    assert "fixture" in s["computed_by"] and "not" in s["computed_by"]
    assert s["computation"] == "fixture" and s["provenance"]["query_ids"] == []


def test_native_semantic_view_metrics_are_never_simulated_from_the_fixture(client):
    r = client.get("/api/v1/incidents/summary/native")
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "DATA_SOURCE_NOT_CONFIGURED"


class _NativeRepo:
    """Stands in for SnowflakeRepository at the repository boundary (no driver involved)."""

    source = "snowflake"

    def __init__(self, native: dict, core: dict) -> None:
        self.native, self.core = native, core

    def semantic_view_metrics(self):
        from revora_api.data.base import QueryResult

        return QueryResult([self.native], query_id="01native")

    def incident_summary_result(self):
        from revora_api.data.base import QueryResult

        return QueryResult([self.core], query_id="01core")


V2 = {
    "TOTAL_INCIDENTS": 5,
    "UNRESOLVED_INCIDENTS": 4,
    "RESOLVED_INCIDENTS": 1,
    "CRITICAL_INCIDENTS": 2,
    "HIGH_INCIDENTS": 1,
    "MEDIUM_INCIDENTS": 1,
    "LOW_INCIDENTS": 1,
    "UNRESOLVED_CRITICAL_INCIDENTS": 2,
}


def test_native_metrics_are_labelled_reconciled_and_carry_query_ids(client):
    client.app.state.ctx.repo = _NativeRepo(V2, V2)
    body = client.get("/api/v1/incidents/summary/native").json()
    assert body["computation"] == "snowflake_semantic_view"
    assert body["semantic_view"] == "REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2"
    assert body["statement"].startswith("SELECT * FROM SEMANTIC_VIEW(REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2 METRICS ")
    assert body["metrics"]["total_incidents"] == 5 and body["query_id"] == "01native"
    assert body["reconciliation"] == {
        "core_metrics": {k.lower(): v for k, v in V2.items()},
        "core_query_id": "01core",
        "equal": True,
        "differences": {},
    }
    assert body["provenance"]["source"] == "snowflake" and body["provenance"]["query_ids"] == ["01native", "01core"]


def test_native_and_core_disagreement_is_reported_not_hidden(client):
    client.app.state.ctx.repo = _NativeRepo({**V2, "UNRESOLVED_INCIDENTS": 3}, V2)
    rec = client.get("/api/v1/incidents/summary/native").json()["reconciliation"]
    assert rec["equal"] is False and rec["differences"] == {"unresolved_incidents": [3, 4]}


def test_incident_filters_validate(client):
    assert client.get("/api/v1/incidents", params={"severity": "urgent"}).status_code == 400
    assert client.get("/api/v1/incidents", params={"status": "x;drop"}).status_code == 422
    r = client.get("/api/v1/incidents", params={"severity": "critical"}).json()
    assert {i["severity"] for i in r["incidents"]} == {"CRITICAL"}


def test_no_sql_execution_or_write_routes(client):
    spec = client.get("/openapi.json").json()
    methods = {m for p in spec["paths"].values() for m in p}
    assert methods <= {"get", "post"}
    posts = {p for p, ops in spec["paths"].items() if "post" in ops}
    # /proposals stores an immutable proposed version in process memory (EDITOR only). It never
    # executes SQL and never writes to Snowflake or Git; see test_proposals.py.
    # /data/dry-run parses a batch and reports what would load; it writes nothing (see test_quality.py).
    assert posts == {
        "/api/v1/semantic/validate",
        "/api/v1/semantic/compare",
        "/api/v1/semantic/proposals",
        "/api/v1/semantic/proposals/{proposal_id}/reviews",  # appends a review record (ADMIN); applies nothing
        "/api/v1/data/dry-run",
        "/api/v1/me/preferences",  # the caller's own display preferences; never data or models
        "/api/v1/ai/tools/{name}",  # runs one read-only tool directly; no model, no writes (test_ai.py)
        "/api/v1/ontology/shacl/experiment",  # a fixed scenario on an in-memory copy; writes nothing
    }
    assert not any("sql" in p.lower() or "query" in p.lower() for p in spec["paths"])


def test_cors_only_allows_configured_origins(client):
    ok = client.options("/health", headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "GET"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:3000"
    bad = client.options("/health", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"})
    assert "access-control-allow-origin" not in bad.headers


def test_validation_errors_are_structured(client):
    r = client.post("/api/v1/semantic/validate", json={})
    assert r.status_code == 422 and r.json()["error"]["code"] == "VALIDATION_ERROR"


def test_semantic_views_require_snowflake(client):
    r = client.get("/api/v1/semantic/views")
    assert r.status_code == 503 and r.json()["error"]["code"] == "DATA_SOURCE_NOT_CONFIGURED"


def test_capabilities_state_what_is_written_and_what_is_not_enabled(client):
    caps = client.get("/api/v1/system/info").json()["capabilities"]
    assert caps["writes"].startswith("Snowflake: none")
    assert "process memory" in caps["writes"]  # no Supabase configured in tests
    assert "not enabled" in caps["ai"]
    assert "not used" in caps["native_ontology"]
