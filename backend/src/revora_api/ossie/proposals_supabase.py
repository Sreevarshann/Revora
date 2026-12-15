"""Durable proposal and review storage in Supabase Postgres, through PostgREST.

Writes carry the caller's own Supabase access token, so Postgres row-level security decides
what is allowed (`supabase/migrations/0001_revora_core.sql`):
- anyone may read proposals and reviews (the public demo is read-only);
- only a semantic_model_editor or administrator may insert a proposal, and only as themselves;
- only an administrator may review, never their own proposal;
- nothing can be updated or deleted: there are no UPDATE or DELETE policies.

The backend holds only the publishable key, which is public by design. No service-role or
secret key exists anywhere in Revora. The proposal-count bound (`max_items`) is checked before
an insert, so concurrent inserts can overshoot it by a few rows; the database constraints, not
this count, are what keep the data consistent.
"""

from __future__ import annotations

import logging
import secrets
from datetime import datetime
from typing import Any

import httpx

from ..auth.authenticators import Forbidden, Unauthenticated
from ..errors import NotFound
from ..logging_setup import log
from .proposals import PROPOSAL_ID, Proposal, ProposalStorageFailed, ProposalStoreFull, Review, sha256

logger = logging.getLogger("revora.proposals")

PROPOSAL_COLUMNS = (
    "id,root_model_id,parent_id,parent_sha256,sha256,yaml_text,author_id,message,generation,validation,created_at"
)
REVIEW_COLUMNS = "proposal_id,decision,comment,reviewer_id,created_at"


def _proposal(row: dict[str, Any]) -> Proposal:
    return Proposal(
        id=row["id"],
        root_model_id=row["root_model_id"],
        parent_id=row["parent_id"],
        parent_sha256=row["parent_sha256"],
        sha256=row["sha256"],
        text=row["yaml_text"],
        author=str(row["author_id"]),
        message=row["message"],
        created_at=datetime.fromisoformat(row["created_at"]),
        generation=int(row["generation"]),
        validation=row["validation"],
    )


def _review(row: dict[str, Any]) -> Review:
    return Review(
        proposal_id=row["proposal_id"],
        decision=row["decision"],
        comment=row["comment"],
        reviewer=str(row["reviewer_id"]),
        created_at=datetime.fromisoformat(row["created_at"]),
    )


class SupabaseProposalStore:
    def __init__(
        self,
        url: str,
        publishable_key: str,
        max_items: int = 500,
        transport: httpx.BaseTransport | None = None,
        timeout_seconds: float = 5.0,
    ) -> None:
        self.max_items = max_items
        self._key = publishable_key
        self._http = httpx.Client(
            base_url=url.rstrip("/") + "/rest/v1/",
            timeout=timeout_seconds,
            transport=transport,
            follow_redirects=False,
        )

    @property
    def persistent(self) -> bool:
        return True

    # ------------------------------------------------------------------ plumbing
    def _headers(self, auth_token: str | None, **extra: str) -> dict[str, str]:
        h = {"apikey": self._key, "Accept": "application/json", **extra}
        if auth_token:
            h["Authorization"] = f"Bearer {auth_token}"
        return h

    def _send(self, method: str, path: str, *, auth_token: str | None = None, **kw: Any) -> httpx.Response:
        headers = self._headers(auth_token, **kw.pop("headers", {}))
        try:
            res = self._http.request(method, path, headers=headers, **kw)
        except httpx.HTTPError as exc:
            log(logger, logging.WARNING, "supabase_unreachable", error=type(exc).__name__)
            raise ProposalStorageFailed("Proposal storage is unavailable. Nothing was stored; retry later.") from exc
        if res.status_code in (401, 403) or (res.status_code >= 400 and self._code(res) == "42501"):
            # RLS refused the row, or the token was not accepted by the database.
            log(logger, logging.INFO, "supabase_denied", status=res.status_code, code=self._code(res))
            if res.status_code == 401:
                raise Unauthenticated("Your session is not accepted by proposal storage. Sign in again.")
            raise Forbidden("Proposal storage refused this action for your role.")
        return res

    @staticmethod
    def _code(res: httpx.Response) -> str | None:
        try:
            body = res.json()
        except ValueError:
            return None
        return body.get("code") if isinstance(body, dict) else None

    def _ok(self, res: httpx.Response, action: str) -> Any:
        if res.status_code >= 400:
            log(logger, logging.WARNING, "supabase_error", action=action, status=res.status_code, code=self._code(res))
            raise ProposalStorageFailed("Proposal storage failed. Nothing was stored; retry later.")
        return res.json() if res.content else None

    def _find(self, parent_id: str, digest: str) -> Proposal | None:
        rows = self._ok(
            self._send(
                "GET",
                "proposals",
                params={"select": PROPOSAL_COLUMNS, "parent_id": f"eq.{parent_id}", "sha256": f"eq.{digest}"},
            ),
            "find",
        )
        return _proposal(rows[0]) if rows else None

    # ------------------------------------------------------------------ repository
    def add(
        self,
        *,
        root_model_id: str,
        parent_id: str,
        parent_text: str,
        text: str,
        author: str,
        message: str,
        validation: dict[str, Any],
        generation: int,
        auth_token: str | None = None,
    ) -> tuple[Proposal, bool]:
        digest = sha256(text)
        existing = self._find(parent_id, digest)
        if existing is not None:
            return existing, False
        if len(self) >= self.max_items:
            raise ProposalStoreFull(
                "The proposal store is full. Proposals are immutable and are never evicted silently.",
                details={"max_items": self.max_items},
            )
        row = {
            "id": "prop_" + secrets.token_hex(8),
            "root_model_id": root_model_id,
            "parent_id": parent_id,
            "parent_sha256": sha256(parent_text),
            "sha256": digest,
            "yaml_text": text,
            "author_id": author,
            "message": message,
            "generation": generation,
            "validation": validation,
        }
        res = self._send(
            "POST",
            "proposals",
            auth_token=auth_token,
            params={"select": PROPOSAL_COLUMNS},
            headers={"Prefer": "return=representation", "Content-Type": "application/json"},
            json=row,
        )
        if res.status_code == 409 and self._code(res) == "23505":
            # A concurrent identical submission won the unique (parent_id, sha256) constraint.
            found = self._find(parent_id, digest)
            if found is not None:
                return found, False
        rows = self._ok(res, "insert")
        return _proposal(rows[0]), True

    def get(self, proposal_id: str) -> Proposal:
        if not PROPOSAL_ID.match(proposal_id):
            raise NotFound("Proposal not found.", details={"id": proposal_id})
        rows = self._ok(
            self._send("GET", "proposals", params={"select": PROPOSAL_COLUMNS, "id": f"eq.{proposal_id}"}), "get"
        )
        if not rows:
            raise NotFound("Proposal not found.", details={"id": proposal_id})
        return _proposal(rows[0])

    def history(self, root_model_id: str | None = None) -> list[Proposal]:
        params = {"select": PROPOSAL_COLUMNS, "order": "created_at.asc,id.asc", "limit": str(self.max_items)}
        if root_model_id is not None:
            params["root_model_id"] = f"eq.{root_model_id}"
        return [_proposal(r) for r in self._ok(self._send("GET", "proposals", params=params), "history")]

    def add_review(
        self, *, proposal_id: str, decision: str, comment: str, reviewer: str, auth_token: str | None = None
    ) -> Review:
        self.get(proposal_id)
        res = self._send(
            "POST",
            "proposal_reviews",
            auth_token=auth_token,
            params={"select": REVIEW_COLUMNS},
            headers={"Prefer": "return=representation", "Content-Type": "application/json"},
            json={"proposal_id": proposal_id, "decision": decision, "comment": comment, "reviewer_id": reviewer},
        )
        return _review(self._ok(res, "review")[0])

    def reviews(self, proposal_id: str) -> list[Review]:
        self.get(proposal_id)
        params = {"select": REVIEW_COLUMNS, "proposal_id": f"eq.{proposal_id}", "order": "created_at.asc"}
        return [_review(r) for r in self._ok(self._send("GET", "proposal_reviews", params=params), "reviews")]

    def __len__(self) -> int:
        res = self._send("GET", "proposals", params={"select": "id", "limit": "1"}, headers={"Prefer": "count=exact"})
        self._ok(res, "count")
        total = res.headers.get("content-range", "*/0").rsplit("/", 1)[-1]
        return int(total) if total.isdigit() else 0
