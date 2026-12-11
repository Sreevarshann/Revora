"""Immutable proposed versions of Ossie models (M6).

A proposal is an edited model document that passed validation. It records:
- its parent: a library model or another proposal;
- the root library model the lineage starts from;
- a SHA-256 of the exact text;
- the authenticated subject who submitted it;
- an optional message.

There is no update or delete. A new edit is a new proposal whose parent is the previous one.

Storage is **process memory, bounded**. Proposals are lost on restart and are not shared between
workers. That is deliberate until a persistence decision is made (`docs/OSSIE_PROPOSALS.md`).
Nothing here writes to Snowflake or to Git, and there is no "apply" path.
"""

from __future__ import annotations

import hashlib
import re
import secrets
import threading
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

from ..errors import ApiError, NotFound

PROPOSAL_ID = re.compile(r"^prop_[0-9a-f]{16}$")


class ProposalStoreFull(ApiError):
    status_code = 503
    code = "PROPOSAL_STORE_FULL"


@dataclass(frozen=True)
class Proposal:
    id: str
    root_model_id: str
    parent_id: str
    parent_sha256: str
    sha256: str
    text: str
    author: str
    message: str
    created_at: datetime
    generation: int  # 1 for a proposal on a library model, parent + 1 on a proposal
    validation: dict[str, Any] = field(compare=False, hash=False)


def sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


class ProposalStore:
    def __init__(self, max_items: int = 500) -> None:
        self.max_items = max_items
        self._items: dict[str, Proposal] = {}
        self._lock = threading.Lock()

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
    ) -> tuple[Proposal, bool]:
        """Store a proposal. Returns (proposal, created). An identical submission (same parent,
        same text) returns the existing proposal instead of a duplicate."""
        digest = sha256(text)
        with self._lock:
            for p in self._items.values():
                if p.parent_id == parent_id and p.sha256 == digest:
                    return p, False
            if len(self._items) >= self.max_items:
                raise ProposalStoreFull(
                    "The proposal store is full. Proposals are immutable and are never evicted silently.",
                    details={"max_items": self.max_items},
                )
            pid = "prop_" + secrets.token_hex(8)
            p = Proposal(
                id=pid,
                root_model_id=root_model_id,
                parent_id=parent_id,
                parent_sha256=sha256(parent_text),
                sha256=digest,
                text=text,
                author=author,
                message=message,
                created_at=datetime.now(UTC),
                generation=generation,
                validation=validation,
            )
            self._items[pid] = p
            return p, True

    def get(self, proposal_id: str) -> Proposal:
        p = self._items.get(proposal_id) if PROPOSAL_ID.match(proposal_id) else None
        if p is None:
            raise NotFound("Proposal not found.", details={"id": proposal_id})
        return p

    def history(self, root_model_id: str | None = None) -> list[Proposal]:
        with self._lock:
            items = list(self._items.values())
        if root_model_id is not None:
            items = [p for p in items if p.root_model_id == root_model_id]
        return sorted(items, key=lambda p: (p.created_at, p.id))

    def __len__(self) -> int:
        return len(self._items)
