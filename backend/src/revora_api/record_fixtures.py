"""Record real API responses (from the labelled fixture data source) for frontend tests.
Output: web/src/test/recorded/*.json. These are test fixtures only; the app never imports them."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from .data.fixture import FixtureRepository
from .main import create_app
from .settings import Settings

CALLS = {
    "graph": "/api/v1/graph?limit=200",
    "ontology": "/api/v1/ontology",
    "entity_atlas": "/api/v1/graph/entities/Application:A-ATLAS",
    "neighborhood_delta": "/api/v1/graph/neighborhood/Application:A-DELTA?depth=1",
    "insight_atlas": "/api/v1/intelligence/applications/Application:A-ATLAS/health",
    "incident_summary": "/api/v1/incidents/summary",
    "roundtrip": "/api/v1/semantic/roundtrip",
    "models": "/api/v1/semantic/models",
    "shacl": "/api/v1/ontology/shacl",
    "bridge": "/api/v1/ontology/bridge",
    "triples_atlas": "/api/v1/ontology/triples?entity=Application:A-ATLAS",
    "inferences_atlas": "/api/v1/ontology/inferences?entity=Application:A-ATLAS&include_types=true&limit=200",
    "shacl_scenarios": "/api/v1/ontology/shacl/scenarios",
    "impact_inc1002": "/api/v1/intelligence/incidents/Incident:INC-1002/impact",
    "model_service_health_v2": "/api/v1/semantic/models/git:semantic/service_health_v2.ossie.yaml",
    "contract": "/api/v1/system/contract",
}
# POST calls: name -> (path, JSON body).
POSTS: dict[str, tuple[str, dict[str, Any]]] = {
    "shacl_experiment_owner": ("/api/v1/ontology/shacl/experiment", {"scenario": "remove_owner"}),
}


def _without_timestamps(value: Any) -> Any:
    if isinstance(value, dict):
        return {k: _without_timestamps(v) for k, v in value.items() if k != "generated_at"}
    if isinstance(value, list):
        return [_without_timestamps(v) for v in value]
    return value


def main() -> None:
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    client = TestClient(create_app(Settings(env="test", data_source="fixture", _env_file=None), FixtureRepository()))  # type: ignore[call-arg,arg-type]
    requests: list[tuple[str, str, dict[str, Any] | None]] = [(name, path, None) for name, path in CALLS.items()]
    requests += [(name, path, body) for name, (path, body) in POSTS.items()]
    for name, path, body in requests:
        r = client.get(path) if body is None else client.post(path, json=body)
        r.raise_for_status()
        target = out / f"{name}.json"
        if target.exists():
            old = json.loads(target.read_text(encoding="utf-8"))
            if _without_timestamps(old) == _without_timestamps(r.json()):
                continue  # unchanged apart from generated_at; keep the file stable
        target.write_text(json.dumps(r.json(), indent=1, sort_keys=True) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
