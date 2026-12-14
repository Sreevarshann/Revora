"""Policy for the GitHub Actions workflows (Mission 7). Reads the YAML; runs nothing.

Fails if a change weakens the supply-chain or token posture: unpinned actions, write tokens,
privileged triggers, untrusted event data interpolated into shell, missing timeouts, persisted
checkout credentials, or a downloaded binary without a pinned digest."""

from __future__ import annotations

import re
from pathlib import Path

import pytest
import yaml

WORKFLOWS = sorted((Path(__file__).resolve().parents[2] / ".github/workflows").glob("*.y*ml"))
PINNED = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_./-]+@[0-9a-f]{40}$")
# Event fields an outside contributor controls (GitHub's script-injection guidance).
UNTRUSTED = re.compile(r"\$\{\{\s*github\.(event\.|head_ref)", re.I)


def load(path: Path) -> dict:
    doc = yaml.safe_load(path.read_text(encoding="utf-8"))
    doc["on"] = doc.pop(True, doc.get("on"))  # YAML 1.1 reads the key `on` as True
    return doc


def steps(doc: dict):
    for name, job in doc["jobs"].items():
        for step in job.get("steps", []):
            yield name, job, step


def test_there_are_workflows_to_check():
    assert WORKFLOWS


@pytest.mark.parametrize("path", WORKFLOWS, ids=lambda p: p.name)
def test_every_action_is_pinned_to_a_full_commit_sha_with_a_version_comment(path):
    text = path.read_text(encoding="utf-8")
    for line in text.splitlines():
        m = re.match(r"\s*-?\s*uses:\s*(\S+)(.*)$", line)
        if m:
            assert PINNED.match(m.group(1)), line
            assert re.search(r"#\s*v\d", m.group(2)), f"no version comment: {line}"


@pytest.mark.parametrize("path", WORKFLOWS, ids=lambda p: p.name)
def test_tokens_are_read_only_and_triggers_unprivileged(path):
    doc = load(path)
    assert doc.get("permissions") == {"contents": "read"}
    for name, job in doc["jobs"].items():
        perms = job.get("permissions", {})
        assert all(v in ("read", "none") for v in (perms.values() if isinstance(perms, dict) else [perms])), name
    triggers = doc["on"] if isinstance(doc["on"], (dict, list)) else [doc["on"]]
    assert not {"pull_request_target", "workflow_run"} & set(triggers)


@pytest.mark.parametrize("path", WORKFLOWS, ids=lambda p: p.name)
def test_no_untrusted_event_data_is_interpolated_into_shell(path):
    for name, _job, step in steps(load(path)):
        assert not UNTRUSTED.search(str(step.get("run", ""))), (name, step.get("name"))


@pytest.mark.parametrize("path", WORKFLOWS, ids=lambda p: p.name)
def test_jobs_have_timeouts_and_checkouts_drop_credentials(path):
    doc = load(path)
    for name, job in doc["jobs"].items():
        assert isinstance(job.get("timeout-minutes"), int), name
    for name, _job, step in steps(doc):
        if str(step.get("uses", "")).startswith("actions/checkout@"):
            assert step.get("with", {}).get("persist-credentials") is False, name


@pytest.mark.parametrize("path", WORKFLOWS, ids=lambda p: p.name)
def test_downloaded_binaries_are_checked_against_a_pinned_digest(path):
    doc = load(path)
    for name, job in doc["jobs"].items():
        env = {**doc.get("env", {}), **job.get("env", {})}
        for step in job.get("steps", []):
            run = str(step.get("run", ""))
            if re.search(r"\bcurl\b|\bwget\b", run):
                assert "sha256sum --check" in run, (name, step.get("name"))
                assert "checksums.txt" not in run, "a checksum file from the same origin is not a pin"
                pins = [v for v in {**env, **step.get("env", {})}.values() if re.fullmatch(r"[0-9a-f]{64}", str(v))]
                assert pins, (name, step.get("name"))


@pytest.mark.parametrize("path", WORKFLOWS, ids=lambda p: p.name)
def test_ci_uses_no_repository_secrets(path):
    # CI runs on fixtures only; any secret reference would be a new trust decision.
    assert "secrets." not in path.read_text(encoding="utf-8")
