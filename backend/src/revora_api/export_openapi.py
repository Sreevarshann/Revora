"""Print the OpenAPI document (used to generate the frontend's TypeScript types)."""

from __future__ import annotations

import json
import sys

from .data.fixture import FixtureRepository
from .main import create_app
from .settings import Settings


def main() -> None:
    app = create_app(Settings(env="test", data_source="fixture", _env_file=None), FixtureRepository())  # type: ignore[call-arg,arg-type]
    json.dump(app.openapi(), sys.stdout, indent=1, sort_keys=True)
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
