"""Contract every proposal repository must meet (see `ProposalRepository`).

Run against each implementation that exists today: process memory, and memory plus the local
log. A future production backend adds a factory here and must pass the same tests."""

from __future__ import annotations

import dataclasses
import threading
from collections.abc import Callable
from pathlib import Path

import pytest
from fake_postgrest import FakePostgrest

from revora_api.errors import NotFound
from revora_api.ossie.proposals import ProposalRepository, ProposalStore, ProposalStoreFull

VALID = {"status": "pass", "error_count": 0, "warning_count": 0, "findings": []}
ROOT = "git:semantic/m.yaml"


@dataclasses.dataclass
class Backend:
    name: str
    make: Callable[[int], ProposalRepository]
    durable: bool


@pytest.fixture(params=["memory", "local-log", "supabase"])
def backend(request: pytest.FixtureRequest, tmp_path: Path) -> Backend:
    if request.param == "memory":
        return Backend("memory", lambda cap: ProposalStore(max_items=cap), durable=False)
    if request.param == "supabase":
        from revora_api.ossie.proposals_supabase import SupabaseProposalStore

        db = FakePostgrest()  # one database shared by every instance, so a restart keeps rows
        return Backend(
            "supabase",
            lambda cap: SupabaseProposalStore(
                "https://ref.supabase.co", db.key, max_items=cap, transport=db.transport()
            ),
            durable=True,
        )
    path = tmp_path / "p.jsonl"
    return Backend("local-log", lambda cap: ProposalStore(max_items=cap, log_path=path), durable=True)


def add(repo: ProposalRepository, text: str, parent: str = ROOT, root: str = ROOT, generation: int = 1):
    return repo.add(
        root_model_id=root,
        parent_id=parent,
        parent_text="base\n",
        text=text,
        author="alice",
        message="m",
        validation=VALID,
        generation=generation,
        auth_token="alice:semantic_model_editor",  # ignored by stores without row-level security
    )


def test_conforms_to_the_protocol(backend: Backend) -> None:
    repo: ProposalRepository = backend.make(10)
    assert repo.persistent is backend.durable and len(repo) == 0


def test_add_then_get_returns_the_same_immutable_proposal(backend: Backend) -> None:
    repo = backend.make(10)
    p, created = add(repo, "v: 1\n")
    assert created and repo.get(p.id) == p and len(repo) == 1
    with pytest.raises(dataclasses.FrozenInstanceError):
        p.text = "changed"  # type: ignore[misc]


def test_add_is_idempotent_on_parent_and_text(backend: Backend) -> None:
    repo = backend.make(10)
    p, _ = add(repo, "v: 1\n")
    again, created = add(repo, "v: 1\n")
    assert not created and again.id == p.id and len(repo) == 1
    sibling, created = add(repo, "v: 1\n", parent="git:semantic/other.yaml")
    assert created and sibling.id != p.id  # same text on another parent is a different proposal


def test_a_full_repository_refuses_instead_of_evicting(backend: Backend) -> None:
    repo = backend.make(2)
    first, _ = add(repo, "v: 1\n")
    add(repo, "v: 2\n")
    with pytest.raises(ProposalStoreFull):
        add(repo, "v: 3\n")
    assert len(repo) == 2 and repo.get(first.id) == first
    assert add(repo, "v: 1\n")[1] is False  # an existing proposal is still returned when full


@pytest.mark.parametrize("bad", ["prop_0000000000000000", "prop_xyz", "../etc/passwd", "", "PROP_0123456789abcdef"])
def test_unknown_or_malformed_ids_are_not_found(backend: Backend, bad: str) -> None:
    repo = backend.make(10)
    add(repo, "v: 1\n")
    with pytest.raises(NotFound):
        repo.get(bad)


def test_history_is_ordered_filtered_and_a_copy(backend: Backend) -> None:
    repo = backend.make(10)
    a, _ = add(repo, "v: 1\n")
    b, _ = add(repo, "v: 2\n", parent=a.id, generation=2)
    other, _ = add(repo, "v: x\n", parent="git:semantic/o.yaml", root="git:semantic/o.yaml")
    assert [p.id for p in repo.history(ROOT)] == [a.id, b.id]
    assert [p.id for p in repo.history()] == sorted([a.id, b.id, other.id], key=lambda i: (repo.get(i).created_at, i))
    repo.history().clear()
    assert len(repo) == 3


def test_concurrent_adds_lose_nothing_and_duplicate_nothing(backend: Backend) -> None:
    repo = backend.make(100)
    texts = [f"v: {i % 10}\n" for i in range(40)]  # 10 distinct texts, each submitted 4 times
    errors: list[BaseException] = []

    def worker(t: str) -> None:
        try:
            add(repo, t)
        except BaseException as exc:  # noqa: BLE001 - asserted below
            errors.append(exc)

    threads = [threading.Thread(target=worker, args=(t,)) for t in texts]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert errors == [] and len(repo) == 10


def test_restart_keeps_proposals_only_when_durable(backend: Backend) -> None:
    repo = backend.make(10)
    p, _ = add(repo, "v: 1\n")
    restarted = backend.make(10)
    if backend.durable:
        assert restarted.get(p.id) == p
    else:
        assert len(restarted) == 0
