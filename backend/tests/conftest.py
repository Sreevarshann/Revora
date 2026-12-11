"""Test fixtures. FixtureRepository data is the labelled synthetic dev dataset, never Snowflake."""

from __future__ import annotations

import warnings

import pytest
from fastapi.testclient import TestClient

from revora_api.data.fixture import FixtureRepository
from revora_api.main import create_app
from revora_api.settings import Settings

warnings.filterwarnings("ignore", category=DeprecationWarning)


@pytest.fixture
def settings() -> Settings:
    return Settings(env="test", data_source="fixture", _env_file=None)  # type: ignore[call-arg]


@pytest.fixture
def client(settings: Settings) -> TestClient:
    return TestClient(create_app(settings, FixtureRepository(), graph_ttl_seconds=0))
