"""Immutable proposed versions of Ossie models (M6).

A proposal is an edited model document that passed validation. It records:
- its parent: a library model or another proposal;
- the root library model the lineage starts from;
- a SHA-256 of the exact text;
- the authenticated subject who submitted it;
- an optional message.

There is no update or delete. A new edit is a new proposal whose parent is the previous one.

Storage is **process memory, bounded**, unless a local log file is configured. With a log, every
proposal is appended as one JSON line before it becomes visible, and each line carries the
SHA-256 of its own fields and of the previous record, so an edited, deleted or reordered record
is detected when the log is loaded and the store refuses to start. This is tamper-evident, not
tamper-proof: someone who can rewrite the file can also recompute every checksum. The log is for development and test; production
storage still needs a decision (`docs/OSSIE_PROPOSALS.md`). Nothing here writes to Snowflake or
to Git, and there is no "apply" path.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import secrets
import threading
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from ..errors import ApiError, NotFound

PROPOSAL_ID = re.compile(r"^prop_[0-9a-f]{16}$")


GENESIS = "0" * 64


class ProposalLogCorrupt(RuntimeError):
    """The proposal log failed verification. The store refuses to start rather than serve a
    history that may have been altered."""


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


def _record(p: Proposal, prev: str) -> dict[str, Any]:
    return {
        "id": p.id,
        "root_model_id": p.root_model_id,
        "parent_id": p.parent_id,
        "parent_sha256": p.parent_sha256,
        "sha256": p.sha256,
        "text": p.text,
        "author": p.author,
        "message": p.message,
        "created_at": p.created_at.isoformat(),
        "generation": p.generation,
        "validation": p.validation,
        "prev_record_sha256": prev,
    }


def _canonical(record: dict[str, Any]) -> str:
    return json.dumps(record, sort_keys=True, ensure_ascii=False, separators=(",", ":"))


def _seal(record: dict[str, Any]) -> dict[str, Any]:
    """Adds record_sha256 over every other field, so editing any field of any line (including
    the last, which no later line chains to) is detected."""
    return record | {"record_sha256": sha256(_canonical(record))}


class ProposalStore:
    def __init__(self, max_items: int = 500, log_path: Path | None = None) -> None:
        self.max_items = max_items
        self.log_path = log_path
        self._items: dict[str, Proposal] = {}
        self._lock = threading.Lock()
        self._head = GENESIS
        if log_path is not None:
            self._load(log_path)

    @property
    def persistent(self) -> bool:
        return self.log_path is not None

    def _load(self, path: Path) -> None:
        if not path.exists():
            return
        for n, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
            if not raw.strip():
                continue
            try:
                r = json.loads(raw)
                p = Proposal(
                    id=r["id"],
                    root_model_id=r["root_model_id"],
                    parent_id=r["parent_id"],
                    parent_sha256=r["parent_sha256"],
                    sha256=r["sha256"],
                    text=r["text"],
                    author=r["author"],
                    message=r["message"],
                    created_at=datetime.fromisoformat(r["created_at"]),
                    generation=int(r["generation"]),
                    validation=r["validation"],
                )
                prev = r["prev_record_sha256"]
                sealed = r.pop("record_sha256")
            except (ValueError, KeyError, TypeError) as exc:
                raise ProposalLogCorrupt(f"proposal log line {n} is not a valid record") from exc
            problem = None
            if sealed != sha256(_canonical(r)):
                problem = "does not match its record checksum (a field was edited)"
            elif prev != self._head:
                problem = "breaks the hash chain (a record was edited, removed or reordered)"
            elif not PROPOSAL_ID.match(p.id) or p.id in self._items:
                problem = "has an invalid or repeated id"
            elif sha256(p.text) != p.sha256:
                problem = "has text that does not match its SHA-256"
            elif PROPOSAL_ID.match(p.parent_id) and p.parent_id not in self._items:
                problem = "names a parent proposal that does not precede it"
            if problem:
                raise ProposalLogCorrupt(f"proposal log line {n} {problem}")
            self._items[p.id] = p
            self._head = sealed
        if len(self._items) > self.max_items:
            raise ProposalLogCorrupt(
                f"proposal log holds {len(self._items)} proposals, more than REVORA_MAX_PROPOSALS={self.max_items}"
            )

    def _append(self, p: Proposal) -> None:
        """Write-ahead: the record is on disk before the proposal is visible."""
        assert self.log_path is not None
        record = _seal(_record(p, self._head))
        line = _canonical(record)
        self.log_path.parent.mkdir(parents=True, exist_ok=True)
        with self.log_path.open("a", encoding="utf-8") as f:
            f.write(line + "\n")
            f.flush()
            os.fsync(f.fileno())
        self._head = record["record_sha256"]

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
            if self.log_path is not None:
                self._append(p)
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
