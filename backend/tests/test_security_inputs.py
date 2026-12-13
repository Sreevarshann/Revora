"""Regression tests for the M0 audit findings (docs/security/AUDIT_M0.md)."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from revora_api.data.fixture import FixtureRepository
from revora_api.limits import BodyLimitMiddleware
from revora_api.main import create_app
from revora_api.settings import REPO_ROOT, Settings

# F-02: wrong-typed values at every Ossie position must yield a report or a 4xx, never a 500.
BAD_VALUES = ["1", '"s"', "[1]", "[s]", "{a: 1}", "null", "[[1]]", "[{}]", "[null]"]
TEMPLATES = {
    "semantic_model": "version: '0.1.1'\nsemantic_model: {v}\n",
    "datasets": "version: '0.1.1'\nsemantic_model:\n  - name: m\n    datasets: {v}\n",
    "fields": (
        "version: '0.1.1'\nsemantic_model:\n  - name: m\n    datasets:\n      - name: d\n"
        "        source: A.B.C\n        fields: {v}\n"
    ),
    "expression": (
        "version: '0.1.1'\nsemantic_model:\n  - name: m\n    datasets:\n      - name: d\n"
        "        source: A.B.C\n        fields:\n          - name: f\n            expression: {v}\n"
    ),
    "dialects": (
        "version: '0.1.1'\nsemantic_model:\n  - name: m\n    datasets:\n      - name: d\n"
        "        source: A.B.C\n        fields:\n          - name: f\n            expression: {{dialects: {v}}}\n"
    ),
    "primary_key": (
        "version: '0.1.1'\nsemantic_model:\n  - name: m\n    datasets:\n      - name: d\n"
        "        source: A.B.C\n        primary_key: {v}\n        unique_keys: {v}\n"
    ),
    "metrics": "version: '0.1.1'\nsemantic_model:\n  - name: m\n    metrics: {v}\n",
    "relationships": "version: '0.1.1'\nsemantic_model:\n  - name: m\n    relationships: {v}\n",
    "custom_extensions": "version: '0.1.1'\nsemantic_model:\n  - name: m\n    custom_extensions: {v}\n",
}
CASES = [(k, v) for k in TEMPLATES for v in BAD_VALUES]


@pytest.fixture
def safe_client(settings: Settings) -> TestClient:
    return TestClient(create_app(settings, FixtureRepository(), graph_ttl_seconds=0), raise_server_exceptions=False)


@pytest.mark.parametrize(("position", "value"), CASES, ids=[f"{k}={v}" for k, v in CASES])
def test_malformed_models_never_crash_validate_or_compare(safe_client: TestClient, position: str, value: str) -> None:
    doc = TEMPLATES[position].format(v=value)
    r = safe_client.post("/api/v1/semantic/validate", json={"yaml": doc})
    assert r.status_code < 500, r.text
    if r.status_code == 200:
        assert r.json()["status"] == "fail"
    r = safe_client.post("/api/v1/semantic/compare", json={"a_yaml": doc, "b_yaml": doc + "\n"})
    assert r.status_code < 500, r.text


# F-07: anchors, aliases, tags and deep nesting are refused before parsing.
@pytest.mark.parametrize(
    "doc",
    [
        "a: &x [1, 2]\nb: *x\n",
        "version: !!python/object:os.system ls\n",
        "a: " + "[" * 70 + "]" * 70 + "\n",
    ],
    ids=["alias", "tag", "deep"],
)
def test_untrusted_yaml_features_are_rejected(client: TestClient, doc: str) -> None:
    r = client.post("/api/v1/semantic/validate", json={"yaml": doc})
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "BAD_REQUEST"
    r = client.post("/api/v1/semantic/compare", json={"a_yaml": doc, "b_id": "x"})
    assert r.status_code == 400


def test_moderate_nesting_is_still_accepted(client: TestClient) -> None:
    doc = "version: '0.1.1'\nsemantic_model:\n  - name: m\n    custom_extensions: " + "[" * 10 + "]" * 10 + "\n"
    assert client.post("/api/v1/semantic/validate", json={"yaml": doc}).status_code == 200


# F-08: temp paths never appear in findings.
@pytest.mark.parametrize("doc", ["a: [", "- a list", "version: '0.1.1'\n"])
def test_validator_messages_do_not_disclose_server_paths(client: TestClient, doc: str) -> None:
    body = client.post("/api/v1/semantic/validate", json={"yaml": doc}).text
    for marker in ("revora-ossie-", "/var/", "/tmp", "\\\\Temp", "model.yaml", str(REPO_ROOT), str(Path.home())):
        assert marker not in body


def test_validation_reports_name_the_schema_relative_to_the_repository(client: TestClient) -> None:
    """The schema path was returned absolute, disclosing the server layout and user name."""
    for report in (
        client.post("/api/v1/semantic/validate", json={"yaml": "version: '0.1.1'\n"}).json(),
        client.get("/api/v1/semantic/models/git:semantic/service_health_v2.ossie.yaml").json()["validation_report"],
    ):
        assert report["details"]["schema"] == "vendor/ossie-0.1.1/osi-schema.json"
        assert len(report["details"]["schema_sha256"]) == 64


# F-03: oversized bodies are refused before they are parsed.
def test_declared_oversized_body_is_refused(client: TestClient, settings: Settings) -> None:
    big = b"x" * (settings.max_request_bytes + 1)
    r = client.post("/api/v1/semantic/validate", content=big, headers={"content-type": "application/json"})
    assert r.status_code == 413
    assert r.json()["error"]["code"] == "PAYLOAD_TOO_LARGE"


def test_streamed_oversized_body_is_refused_without_content_length() -> None:
    reached: list[bool] = []

    async def app(scope: Any, receive: Any, send: Any) -> None:
        while True:
            msg = await receive()
            if not msg.get("more_body"):
                break
        reached.append(True)
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await send({"type": "http.response.body", "body": b"ok"})

    chunks = [{"type": "http.request", "body": b"y" * 600, "more_body": True} for _ in range(3)]
    chunks[-1]["more_body"] = False
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return chunks.pop(0)

    async def send(msg: dict[str, Any]) -> None:
        sent.append(msg)

    mw = BodyLimitMiddleware(app, max_bytes=1024)
    asyncio.run(mw({"type": "http", "headers": []}, receive, send))
    assert reached == []
    assert sent[0]["status"] == 413


def test_non_numeric_content_length_is_refused(client: TestClient) -> None:
    r = client.post("/api/v1/semantic/validate", content=b"{}", headers={"content-length": "abc"})
    assert r.status_code in (400, 413)


# F-10: free-text list params are bounded.
def test_graph_filter_lists_are_bounded(client: TestClient) -> None:
    assert client.get("/api/v1/graph", params={"classes": "A," * 600}).status_code == 400
    many = ",".join(f"r{i}" for i in range(60))
    assert client.get("/api/v1/graph", params={"relationships": many}).status_code == 400
    assert client.get("/api/v1/graph/path", params={"from": "x" * 300, "to": "y"}).status_code == 422


# F-11: a view missing from the listing is a 404, not a 500.
class _Views(FixtureRepository):
    source = "snowflake"

    def list_semantic_views(self) -> list[dict[str, Any]]:
        return []

    def describe_semantic_view(self, schema: str, name: str) -> list[dict[str, Any]]:
        return [{"object_kind": "METRIC"}]


def test_semantic_view_missing_from_listing_is_not_found(settings: Settings) -> None:
    c = TestClient(create_app(settings, _Views(), graph_ttl_seconds=0), raise_server_exceptions=False)
    r = c.get("/api/v1/semantic/views/SEMANTICS/NOPE")
    assert r.status_code == 404


# F-12: the API doesn't write the CLI's table to stdout.
def test_compare_does_not_print(client: TestClient, capsys: pytest.CaptureFixture[str]) -> None:
    ids = [m["id"] for m in client.get("/api/v1/semantic/models").json()["models"]][:2]
    client.post("/api/v1/semantic/compare", json={"a_id": ids[0], "b_id": ids[-1]})
    assert capsys.readouterr().out == ""


@pytest.mark.parametrize(
    ("method", "path", "status", "code"),
    [
        ("GET", "/api/v1/does-not-exist", 404, "NOT_FOUND"),
        ("GET", "/api/v1/../../pyproject.toml", 404, "NOT_FOUND"),
        ("DELETE", "/api/v1/ontology", 405, "METHOD_NOT_ALLOWED"),
        ("PUT", "/api/v1/semantic/validate", 405, "METHOD_NOT_ALLOWED"),
    ],
)
def test_routing_errors_use_the_error_envelope(
    client: TestClient, method: str, path: str, status: int, code: str
) -> None:
    r = client.request(method, path)
    assert r.status_code == status
    err = r.json()["error"]
    assert err["code"] == code
    assert err["request_id"] == r.headers["x-request-id"]
    assert "detail" not in r.json()
    if status == 405:
        assert "GET" in r.headers["allow"] or "POST" in r.headers["allow"]


@pytest.mark.parametrize("path", ["/health", "/api/v1/ontology", "/api/v1/ontology/turtle", "/api/v1/nope"])
def test_api_responses_forbid_framing_and_active_content(client: TestClient, path: str) -> None:
    h = client.get(path).headers
    assert h["content-security-policy"] == "default-src 'none'; frame-ancestors 'none'"
    assert h["x-frame-options"] == "DENY"
    assert h["x-content-type-options"] == "nosniff"


def test_development_docs_page_keeps_its_own_scripts(client: TestClient) -> None:
    r = client.get("/docs")
    assert r.status_code == 200
    assert "content-security-policy" not in r.headers


@pytest.mark.parametrize(
    ("sent", "kept"),
    [
        ("abc-123", True),
        ("A" * 64, True),
        ("A" * 65, False),
        ("-leading-dash", False),
        ("café", False),  # non-ASCII letters pass str.isalnum() but are not echoed
        ("x²", False),
        ("a b", False),
        ("", False),
    ],
)
def test_request_id_is_echoed_only_when_plain_ascii(client: TestClient, sent: str, kept: bool) -> None:
    r = client.get("/health", headers={"X-Request-ID": sent.encode("latin-1")})  # type: ignore[dict-item]
    rid = r.headers["x-request-id"]
    assert (rid == sent) is kept
    assert rid.isascii()
