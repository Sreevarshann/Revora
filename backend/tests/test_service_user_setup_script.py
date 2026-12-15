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


def _run(
    tmp: Path, account: str = "ORG-ACCT", env_file: Path | None = None, keychain: bool = False
) -> subprocess.CompletedProcess[str]:
    stub = tmp / "bin"
    stub.mkdir(exist_ok=True)
    (stub / "pbcopy").write_text('#!/bin/sh\ncat > "$CLIP"\n')
    (stub / "pbcopy").chmod(0o755)
    # a fake `security` records its argv and stdin; the real Keychain is never touched
    (stub / "security").write_text('#!/bin/sh\necho "$@" > "$SEC_ARGV"\ncat > "$SEC_STDIN"\n')
    (stub / "security").chmod(0o755)
    env = {
        **os.environ,
        "PATH": f"{stub}:{os.environ['PATH']}",
        "HOME": str(tmp / "home"),
        "CLIP": str(tmp / "clipboard"),
        "SEC_ARGV": str(tmp / "security.argv"),
        "SEC_STDIN": str(tmp / "security.stdin"),
        "REVORA_KEY_DIR": str(tmp / "keys"),
        "REVORA_FILLED_SQL": str(tmp / "out/010.sql"),
        "REVORA_ENV_FILE": str(env_file or tmp / "backend.env"),
    }
    if not keychain:
        env["REVORA_NO_KEYCHAIN"] = "1"
    return subprocess.run(["bash", str(SCRIPT), account], env=env, capture_output=True, text=True, check=False)


def _mode(p: Path) -> int:
    return stat.S_IMODE(p.stat().st_mode)


def _body(pub: Path) -> str:
    return "".join(line for line in pub.read_text().splitlines() if "PUBLIC KEY" not in line)


def _opens(key: Path, passphrase: str) -> bool:
    res = subprocess.run(
        ["openssl", "pkey", "-in", str(key), "-passin", "env:P", "-noout"],
        env={**os.environ, "P": passphrase},
        capture_output=True,
        check=False,
    )
    return res.returncode == 0


def test_generates_separate_encrypted_keys_filled_sql_and_env_without_leaking_secrets(tmp_path):
    res = _run(tmp_path)
    assert res.returncode == 0, res.stderr
    keys = tmp_path / "keys"
    prod, dev = keys / "revora_api_svc.p8", keys / "revora_api_dev_svc.p8"
    for key in (prod, dev):
        assert "ENCRYPTED" in key.read_text().splitlines()[0]
        assert not _opens(key, "")  # encrypted for real: an empty passphrase fails
        assert _mode(key) == 0o600
    assert _mode(keys) == 0o700
    assert _body(keys / "revora_api_svc.pub") != _body(keys / "revora_api_dev_svc.pub")

    sql = (tmp_path / "out/010.sql").read_text()
    assert f"ALTER USER REVORA_API_SVC SET RSA_PUBLIC_KEY = '{_body(keys / 'revora_api_svc.pub')}';" in sql
    assert f"ALTER USER REVORA_API_DEV_SVC SET RSA_PUBLIC_KEY = '{_body(keys / 'revora_api_dev_svc.pub')}';" in sql
    assert "<PASTE_" not in sql and "-----BEGIN" not in sql  # no placeholder, no PEM block of any kind
    assert (tmp_path / "clipboard").read_text() == sql
    assert _mode(tmp_path / "out/010.sql") == 0o600

    env = (tmp_path / "backend.env").read_text()
    assert _mode(tmp_path / "backend.env") == 0o600
    assert "REVORA_SNOWFLAKE_ACCOUNT=ORG-ACCT" in env and "REVORA_SNOWFLAKE_ROLE=REVORA_API_READER" in env
    assert "REVORA_SNOWFLAKE_USER=REVORA_API_DEV_SVC" in env and str(dev) in env
    dev_pass = next(line.split("=", 1)[1] for line in env.splitlines() if "PASSPHRASE=" in line)
    prod_pass = (keys / "revora_api_svc.passphrase").read_text().strip()
    assert _mode(keys / "revora_api_svc.passphrase") == 0o600
    assert len(dev_pass) >= 20 and len(prod_pass) >= 20 and dev_pass != prod_pass
    for secret in (dev_pass, prod_pass):
        assert secret not in res.stdout + res.stderr and secret not in sql
    assert prod_pass not in env  # the production secret never reaches the development env
    assert _opens(dev, dev_pass) and _opens(prod, prod_pass)
    assert not _opens(prod, dev_pass)
    assert res.stdout.count("fingerprint SHA256:") == 2


def test_production_passphrase_goes_to_the_keychain_on_stdin_not_argv(tmp_path):
    res = _run(tmp_path, keychain=True)
    assert res.returncode == 0, res.stderr
    assert not (tmp_path / "keys/revora_api_svc.passphrase").exists()
    assert (tmp_path / "security.argv").read_text().split() == ["-i"]
    command = (tmp_path / "security.stdin").read_text().split()
    assert command[:6] == ["add-generic-password", "-U", "-a", "revora-api-svc", "-s", "revora-snowflake-key"]
    assert command[6] == "-w" and _opens(tmp_path / "keys/revora_api_svc.p8", command[7])
    assert "macOS Keychain" in res.stdout and command[7] not in res.stdout


def test_never_overwrites_an_existing_key(tmp_path):
    assert _run(tmp_path).returncode == 0
    before = {k: (tmp_path / "keys" / k).read_bytes() for k in ("revora_api_svc.p8", "revora_api_dev_svc.p8")}
    res = _run(tmp_path)
    assert res.returncode == 3 and "refusing" in res.stderr
    assert {k: (tmp_path / "keys" / k).read_bytes() for k in before} == before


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
