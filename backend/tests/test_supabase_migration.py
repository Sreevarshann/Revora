"""Static safety checks on supabase/migrations/*.sql. These prove what the SQL text says; the
migration has not been run against a Supabase project by these tests."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SQL = (ROOT / "supabase/migrations/0001_revora_core.sql").read_text(encoding="utf-8")
CODE = "\n".join(line.split("--", 1)[0] for line in SQL.splitlines()).lower()
TABLES = re.findall(r"create table if not exists public\.(\w+)", CODE)


def test_every_table_has_row_level_security_and_revoked_defaults() -> None:
    assert set(TABLES) == {"user_roles", "proposals", "proposal_reviews", "user_preferences"}
    for t in TABLES:
        assert f"alter table public.{t} enable row level security;" in CODE, t
        assert f"revoke all on table public.{t} from anon, authenticated, public;" in CODE, t


def test_proposals_and_reviews_are_append_only() -> None:
    for t in ("proposals", "proposal_reviews"):
        assert not re.search(rf"on public\.{t}\s+for (update|delete|all)", CODE), t
        grants = re.findall(rf"grant ([^;]+?) on table public\.{t} to", CODE)
        assert grants and not any(("update" in g or "delete" in g or "all" in g) for g in grants), (t, grants)


def test_inserts_are_bound_to_the_callers_own_identity() -> None:
    assert "author_id = (select auth.uid())" in CODE
    assert "reviewer_id = (select auth.uid())" in CODE
    assert "p.author_id = (select auth.uid())" in CODE  # no self-review


def test_roles_come_only_from_the_server_controlled_table_via_the_hook() -> None:
    assert "user_metadata" not in CODE and "raw_user_meta_data" not in CODE
    assert re.search(r"grant select on table public\.user_roles to supabase_auth_admin;", CODE)
    assert not re.search(r"grant [^;]+ on table public\.user_roles to (anon|authenticated)", CODE)
    assert "revoke execute on function public.revora_access_token_hook(jsonb) from authenticated, anon, public;" in CODE
    assert "auth.jwt() -> 'revora_roles'" in CODE


def test_functions_pin_an_empty_search_path() -> None:
    bodies = re.findall(r"create or replace function public\.(\w+)\(.*?\$\$;", CODE, re.S)
    assert set(bodies) == {"revora_access_token_hook", "revora_has_role"}
    for fn in re.findall(r"create or replace function public\.\w+\(.*?as \$\$", CODE, re.S):
        assert "set search_path = ''" in fn


@pytest.mark.parametrize("word", ["service_role", "security definer", "drop table", "truncate", "disable row level"])
def test_no_privileged_or_destructive_statements(word: str) -> None:
    assert word not in CODE
