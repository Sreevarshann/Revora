"""Record real API responses (from the labelled fixture data source) for frontend tests.
Output: web/src/test/recorded/*.json. These are test fixtures only; the app never imports them."""

from __future__ import annotations

import json
import sys
from pathlib import Path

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
}


def main() -> None:
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    client = TestClient(create_app(Settings(env="test", data_source="fixture", _env_file=None), FixtureRepository()))  # type: ignore[call-arg,arg-type]
    for name, path in CALLS.items():
        r = client.get(path)
        r.raise_for_status()
        (out / f"{name}.json").write_text(json.dumps(r.json(), indent=1, sort_keys=True) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
