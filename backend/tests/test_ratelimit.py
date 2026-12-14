"""M11 (F-05): token-bucket rate limits, 429 + Retry-After, and route-template metrics."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from revora_api.auth.model import Role
from revora_api.data.fixture import FixtureRepository
from revora_api.main import create_app
from revora_api.ratelimit import Limiter, Metrics, retry_after
from revora_api.settings import Settings


class Clock:
    def __init__(self) -> None:
        self.t = 1000.0

    def __call__(self) -> float:
        return self.t


def test_bucket_spends_burst_then_refills_at_rate():
    clock = Clock()
    lim = Limiter(rate_per_minute=60, burst=3, clock=clock)  # one token per second
    assert [lim.take("a") for _ in range(3)] == [0, 0, 0]
    wait = lim.take("a")
    assert wait == pytest.approx(1.0) and retry_after(wait) == 1
    clock.t += 0.5
    assert lim.take("a") == pytest.approx(0.5)  # half a token so far; a refused call does not spend
    clock.t += 0.5
    assert lim.take("a") == 0
    clock.t += 100
    assert [lim.take("a") for _ in range(4)][-1] > 0  # refill caps at burst


def test_keys_are_isolated_and_bounded():
    lim = Limiter(rate_per_minute=1, burst=1, max_keys=3, clock=Clock())
    assert lim.take("alice") == 0 and lim.take("alice") > 0
    assert lim.take("bob") == 0  # alice's exhaustion does not affect bob
    for k in ("c", "d", "e"):
        lim.take(k)
    assert len(lim._buckets) == 3 and "alice" not in lim._buckets  # oldest evicted


def app(settings: Settings, role: Role = Role.ANALYST, **limits: int) -> TestClient:
    s = settings.model_copy(update={"rate_limit_enabled": True, "dev_role": role, **limits})
    return TestClient(create_app(s, FixtureRepository(), graph_ttl_seconds=0))


def test_expensive_routes_return_429_with_retry_after(settings):
    c = app(settings, rate_limit_expensive_burst=2, rate_limit_expensive_per_minute=1)
    body = {"yaml": "x: 1\n"}
    assert [c.post("/api/v1/semantic/validate", json=body).status_code for _ in range(2)] == [200, 200]
    r = c.post("/api/v1/semantic/validate", json=body)
    assert r.status_code == 429 and r.json()["error"]["code"] == "RATE_LIMITED"
    assert r.json()["error"]["details"]["scope"] == "subject"
    assert int(r.headers["retry-after"]) >= 1
    assert c.get("/api/v1/ontology/shacl").status_code == 429  # same subject bucket
    assert c.get("/api/v1/graph/entities").status_code == 200  # cheap routes are not in that bucket


def test_client_limit_applies_to_everything_but_health(settings):
    c = app(settings, rate_limit_ip_burst=3, rate_limit_ip_per_minute=1)
    codes = [c.get("/api/v1/graph/entities").status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]
    assert c.get("/health").status_code == 200
    r = c.get("/api/v1/graph/entities")
    assert r.headers["retry-after"] and r.json()["error"]["details"]["scope"] == "client"


def test_metrics_use_route_templates_and_are_admin_only(settings):
    admin = app(settings, Role.ADMIN)
    admin.get("/api/v1/graph/entities/Application:A-ATLAS")
    admin.get("/api/v1/graph/entities/Application:NOPE")
    body = admin.get("/api/v1/system/metrics").json()
    stats = body["routes"]["GET /api/v1/graph/entities/{entity_id}"]
    assert stats["count"] == 2 and stats["statuses"] == {"2xx": 1, "4xx": 1}
    assert not any("A-ATLAS" in k for k in body["routes"]) and "this process" in body["scope"]
    assert app(settings, Role.ANALYST).get("/api/v1/system/metrics").status_code == 403


def test_metrics_buckets():
    m = Metrics()
    for ms in (1, 7, 30, 9000):
        m.record("GET", "/x", 200, ms)
    b = m.snapshot()["routes"]["GET /x"]["latency_ms_buckets"]  # type: ignore[index]
    assert (b["le_5"], b["le_10"], b["le_50"], b["gt_5000"]) == (1, 1, 1, 1)


PROD = dict(
    env="production",
    data_source="snowflake",
    auth_mode="oidc",
    oidc_issuer="https://idp.example",
    oidc_jwks_url="https://idp.example/jwks",
    oidc_audience="revora",
    cors_origins=["https://revora.example"],
    _env_file=None,
)


def test_production_refuses_disabled_rate_limiting():
    Settings(**PROD)  # type: ignore[arg-type]
    with pytest.raises(ValidationError, match="rate limiting"):
        Settings(**PROD, rate_limit_enabled=False)  # type: ignore[arg-type]


def test_invented_http_methods_cannot_grow_the_metrics_label_set():
    from fastapi.testclient import TestClient

    from revora_api.data.fixture import FixtureRepository
    from revora_api.main import create_app
    from revora_api.settings import Settings

    app = create_app(Settings(_env_file=None, data_source="fixture"), FixtureRepository(), graph_ttl_seconds=0)
    c = TestClient(app)
    for i in range(300):
        c.request(f"X{i}", "/health")
    c.get("/health")
    keys = set(app.state.metrics._routes)
    assert len(keys) <= 3 and "GET /health" in keys
    assert all(k.split(" ", 1)[0] in {"GET", "OTHER"} for k in keys)
