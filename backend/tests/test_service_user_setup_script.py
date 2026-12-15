"""The local service-user preparation script (tools/snowflake_service_user_setup.sh).

Runs the script against temporary directories with `pbcopy` stubbed. Nothing contacts
Snowflake. Proves that the key is encrypted and private, that the filled script 010 carries
only the public key, that backend/.env is written once with mode 600, and that an existing
key or .env is never overwritten."""

from __future__ import annotations

import os
import shutil
import stat
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "tools/snowflake_service_user_setup.sh"

pytestmark = pytest.mark.skipif(
    shutil.which("openssl") is None or shutil.which("bash") is None, reason="needs bash and openssl"
)


def _run(tmp: Path, account: str = "ORG-ACCT", env_file: Path | None = None) -> subprocess.CompletedProcess[str]:
    stub = tmp / "bin"
    stub.mkdir(exist_ok=True)
    (stub / "pbcopy").write_text('#!/bin/sh\ncat > "$CLIP"\n')
    (stub / "pbcopy").chmod(0o755)
    env = {
        **os.environ,
        "PATH": f"{stub}:{os.environ['PATH']}",
        "HOME": str(tmp / "home"),
        "CLIP": str(tmp / "clipboard"),
        "REVORA_KEY_DIR": str(tmp / "keys"),
        "REVORA_FILLED_SQL": str(tmp / "out/010.sql"),
        "REVORA_ENV_FILE": str(env_file or tmp / "backend.env"),
    }
    return subprocess.run(["bash", str(SCRIPT), account], env=env, capture_output=True, text=True, check=False)


def _mode(p: Path) -> int:
    return stat.S_IMODE(p.stat().st_mode)


def test_generates_encrypted_key_filled_sql_and_env_without_leaking_secrets(tmp_path):
    res = _run(tmp_path)
    assert res.returncode == 0, res.stderr
    key, pub = tmp_path / "keys/revora_api_svc.p8", tmp_path / "keys/revora_api_svc.pub"
    assert "ENCRYPTED" in key.read_text().splitlines()[0]
    # encrypted for real: it cannot be opened with an empty passphrase
    no_pass = subprocess.run(
        ["openssl", "pkey", "-in", str(key), "-passin", "pass:", "-noout"], capture_output=True, check=False
    )
    assert no_pass.returncode != 0
    assert _mode(key) == 0o600 and _mode(tmp_path / "keys") == 0o700

    sql = (tmp_path / "out/010.sql").read_text()
    body = "".join(line for line in pub.read_text().splitlines() if "PUBLIC KEY" not in line)
    assert f"SET RSA_PUBLIC_KEY = '{body}';" in sql
    assert "<PASTE_PUBLIC_KEY_BODY>" not in sql and "-----BEGIN" not in sql  # no PEM block of any kind
    assert (tmp_path / "clipboard").read_text() == sql
    assert _mode(tmp_path / "out/010.sql") == 0o600

    env = (tmp_path / "backend.env").read_text()
    assert _mode(tmp_path / "backend.env") == 0o600
    assert "REVORA_SNOWFLAKE_ACCOUNT=ORG-ACCT" in env and "REVORA_SNOWFLAKE_ROLE=REVORA_API_READER" in env
    passphrase = next(line.split("=", 1)[1] for line in env.splitlines() if "PASSPHRASE=" in line)
    assert len(passphrase) >= 20
    assert passphrase not in res.stdout + res.stderr and passphrase not in sql
    # the passphrase really opens the key
    check = subprocess.run(
        ["openssl", "pkey", "-in", str(key), "-passin", "env:P", "-noout"],
        env={**os.environ, "P": passphrase},
        capture_output=True,
        check=False,
    )
    assert check.returncode == 0
    assert "fingerprint   SHA256:" in res.stdout


def test_never_overwrites_an_existing_key(tmp_path):
    assert _run(tmp_path).returncode == 0
    before = (tmp_path / "keys/revora_api_svc.p8").read_bytes()
    res = _run(tmp_path)
    assert res.returncode == 3 and "refusing" in res.stderr
    assert (tmp_path / "keys/revora_api_svc.p8").read_bytes() == before


def test_leaves_an_existing_env_file_untouched(tmp_path):
    env_file = tmp_path / "existing.env"
    env_file.write_text("KEEP=1\n")
    res = _run(tmp_path, env_file=env_file)
    assert res.returncode == 0, res.stderr
    assert env_file.read_text() == "KEEP=1\n"
    assert "was NOT changed" in res.stdout and "PASSPHRASE=" not in res.stdout


@pytest.mark.parametrize("account", ["", "x", "bad account", "a;rm -rf", "$(id)"])
def test_rejects_malformed_account_identifiers(tmp_path, account):
    res = _run(tmp_path, account=account)
    assert res.returncode == 2
    assert not (tmp_path / "keys").exists()
