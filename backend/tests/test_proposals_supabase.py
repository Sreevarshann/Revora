"""SupabaseProposalStore against the fake PostgREST (tests/fake_postgrest.py)."""

from __future__ import annotations

import pytest
from fake_postgrest import FakePostgrest

from revora_api.auth.authenticators import Forbidden, Unauthenticated
from revora_api.ossie.proposals import ProposalStorageFailed
from revora_api.ossie.proposals_supabase import SupabaseProposalStore

VALID = {"status": "pass", "error_count": 0, "warning_count": 0, "findings": []}


def store(fake: FakePostgrest, cap: int = 10) -> SupabaseProposalStore:
    return SupabaseProposalStore("https://ref.supabase.co", fake.key, max_items=cap, transport=fake.transport())


def add(s: SupabaseProposalStore, text: str, token: str | None, author: str = "u1"):
    return s.add(
        root_model_id="git:m",
        parent_id="git:m",
        parent_text="base\n",
        text=text,
        author=author,
        message="m",
        validation=VALID,
        generation=1,
        auth_token=token,
    )


def test_writes_carry_the_callers_token_and_reads_only_the_publishable_key() -> None:
    fake = FakePostgrest()
    s = store(fake)
    p, created = add(s, "v: 1\n", "u1:semantic_model_editor")
    assert created and s.get(p.id).text == "v: 1\n"
    insert = next(r for r in fake.requests if r.method == "POST")
    assert insert.headers["authorization"] == "Bearer u1:semantic_model_editor"
    assert insert.headers["apikey"] == fake.key and insert.url.path == "/rest/v1/proposals"
    reads = [r for r in fake.requests if r.method == "GET"]
    assert reads and all("authorization" not in r.headers for r in reads)


def test_row_level_security_refusals_surface_as_auth_errors() -> None:
    fake = FakePostgrest()
    s = store(fake)
    with pytest.raises(Unauthenticated):
        add(s, "v: 1\n", None)
    with pytest.raises(Forbidden):
        add(s, "v: 1\n", "u1:viewer")
    with pytest.raises(Forbidden):  # an editor cannot insert as somebody else
        add(s, "v: 1\n", "u1:semantic_model_editor", author="u2")
    assert len(s) == 0


def test_reviews_follow_the_database_policies() -> None:
    fake = FakePostgrest()
    s = store(fake)
    p, _ = add(s, "v: 1\n", "u1:administrator")
    with pytest.raises(Forbidden):  # the author, even an administrator, cannot review their own proposal
        s.add_review(proposal_id=p.id, decision="approved", comment="", reviewer="u1", auth_token="u1:administrator")
    r = s.add_review(proposal_id=p.id, decision="approved", comment="ok", reviewer="u2", auth_token="u2:administrator")
    assert r.decision == "approved" and [x.reviewer for x in s.reviews(p.id)] == ["u2"]


def test_an_unreachable_store_fails_closed_without_storing() -> None:
    fake = FakePostgrest()
    s = store(fake)
    fake.down = True
    with pytest.raises(ProposalStorageFailed):
        add(s, "v: 1\n", "u1:semantic_model_editor")
    fake.down = False
    assert len(s) == 0


def test_the_store_never_follows_redirects_or_holds_a_secret_key() -> None:
    s = store(FakePostgrest())
    assert s._http.follow_redirects is False
    assert s._key.startswith("sb_publishable_")
