"""The optional append-only proposal log: write-ahead, hash-chained, verified on load."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from revora_api.ossie.proposals import GENESIS, ProposalLogCorrupt, ProposalStore

VALID = {"status": "pass", "error_count": 0, "warning_count": 0, "findings": []}


def add(store: ProposalStore, parent: str, text: str, parent_text: str = "base: 1\n", generation: int = 1):
    return store.add(
        root_model_id="git:semantic/m.yaml",
        parent_id=parent,
        parent_text=parent_text,
        text=text,
        author="alice",
        message="edit",
        validation=VALID,
        generation=generation,
    )


@pytest.fixture
def log(tmp_path: Path) -> Path:
    return tmp_path / "state" / "proposals.jsonl"


def seeded(log: Path) -> tuple[str, str]:
    s = ProposalStore(log_path=log)
    p1, _ = add(s, "git:semantic/m.yaml", "v: 1\n")
    p2, _ = add(s, p1.id, "v: 2\n", parent_text="v: 1\n", generation=2)
    return p1.id, p2.id


def test_proposals_survive_a_restart_with_lineage_intact(log: Path) -> None:
    p1, p2 = seeded(log)
    again = ProposalStore(log_path=log)
    assert [p.id for p in again.history()] == [p1, p2]
    assert again.get(p2).parent_id == p1 and again.get(p2).generation == 2
    assert again.get(p1).validation == VALID


def test_records_are_chained_from_genesis(log: Path) -> None:
    seeded(log)
    lines = log.read_text().splitlines()
    assert json.loads(lines[0])["prev_record_sha256"] == GENESIS
    assert json.loads(lines[1])["prev_record_sha256"] != GENESIS


def test_identical_resubmission_is_not_appended_twice(log: Path) -> None:
    s = ProposalStore(log_path=log)
    add(s, "git:semantic/m.yaml", "v: 1\n")
    _, created = add(s, "git:semantic/m.yaml", "v: 1\n")
    assert not created and len(log.read_text().splitlines()) == 1


def test_appends_after_a_restart_continue_the_chain(log: Path) -> None:
    p1, p2 = seeded(log)
    s = ProposalStore(log_path=log)
    add(s, p2, "v: 3\n", parent_text="v: 2\n", generation=3)
    assert len(ProposalStore(log_path=log).history()) == 3


@pytest.mark.parametrize(
    ("tamper", "reason"),
    [
        (lambda ls: [ls[0].replace('"v: 1\\n"', '"v: 9\\n"'), ls[1]], "line 1"),
        (lambda ls: [ls[1]], "hash chain"),
        (lambda ls: [ls[1], ls[0]], "hash chain"),
        (lambda ls: [ls[0], ls[1].replace('"author":"alice"', '"author":"mallory"')], "record checksum"),
        (lambda ls: [ls[0], "{not json"], "not a valid record"),
    ],
    ids=["edited-text", "deleted-record", "reordered", "edited-author", "garbage"],
)
def test_a_tampered_log_refuses_to_load(log: Path, tamper, reason: str) -> None:
    seeded(log)
    log.write_text("\n".join(tamper(log.read_text().splitlines())) + "\n")
    with pytest.raises(ProposalLogCorrupt, match=reason):
        ProposalStore(log_path=log)


def test_edited_last_record_text_is_caught(log: Path) -> None:
    seeded(log)
    lines = log.read_text().splitlines()
    lines[1] = lines[1].replace('"v: 2\\n"', '"v: 7\\n"')
    log.write_text("\n".join(lines) + "\n")
    with pytest.raises(ProposalLogCorrupt, match="record checksum"):
        ProposalStore(log_path=log)


def test_a_log_larger_than_the_capacity_is_refused(log: Path) -> None:
    seeded(log)
    with pytest.raises(ProposalLogCorrupt, match="REVORA_MAX_PROPOSALS"):
        ProposalStore(max_items=1, log_path=log)


def test_missing_log_starts_empty_and_memory_store_writes_nothing(tmp_path: Path) -> None:
    assert len(ProposalStore(log_path=tmp_path / "absent.jsonl")) == 0
    mem = ProposalStore()
    add(mem, "git:semantic/m.yaml", "v: 1\n")
    assert not mem.persistent and list(tmp_path.iterdir()) == []
