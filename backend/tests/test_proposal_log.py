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


# ---------------------------------------------------------------- interrupted and failed writes
import os  # noqa: E402
import stat  # noqa: E402
import threading  # noqa: E402

from revora_api.ossie import proposals as proposals_module  # noqa: E402
from revora_api.ossie.proposals import ProposalLogConflict, ProposalStorageFailed  # noqa: E402


def test_a_torn_final_line_is_set_aside_and_the_log_recovers(log: Path) -> None:
    p1, p2 = seeded(log)
    whole = log.read_bytes()
    log.write_bytes(whole + b'{"id":"prop_00000000000000ff","text":"half a rec')  # crash mid-append
    s = ProposalStore(log_path=log)
    assert [p.id for p in s.history()] == [p1, p2]
    assert s.recovered_torn_bytes > 0 and log.read_bytes() == whole
    sidecars = list(log.parent.glob("proposals.jsonl.torn-*"))
    assert len(sidecars) == 1 and sidecars[0].read_bytes().startswith(b'{"id":"prop_00000000000000ff"')
    add(s, p2, "v: 3\n", parent_text="v: 2\n", generation=3)
    assert len(ProposalStore(log_path=log).history()) == 3


def test_a_complete_last_record_missing_its_newline_is_kept(log: Path) -> None:
    p1, p2 = seeded(log)
    log.write_bytes(log.read_bytes().rstrip(b"\n"))
    s = ProposalStore(log_path=log)
    assert [p.id for p in s.history()] == [p1, p2] and s.recovered_torn_bytes == 0
    assert log.read_bytes().endswith(b"\n")
    add(s, p2, "v: 3\n", parent_text="v: 2\n", generation=3)
    assert len(ProposalStore(log_path=log).history()) == 3


def test_an_edited_last_record_missing_its_newline_is_still_tamper(log: Path) -> None:
    # Torn-tail recovery must not become a way to slip an edited record past verification.
    seeded(log)
    data = log.read_bytes().rstrip(b"\n").replace(b'"author":"alice"', b'"author":"mallory"')
    log.write_bytes(data)
    with pytest.raises(ProposalLogCorrupt):
        ProposalStore(log_path=log)
    assert not list(log.parent.glob("proposals.jsonl.torn-*"))


def _half_then_fail(fd: int, data) -> int:
    os.write(fd, bytes(data[: len(data) // 2]))
    raise OSError(28, "No space left on device")


@pytest.mark.parametrize("failure", ["write", "fsync"])
def test_a_failed_append_is_rolled_back_and_nothing_is_acknowledged(
    log: Path, monkeypatch: pytest.MonkeyPatch, failure: str
) -> None:
    p1, p2 = seeded(log)
    before = log.read_bytes()
    s = ProposalStore(log_path=log)
    if failure == "write":
        monkeypatch.setattr(proposals_module, "_write", _half_then_fail)
    else:
        calls: list[int] = []

        def fsync_fails_once(fd: int) -> None:
            calls.append(fd)
            if len(calls) == 1:
                raise OSError(5, "I/O error")
            os.fsync(fd)

        monkeypatch.setattr(proposals_module, "_fsync", fsync_fails_once)
    with pytest.raises(ProposalStorageFailed):
        add(s, p2, "v: 3\n", parent_text="v: 2\n", generation=3)
    assert log.read_bytes() == before and len(s) == 2
    monkeypatch.undo()
    p3, created = add(s, p2, "v: 3\n", parent_text="v: 2\n", generation=3)
    assert created
    assert [p.id for p in ProposalStore(log_path=log).history()] == [p1, p2, p3.id]


def test_an_append_that_cannot_be_rolled_back_stops_writes_until_restart(
    log: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    p1, p2 = seeded(log)
    s = ProposalStore(log_path=log)
    monkeypatch.setattr(proposals_module, "_write", _half_then_fail)
    monkeypatch.setattr(proposals_module, "_ftruncate", lambda fd, n: (_ for _ in ()).throw(OSError(5, "I/O")))
    with pytest.raises(ProposalStorageFailed):
        add(s, p2, "v: 3\n", parent_text="v: 2\n", generation=3)
    monkeypatch.undo()
    with pytest.raises(ProposalStorageFailed, match="restart"):
        add(s, p2, "v: 4\n", parent_text="v: 2\n", generation=3)
    restarted = ProposalStore(log_path=log)  # recovers the torn half-record
    assert [p.id for p in restarted.history()] == [p1, p2] and restarted.recovered_torn_bytes > 0
    add(restarted, p2, "v: 4\n", parent_text="v: 2\n", generation=3)
    assert len(ProposalStore(log_path=log).history()) == 3


@pytest.mark.parametrize("change", ["appended", "truncated"])
def test_a_log_changed_by_another_writer_is_not_appended_to(log: Path, change: str) -> None:
    p1, p2 = seeded(log)
    s = ProposalStore(log_path=log)
    if change == "appended":
        other = ProposalStore(log_path=log)
        add(other, p1, "v: other\n", parent_text="v: 1\n", generation=2)
    else:
        log.write_bytes(log.read_bytes().splitlines(keepends=True)[0])
    after_change = log.read_bytes()
    with pytest.raises(ProposalLogConflict):
        add(s, p2, "v: 3\n", parent_text="v: 2\n", generation=3)
    assert log.read_bytes() == after_change and len(s) == 2


def test_concurrent_adds_in_one_process_keep_one_valid_chain(log: Path) -> None:
    s = ProposalStore(log_path=log)
    errors: list[BaseException] = []

    def worker(i: int) -> None:
        try:
            add(s, "git:semantic/m.yaml", f"v: {i}\n")
        except BaseException as exc:  # noqa: BLE001 - surfaced by the assertion below
            errors.append(exc)

    threads = [threading.Thread(target=worker, args=(i,)) for i in range(24)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert errors == [] and len(s) == 24
    assert len(ProposalStore(log_path=log).history()) == 24


def test_a_new_log_is_readable_only_by_its_owner(log: Path) -> None:
    seeded(log)
    assert stat.S_IMODE(log.stat().st_mode) == 0o600
