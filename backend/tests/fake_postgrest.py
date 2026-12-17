"""An in-process stand-in for Supabase PostgREST, for SupabaseProposalStore tests.

It emulates only what Revora's migration defines: the unique (parent_id, sha256) constraint,
eq filters, ordering, limit, exact counts, and the row-level-security policies (public read;
editor/admin insert as themselves; admin review, never of one's own proposal; no update or
delete). For user_preferences it applies the migration's own column grants, read from the SQL: a
statement that would update a column outside the UPDATE grant is refused with 42501, as Postgres
refuses INSERT ... ON CONFLICT DO UPDATE SET user_id; and each user sees and changes only their own
row. Tokens are "<uid>:<role>" strings standing in for verified Supabase JWTs. It proves the
client's request shapes and error handling, not Supabase itself."""

from __future__ import annotations

import json
import re
import threading
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import parse_qsl

import httpx

EDIT_ROLES = {"semantic_model_editor", "administrator"}
MIGRATION = Path(__file__).resolve().parents[2] / "supabase/migrations/0001_revora_core.sql"


def preference_update_columns() -> frozenset[str]:
    """The columns `authenticated` may UPDATE on user_preferences, as the migration grants them."""
    sql = MIGRATION.read_text(encoding="utf-8").lower()
    m = re.search(r"grant [^;]*?update \(([^)]*)\) on table public\.user_preferences to authenticated;", sql)
    assert m, "the migration no longer grants a column-scoped UPDATE on user_preferences"
    return frozenset(c.strip() for c in m.group(1).split(","))


class FakePostgrest:
    def __init__(self, key: str = "sb_publishable_test") -> None:
        self.key = key
        self.tables: dict[str, list[dict]] = {"proposals": [], "proposal_reviews": [], "user_preferences": []}
        self.pref_update_columns = preference_update_columns()
        self.lock = threading.Lock()
        self.requests: list[httpx.Request] = []
        self.down = False

    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self.handle)

    def _who(self, req: httpx.Request) -> tuple[str | None, str | None]:
        auth = req.headers.get("authorization", "")
        if not auth.startswith("Bearer "):
            return None, None
        uid, _, role = auth[7:].partition(":")
        return uid, role

    @staticmethod
    def _err(status: int, code: str) -> httpx.Response:
        return httpx.Response(status, json={"code": code, "message": "fake"})

    def handle(self, req: httpx.Request) -> httpx.Response:
        self.requests.append(req)
        if self.down:
            raise httpx.ConnectError("down")
        if req.headers.get("apikey") != self.key:
            return self._err(401, "PGRST301")
        table = req.url.path.rsplit("/", 1)[-1]
        if table not in self.tables:
            return self._err(404, "PGRST205")
        params = dict(parse_qsl(req.url.query.decode()))
        if table == "user_preferences":
            return self._preferences(req, params)
        if req.method == "GET":
            return self._select(table, params, req)
        if req.method == "POST":
            return self._insert(table, json.loads(req.content), req)
        return self._err(405, "PGRST105")  # no UPDATE or DELETE exists

    def _preferences(self, req: httpx.Request, params: dict[str, str]) -> httpx.Response:
        uid, _ = self._who(req)
        if uid is None:
            return self._err(401, "42501")  # anon holds no privilege on this table
        filters = {k: v[3:] for k, v in params.items() if v.startswith("eq.")}
        cols = params["select"].split(",") if "select" in params else None

        def shape(r: dict) -> dict:
            return {k: r[k] for k in cols} if cols else dict(r)

        now = datetime.now(UTC).isoformat()
        with self.lock:
            rows = self.tables["user_preferences"]
            visible = [r for r in rows if r["user_id"] == uid and all(str(r.get(k)) == v for k, v in filters.items())]
            if req.method == "GET":
                return httpx.Response(200, json=[shape(r) for r in visible])
            body = json.loads(req.content)
            if req.method == "PATCH":
                if not set(body) <= self.pref_update_columns:
                    return self._err(403, "42501")
                for r in visible:
                    r.update(body)
                return httpx.Response(200, json=[shape(r) for r in visible])
            if req.method == "POST":
                upsert = "on_conflict" in params or "merge-duplicates" in req.headers.get("prefer", "")
                if upsert and not set(body) <= self.pref_update_columns:
                    # ON CONFLICT DO UPDATE SET <every body column>: Postgres checks the UPDATE
                    # privilege on each of them for the whole statement, even with no conflict.
                    return self._err(403, "42501")
                if body.get("user_id") != uid:
                    return self._err(403, "42501")
                if any(r["user_id"] == uid for r in rows):
                    return self._err(409, "23505")
                stored = {"theme": "system", "explorer_mode": "simple", "updated_at": now} | body
                rows.append(stored)
                return httpx.Response(201, json=[shape(stored)])
        return self._err(405, "PGRST105")  # no DELETE policy exists

    def _select(self, table: str, params: dict[str, str], req: httpx.Request) -> httpx.Response:
        with self.lock:
            rows = [dict(r) for r in self.tables[table]]
        for k, v in params.items():
            if v.startswith("eq."):
                rows = [r for r in rows if str(r.get(k)) == v[3:]]
        if "order" in params:
            for spec in reversed(params["order"].split(",")):
                col, _, direction = spec.partition(".")
                rows.sort(key=lambda r, c=col: r[c], reverse=direction == "desc")
        total = len(rows)
        if "limit" in params:
            rows = rows[: int(params["limit"])]
        headers = {}
        if req.headers.get("prefer") == "count=exact":
            headers["content-range"] = f"0-{max(len(rows) - 1, 0)}/{total}"
        return httpx.Response(200, json=rows, headers=headers)

    def _insert(self, table: str, row: dict, req: httpx.Request) -> httpx.Response:
        uid, role = self._who(req)
        if uid is None:
            return self._err(401, "42501")
        now = datetime.now(UTC).isoformat()
        with self.lock:
            if table == "proposals":
                if role not in EDIT_ROLES or row["author_id"] != uid:
                    return self._err(403, "42501")
                if any(r["parent_id"] == row["parent_id"] and r["sha256"] == row["sha256"] for r in self.tables[table]):
                    return self._err(409, "23505")
                stored = row | {"created_at": now}
            else:
                author = next((p["author_id"] for p in self.tables["proposals"] if p["id"] == row["proposal_id"]), None)
                if role != "administrator" or row["reviewer_id"] != uid or author == uid:
                    return self._err(403, "42501")
                stored = row | {"created_at": now}
            self.tables[table].append(stored)
        return httpx.Response(201, json=[stored])
