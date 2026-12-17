"""The Vercel Services deployment (root vercel.json): routing, the private backend, the bundle
of repository artefacts, and the Snowflake key given as an environment value."""

from __future__ import annotations

import base64
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

from revora_api.errors import DataSourceNotConfigured
from revora_api.settings import Settings

BACKEND = Path(__file__).resolve().parents[1]
ROOT = BACKEND.parent
CONFIG = json.loads((ROOT / "vercel.json").read_text())


def _pem(passphrase: bytes | None) -> bytes:
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import rsa

    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    enc = serialization.BestAvailableEncryption(passphrase) if passphrase else serialization.NoEncryption()
    return key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, enc)


# --------------------------------------------------------------------------- vercel.json


def test_two_services_with_expected_roots():
    services = CONFIG["services"]
    assert set(services) == {"web", "backend"}
    assert services["web"]["root"] == "web/" and services["web"]["framework"] == "nextjs"
    assert services["backend"]["root"] == "backend/" and services["backend"]["framework"] == "fastapi"


def test_only_the_web_service_is_publicly_routed():
    """A service is internal unless a top-level rewrite names it. The backend must stay private,
    so the Next.js proxy (token forwarding, path allow-list, body cap, client address) is the
    only way in."""
    destinations = [r["destination"] for r in CONFIG.get("rewrites", [])]
    assert destinations == [{"service": "web"}]
    assert CONFIG["rewrites"][0]["source"] == "/(.*)"
    for key in ("routes", "redirects"):
        assert "backend" not in json.dumps(CONFIG.get(key, []))
    assert not {"rewrites", "routes", "redirects"} & set(CONFIG["services"]["backend"])


def test_web_reaches_the_backend_through_a_binding_named_like_the_proxy_reads_it():
    assert CONFIG["services"]["web"]["bindings"] == [
        {"type": "service", "service": "backend", "format": "url", "env": "REVORA_API_URL"}
    ]
    proxy = (ROOT / "web/src/lib/api/proxy.ts").read_text()
    assert "process.env.REVORA_API_URL" in proxy


def test_backend_entrypoint_and_function_limits():
    backend = CONFIG["services"]["backend"]
    module, _, attr = backend["entrypoint"].partition(":")
    assert (BACKEND / f"{module}.py").is_file() and attr == "app"
    fn = backend["functions"][f"{module}.py"]
    # Above the slowest bounded backend work (30 s statement timeout plus login) and the web
    # proxy's 35 s timeout; within the Hobby maximum of 300 s.
    assert 40 <= fn["maxDuration"] <= 300
    for pattern in ("tests/**", ".venv/**", ".env*", "*.p8", "*.pem"):
        assert pattern in fn["excludeFiles"]


def test_build_hook_runs_the_bundle_script():
    pyproject = (BACKEND / "pyproject.toml").read_text()
    assert '[tool.vercel.scripts]\nbuild = "python scripts/vercel_bundle.py"' in pyproject


# --------------------------------------------------------------------------- bundle


def test_bundle_script_copies_every_runtime_artefact(tmp_path):
    """Runs the build step against a copy of the repository layout and checks that an app built
    from backend/ alone resolves every artefact inside the bundle."""
    fake = tmp_path / "repo"
    (fake / "backend/scripts").mkdir(parents=True)
    script = fake / "backend/scripts/vercel_bundle.py"
    script.write_text((BACKEND / "scripts/vercel_bundle.py").read_text())
    for rel in ("ontology", "semantic", "vendor", "snowflake/captures"):
        shutil.copytree(ROOT / rel, fake / rel)
    (fake / "tools").mkdir()
    (fake / "tools/ossie_check.py").write_text((ROOT / "tools/ossie_check.py").read_text())
    done = subprocess.run([sys.executable, str(script)], capture_output=True, text=True, check=False)  # noqa: S603
    assert done.returncode == 0, done.stderr
    bundle = fake / "backend/bundle"
    for rel in (
        "ontology/revora.ttl",
        "ontology/shapes.ttl",
        "ontology/mappings.r2rml.ttl",
        "ontology/mappings.fixture.r2rml.ttl",
        "semantic/service_health_v2.ossie.yaml",
        "vendor/ossie-0.1.1/osi-schema.json",
        "tools/ossie_check.py",
        "snowflake/captures/003/service_health_v2_export.yaml",
        "snowflake/captures/002/test_log_transcribed_from_report.csv",
    ):
        assert (bundle / rel).read_bytes() == (ROOT / rel).read_bytes(), rel


def test_bundle_script_fails_when_an_artefact_is_missing(tmp_path):
    fake = tmp_path / "repo"
    (fake / "backend/scripts").mkdir(parents=True)
    script = fake / "backend/scripts/vercel_bundle.py"
    script.write_text((BACKEND / "scripts/vercel_bundle.py").read_text())
    done = subprocess.run([sys.executable, str(script)], capture_output=True, text=True, check=False)  # noqa: S603
    assert done.returncode == 1 and "missing" in done.stderr
    assert not (fake / "backend/bundle").exists()


def test_repo_root_prefers_the_bundle_when_only_backend_is_deployed(tmp_path, monkeypatch):
    task = tmp_path / "task"
    (task / "src/revora_api").mkdir(parents=True)
    settings_py = task / "src/revora_api/settings.py"
    settings_py.write_text((BACKEND / "src/revora_api/settings.py").read_text())
    (task / "bundle/ontology").mkdir(parents=True)
    (task / "bundle/ontology/revora.ttl").write_text("")
    monkeypatch.delenv("REVORA_REPO_ROOT", raising=False)
    # Only the root helper is exercised; it does not depend on the package's other modules.
    source = settings_py.read_text()
    helper = source[source.index("def _repo_root") : source.index("REPO_ROOT = _repo_root()")]
    ns: dict[str, object] = {"os": __import__("os"), "Path": Path, "__file__": str(settings_py)}
    exec(helper, ns)  # noqa: S102 - the helper from this repository's own source
    assert ns["_repo_root"]() == (task / "bundle").resolve()  # type: ignore[operator]
    monkeypatch.setenv("REVORA_REPO_ROOT", str(tmp_path))
    assert ns["_repo_root"]() == tmp_path.resolve()  # type: ignore[operator]


def test_checkout_repo_root_is_the_repository():
    from revora_api.settings import REPO_ROOT

    assert REPO_ROOT == ROOT


# --------------------------------------------------------------------------- inline key


@pytest.mark.parametrize("encoding", ["pem", "escaped", "base64"])
def test_private_key_from_environment_value(encoding):
    from revora_api.data.snowflake import _load_private_key

    pem = _pem(b"right")
    value = {
        "pem": pem.decode(),
        "escaped": pem.decode().replace("\n", "\\n"),
        "base64": base64.b64encode(pem).decode(),
    }[encoding]
    settings = Settings(_env_file=None, snowflake_private_key=value, snowflake_private_key_passphrase="right")  # type: ignore[call-arg]
    assert _load_private_key(settings)[:1] == b"\x30"


@pytest.mark.parametrize("value", ["not base64 !!", base64.b64encode(b"not a key").decode()])
def test_unusable_private_key_value_is_a_configuration_error(value):
    from revora_api.data.snowflake import _load_private_key

    settings = Settings(_env_file=None, snowflake_private_key=value, snowflake_private_key_passphrase="x")  # type: ignore[call-arg]
    with pytest.raises(DataSourceNotConfigured) as exc:
        _load_private_key(settings)
    assert value not in exc.value.message


def test_wrong_passphrase_for_environment_key_is_refused():
    from revora_api.data.snowflake import _load_private_key

    pem = _pem(b"right").decode()
    settings = Settings(_env_file=None, snowflake_private_key=pem, snowflake_private_key_passphrase="wrong")  # type: ignore[call-arg]
    with pytest.raises(DataSourceNotConfigured):
        _load_private_key(settings)


def test_key_path_and_value_are_mutually_exclusive(tmp_path):
    with pytest.raises(ValueError, match="not both"):
        Settings(_env_file=None, snowflake_private_key="x", snowflake_private_key_path=tmp_path / "k.p8")  # type: ignore[call-arg]


def test_environment_key_satisfies_the_missing_settings_check():
    s = Settings(
        _env_file=None,  # type: ignore[call-arg]
        snowflake_account="a",
        snowflake_user="REVORA_API_VERCEL_SVC",
        snowflake_role="REVORA_API_READER",
        snowflake_private_key="x",
    )
    assert s.snowflake_missing() == []


def test_key_value_is_never_rendered():
    s = Settings(_env_file=None, snowflake_private_key="-----BEGIN SECRET-----")  # type: ignore[call-arg]
    assert "BEGIN SECRET" not in repr(s) and "BEGIN SECRET" not in str(s.model_dump())


# --------------------------------------------------------------------------- script 013

USER_SQL = (ROOT / "snowflake/admin/013_revora_api_vercel_service_user.sql").read_text(encoding="utf-8")
SQL_LINES = [ln.strip() for ln in USER_SQL.splitlines() if ln.strip() and not ln.strip().startswith("--")]
SQL = "\n".join(SQL_LINES).upper()


def test_013_creates_only_the_deployment_user_with_the_existing_reader_role():
    assert "USE ROLE USERADMIN;" in SQL
    for admin in ("ACCOUNTADMIN", "SECURITYADMIN", "SYSADMIN", "ORGADMIN"):
        assert admin not in SQL
    assert "CREATE USER IF NOT EXISTS REVORA_API_VERCEL_SVC" in SQL
    assert SQL.count("CREATE ") == 1  # no role, warehouse, monitor or other object
    grants = [ln for ln in SQL.splitlines() if ln.startswith("GRANT ")]
    assert grants == ["GRANT ROLE REVORA_API_READER TO USER REVORA_API_VERCEL_SVC;"]
    for forbidden in ("REVOKE", "RESOURCE MONITOR", "ALTER WAREHOUSE", "ALTER ACCOUNT", "NETWORK POLICY", "DROP "):
        assert forbidden not in SQL


def test_013_user_is_key_pair_only_with_no_secondary_roles():
    assert "TYPE = SERVICE" in SQL and "DEFAULT_SECONDARY_ROLES = ()" in SQL
    assert "DEFAULT_ROLE = REVORA_API_READER" in SQL and "PASSWORD" not in SQL
    assert "SET RSA_PUBLIC_KEY = '<PASTE_VERCEL_PUBLIC_KEY_BODY>'" in SQL


def test_013_never_touches_the_disabled_or_development_users():
    for user in ("REVORA_API_SVC ", "REVORA_API_SVC;", "REVORA_API_DEV_SVC"):
        assert user not in SQL


def test_013_and_the_setup_tool_hold_no_key_material():
    tool = (ROOT / "tools/vercel_deploy_setup.sh").read_text()
    for text in (USER_SQL, tool):
        assert "BEGIN ENCRYPTED PRIVATE KEY" not in text and "BEGIN PRIVATE KEY" not in text
        assert "MII" not in text


def test_setup_tool_sets_the_names_the_backend_and_web_read():
    tool = (ROOT / "tools/vercel_deploy_setup.sh").read_text()
    names = set(re.findall(r"put ([A-Z_]+) (?:plain|sensitive)", tool))
    # Backend settings the production validator needs, the web proxy and auth settings.
    for name in (
        "REVORA_ENV",
        "REVORA_AUTH_MODE",
        "REVORA_OIDC_ISSUER",
        "REVORA_OIDC_JWKS_URL",
        "REVORA_OIDC_AUDIENCE",
        "REVORA_SNOWFLAKE_ACCOUNT",
        "REVORA_SNOWFLAKE_USER",
        "REVORA_SNOWFLAKE_ROLE",
        "REVORA_SNOWFLAKE_PRIVATE_KEY",
        "REVORA_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE",
        "REVORA_CORS_ORIGINS",
        "REVORA_PROXY_SHARED_SECRET",
        "REVORA_SUPABASE_URL",
        "REVORA_SUPABASE_PUBLISHABLE_KEY",
        "SUPABASE_URL",
        "SUPABASE_PUBLISHABLE_KEY",
        "REVORA_SITE_URL",
    ):
        assert name in names, name
    # The binding supplies the backend URL; the old file-path key and fixture data are never set.
    assert not names & {"REVORA_API_URL", "REVORA_SNOWFLAKE_PRIVATE_KEY_PATH", "REVORA_PROPOSALS_PATH"}
    assert re.search(r"put REVORA_SNOWFLAKE_PRIVATE_KEY sensitive", tool)
    assert re.search(r"put REVORA_PROXY_SHARED_SECRET sensitive", tool)
    assert "printf '%s' REVORA_API_VERCEL_SVC | put REVORA_SNOWFLAKE_USER" in tool
    assert "revora_api_dev_svc" not in tool.lower()


@pytest.mark.parametrize(
    ("env", "starts"),
    [
        ({"VERCEL": "1"}, False),  # deployed before the variables were set
        ({"VERCEL": "1", "REVORA_ENV": "development"}, False),
        ({}, True),  # local import (development settings) is unaffected
    ],
)
def test_vercel_entrypoint_fails_closed_without_production_settings(env, starts):
    import os

    clean = {k: v for k, v in os.environ.items() if not k.startswith(("REVORA_", "VERCEL"))}
    clean.update(env, REVORA_DATA_SOURCE="fixture")
    done = subprocess.run(  # noqa: S603
        [sys.executable, "-c", "import app"], cwd=BACKEND, env=clean, capture_output=True, text=True, check=False
    )
    assert (done.returncode == 0) is starts, done.stderr[-500:]
    if not starts:
        assert "REVORA_ENV=production" in done.stderr


def test_setup_tool_accepts_both_link_formats_and_targets_the_project_explicitly():
    """CLI 69 links a Git repository (.vercel/repo.json, projects listed by directory) instead of
    writing .vercel/project.json; both must resolve, and every write names the project and team."""
    tool = (ROOT / "tools/vercel_deploy_setup.sh").read_text()
    assert '"project.json"' in tool and '"repo.json"' in tool
    assert 'p.get("directory") in (".", "", "./")' in tool
    assert '--project "$PROJECT_ID" --scope "$ORG_ID"' in tool
    assert 'VERCEL="${VERCEL_CLI:-npx -y vercel@69.4.0}"' in tool  # pinned; no global install
    # The key is checked with the backend's own loader before any variable is written.
    assert tool.index("_load_private_key") < tool.index("put REVORA_ENV")
