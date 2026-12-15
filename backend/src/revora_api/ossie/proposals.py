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
tamper-proof: someone who can rewrite the file can also recompute every checksum. The log is for
development and test; production storage still needs a decision (`docs/OSSIE_PROPOSALS.md`).
Nothing here writes to Snowflake or to Git, and there is no "apply" path.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import secrets
import threading
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Protocol

from ..errors import ApiError, NotFound
from ..logging_setup import log

logger = logging.getLogger("revora.proposals")

PROPOSAL_ID = re.compile(r"^prop_[0-9a-f]{16}$")


GENESIS = "0" * 64

# Indirection so tests can inject write, fsync and truncate failures without patching `os`.
_write, _fsync, _ftruncate = os.write, os.fsync, os.ftruncate


class ProposalLogCorrupt(RuntimeError):
    """The proposal log failed verification. The store refuses to start rather than serve a
    history that may have been altered."""


class ProposalStoreFull(ApiError):
    status_code = 503
    code = "PROPOSAL_STORE_FULL"


class ProposalStorageFailed(ApiError):
    """The log could not be written. Nothing was stored and the client may retry."""

    status_code = 503
    code = "PROPOSAL_STORAGE_FAILED"


class ProposalLogConflict(ApiError):
    """The log changed on disk since this process last wrote it (another writer). Appending
    would fork the hash chain, so the write is refused."""

    status_code = 409
    code = "PROPOSAL_LOG_CONFLICT"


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


REVIEW_DECISIONS = ("approved", "changes_requested", "rejected")


@dataclass(frozen=True)
class Review:
    """An append-only review decision on a proposal. Reviews never change a proposal; the
    latest review is its current review state."""

    proposal_id: str
    decision: str
    comment: str
    reviewer: str
    created_at: datetime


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


class ProposalRepository(Protocol):
    """What the API needs from proposal storage, independent of where proposals live.

    `ProposalStore` (memory, or memory plus a local log) is the only implementation. A durable
    production backend (a database, a Git branch, a Snowflake table) has not been chosen; whichever
    is, it must pass `tests/test_proposal_repository_contract.py`:
    - `add` is idempotent on (parent_id, text) and returns (proposal, created);
    - nothing is updated, deleted or evicted; a full store raises `ProposalStoreFull`;
    - a proposal is visible only after it is durably stored (when `persistent`);
    - `get` raises `NotFound` for unknown or malformed ids;
    - `history` is ordered by (created_at, id) and can be filtered by root model."""

    max_items: int

    @property
    def persistent(self) -> bool: ...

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
    ) -> tuple[Proposal, bool]: ...

    def get(self, proposal_id: str) -> Proposal: ...

    def history(self, root_model_id: str | None = None) -> list[Proposal]: ...

    def add_review(
        self, *, proposal_id: str, decision: str, comment: str, reviewer: str, auth_token: str | None = None
    ) -> Review: ...

    def reviews(self, proposal_id: str) -> list[Review]: ...

    def __len__(self) -> int: ...


def _lock(fd: int) -> None:
    try:
        import fcntl
    except ImportError:  # pragma: no cover - non-POSIX: the size check still detects other writers
        return
    fcntl.flock(fd, fcntl.LOCK_EX)  # released when the descriptor is closed


class ProposalStore:
    def __init__(self, max_items: int = 500, log_path: Path | None = None) -> None:
        self.max_items = max_items
        self.log_path = log_path
        self._items: dict[str, Proposal] = {}
        self._reviews: dict[str, list[Review]] = {}
        self._lock = threading.Lock()
        self._head = GENESIS
        self._log_size: int | None = None  # bytes of verified log this process expects on disk
        self._poisoned = False  # a failed write could not be rolled back; refuse further writes
        self.recovered_torn_bytes = 0
        if log_path is not None:
            self._load(log_path)

    @property
    def persistent(self) -> bool:
        return self.log_path is not None

    def _recover_torn_tail(self, path: Path, data: bytes) -> bytes:
        """A crash during an append leaves an unterminated last line. That record was never
        acknowledged (write-ahead), so it is moved to a sidecar file and the log is cut back to
        the last complete line. A complete record that only lost its newline is kept and still
        verified below, so this never hides an edited record."""
        if not data or data.endswith(b"\n"):
            return data
        cut = data.rfind(b"\n") + 1
        tail = data[cut:]
        try:
            json.loads(tail)
        except ValueError:
            pass
        else:
            return data + b"\n"  # complete JSON; verification decides whether it is genuine
        stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%S%fZ")
        side = path.with_name(f"{path.name}.torn-{stamp}")
        side.write_bytes(tail)
        with path.open("r+b") as f:
            f.truncate(cut)
            f.flush()
            os.fsync(f.fileno())
        self.recovered_torn_bytes = len(tail)
        log(logger, logging.WARNING, "proposal_log_torn_tail_recovered", bytes=len(tail), sidecar=side.name)
        return data[:cut]

    def _load(self, path: Path) -> None:
        if not path.exists():
            self._log_size = 0
            return
        data = self._recover_torn_tail(path, path.read_bytes())
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise ProposalLogCorrupt("proposal log is not valid UTF-8") from exc
        for n, raw in enumerate(text.splitlines(), start=1):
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
        self._log_size = len(data)
        if data and path.stat().st_size != len(data):  # a complete record was missing its newline
            with path.open("ab") as f:
                f.write(b"\n")
                f.flush()
                os.fsync(f.fileno())
        if len(self._items) > self.max_items:
            raise ProposalLogCorrupt(
                f"proposal log holds {len(self._items)} proposals, more than REVORA_MAX_PROPOSALS={self.max_items}"
            )

    def _append(self, p: Proposal) -> None:
        """Write-ahead: the record is on disk before the proposal is visible.

        - An exclusive advisory lock (POSIX `flock`) serialises writers that honour it.
        - If the file is not the size this process last left it, another writer has appended
          or the file was cut, and the write is refused rather than forking the chain.
        - If the write or fsync fails, the file is cut back to its previous size, so a partial
          line can't be glued to the next acknowledged record. If even that fails, the store
          refuses further writes until it is restarted (and the load recovers the torn tail)."""
        assert self.log_path is not None
        if self._poisoned:
            raise ProposalStorageFailed("The proposal log is in an unknown state; restart the backend to recover it.")
        record = _seal(_record(p, self._head))
        data = (_canonical(record) + "\n").encode("utf-8")
        try:
            self.log_path.parent.mkdir(parents=True, exist_ok=True)
            fd = os.open(self.log_path, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o600)
        except OSError as exc:
            raise ProposalStorageFailed("The proposal log could not be opened. Nothing was stored.") from exc
        try:
            _lock(fd)
            size = os.fstat(fd).st_size
            if self._log_size is not None and size != self._log_size:
                log(logger, logging.ERROR, "proposal_log_changed", expected=self._log_size, found=size)
                raise ProposalLogConflict(
                    "The proposal log was changed by another process. Nothing was stored; restart the backend.",
                    details={"expected_bytes": self._log_size, "found_bytes": size},
                )
            try:
                view = memoryview(data)
                while view:
                    written = _write(fd, view)
                    view = view[written:]
                _fsync(fd)
            except OSError as exc:
                try:
                    _ftruncate(fd, size)
                    _fsync(fd)
                except OSError:
                    self._poisoned = True
                log(logger, logging.ERROR, "proposal_log_write_failed", error=type(exc).__name__)
                raise ProposalStorageFailed("The proposal could not be written. Nothing was stored.") from exc
            self._log_size = size + len(data)
        finally:
            os.close(fd)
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
        auth_token: str | None = None,  # unused: this store has no row-level security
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

    def add_review(
        self, *, proposal_id: str, decision: str, comment: str, reviewer: str, auth_token: str | None = None
    ) -> Review:
        """Reviews live in process memory only (also with a local log): the log is a development
        aid. Durable review history is the Supabase store's job."""
        self.get(proposal_id)
        r = Review(proposal_id, decision, comment, reviewer, datetime.now(UTC))
        with self._lock:
            self._reviews.setdefault(proposal_id, []).append(r)
        return r

    def reviews(self, proposal_id: str) -> list[Review]:
        self.get(proposal_id)
        with self._lock:
            return list(self._reviews.get(proposal_id, []))

    def __len__(self) -> int:
        return len(self._items)
