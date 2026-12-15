"""Static checks on the deployment artefacts (render.yaml, backend/Dockerfile, .dockerignore).
They prove what the files say; they do not prove a deployment works."""

from __future__ import annotations

import re
from pathlib import Path

import yaml

from revora_api.settings import Settings

ROOT = Path(__file__).resolve().parents[2]
RENDER = yaml.safe_load((ROOT / "render.yaml").read_text())
SERVICE = RENDER["services"][0]
ENV = {e["key"]: e for e in SERVICE["envVars"]}
DOCKERFILE = (ROOT / "backend/Dockerfile").read_text()
SECRETS = {
    "REVORA_SNOWFLAKE_ACCOUNT",
    "REVORA_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE",
    "REVORA_SUPABASE_PUBLISHABLE_KEY",
    "REVORA_PROXY_SHARED_SECRET",
}


def test_render_service_is_the_free_docker_web_service_with_a_health_check() -> None:
    assert SERVICE["type"] == "web" and SERVICE["runtime"] == "docker" and SERVICE["plan"] == "free"
    assert SERVICE["dockerfilePath"] == "./backend/Dockerfile" and SERVICE["dockerContext"] == "."
    assert SERVICE["healthCheckPath"] == "/health"
    assert ENV["PORT"]["value"] == "8000"  # Render's default is 10000; the image listens on 8000
    assert SERVICE["autoDeploy"] is False  # deployments are deliberate


def test_every_render_variable_is_a_real_setting() -> None:
    fields = {f"REVORA_{name.upper()}" for name in Settings.model_fields}
    assert set(ENV) - {"PORT"} <= fields, set(ENV) - {"PORT"} - fields


def test_credentials_are_never_values_in_the_blueprint() -> None:
    for key in SECRETS:
        assert ENV[key].get("sync") is False and "value" not in ENV[key], key
    text = (ROOT / "render.yaml").read_text()
    assert "BEGIN" not in text and "sb_secret" not in text and not re.search(r"MII[A-Za-z0-9+/]{20,}", text)


def test_production_settings_in_the_blueprint_are_coherent() -> None:
    assert ENV["REVORA_ENV"]["value"] == "production" and ENV["REVORA_AUTH_MODE"]["value"] == "oidc"
    assert ENV["REVORA_SNOWFLAKE_ROLE"]["value"] == "REVORA_API_READER"
    assert ENV["REVORA_SNOWFLAKE_USER"]["value"] == "REVORA_API_SVC"  # the production identity, not the dev one
    assert ENV["REVORA_SNOWFLAKE_PRIVATE_KEY_PATH"]["value"].startswith("/etc/secrets/")
    assert ENV["REVORA_ANONYMOUS_ACCESS"]["value"] == "viewer"


def test_the_image_never_contains_a_key() -> None:
    copies = re.findall(r"^COPY (?!--from)(.+)$", DOCKERFILE, re.M)
    assert copies and not any(re.match(r"(--\S+ )*\.\s", c + " ") for c in copies), copies  # no "COPY . ..."
    assert "/etc/secrets" not in DOCKERFILE and "ARG " not in DOCKERFILE
    ignore = (ROOT / ".dockerignore").read_text().split()
    assert {"**/*.p8", "**/*.pem", "**/.env"} <= set(ignore)
