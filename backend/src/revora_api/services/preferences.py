"""Per-user display preferences (theme, Explorer mode).

With Supabase configured they live in public.user_preferences, written with the caller's own
token so row-level security limits every user to their own row. Without it they are kept in
process memory (development and test). Anonymous visitors have no stored preferences."""

from __future__ import annotations

import logging
import threading
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal, Protocol

import httpx

from ..auth.authenticators import Unauthenticated
from ..logging_setup import log
from ..ossie.proposals import ProposalStorageFailed

logger = logging.getLogger("revora.preferences")
COLUMNS = "theme,explorer_mode"

Theme = Literal["light", "dark", "system"]
ExplorerMode = Literal["simple", "explore", "expert"]


@dataclass(frozen=True)
class Preferences:
    theme: Theme = "system"
    explorer_mode: ExplorerMode = "simple"


class PreferenceStore(Protocol):
    def get(self, user: str, auth_token: str | None) -> Preferences: ...
    def put(self, user: str, prefs: Preferences, auth_token: str | None) -> Preferences: ...


class MemoryPreferenceStore:
    def __init__(self, max_users: int = 1000) -> None:
        self._items: dict[str, Preferences] = {}
        self._lock = threading.Lock()
        self.max_users = max_users

    def get(self, user: str, auth_token: str | None) -> Preferences:
        with self._lock:
            return self._items.get(user, Preferences())

    def put(self, user: str, prefs: Preferences, auth_token: str | None) -> Preferences:
        with self._lock:
            if user not in self._items and len(self._items) >= self.max_users:
                raise ProposalStorageFailed("Preference storage is full in this development process.")
            self._items[user] = prefs
        return prefs


class SupabasePreferenceStore:
    """Writes go through PostgREST with the caller's own token.

    A save is an UPDATE of the caller's row (theme, explorer_mode, updated_at), followed by a plain
    INSERT only when no row exists yet. It is deliberately not a PostgREST upsert: an upsert
    becomes INSERT ... ON CONFLICT DO UPDATE SET for every column in the body, including user_id,
    and the migration grants UPDATE only on (theme, explorer_mode, updated_at), so Postgres refuses
    the whole statement with 42501 even for a first save. Both statements stay inside the
    migration's grants and row-level-security policies; nothing is widened."""

    def __init__(
        self, url: str, publishable_key: str, transport: httpx.BaseTransport | None = None, timeout: float = 5.0
    ) -> None:
        self._key = publishable_key
        self._http = httpx.Client(
            base_url=url.rstrip("/") + "/rest/v1/", timeout=timeout, transport=transport, follow_redirects=False
        )

    @staticmethod
    def _code(res: httpx.Response) -> str | None:
        try:
            body = res.json()
        except ValueError:
            return None
        return body.get("code") if isinstance(body, dict) else None

    def _send(
        self,
        method: str,
        token: str | None,
        *,
        params: dict[str, str],
        json: dict[str, str] | None = None,
        conflict_ok: bool = False,
    ) -> httpx.Response:
        if not token:
            raise Unauthenticated("Sign in to store preferences.")
        headers = {"apikey": self._key, "Authorization": f"Bearer {token}", "Accept": "application/json"}
        if json is not None:
            headers |= {"Content-Type": "application/json", "Prefer": "return=representation"}
        try:
            res = self._http.request(method, "user_preferences", headers=headers, params=params, json=json)
        except httpx.HTTPError as exc:
            log(logger, logging.WARNING, "preferences_unreachable", error=type(exc).__name__)
            raise ProposalStorageFailed("Preference storage is unavailable; retry later.") from exc
        if res.status_code < 400 or (conflict_ok and res.status_code == 409):
            return res
        code = self._code(res)
        log(logger, logging.WARNING, "preferences_storage_error", method=method, status=res.status_code, code=code)
        if res.status_code == 401:
            raise Unauthenticated("Your session is not accepted by preference storage. Sign in again.")
        if res.status_code == 403 or code == "42501":
            # The write targets the caller's own row, so a refusal here is a storage configuration
            # fault (grants or policies), not a missing Revora role.
            raise ProposalStorageFailed(
                "Preference storage refused the write. Nothing was saved; this is a storage configuration problem."
            )
        raise ProposalStorageFailed("Preference storage failed; retry later.")

    def get(self, user: str, auth_token: str | None) -> Preferences:
        rows = self._send("GET", auth_token, params={"select": COLUMNS, "user_id": f"eq.{user}"}).json()
        return Preferences(**rows[0]) if rows else Preferences()

    def _update(self, user: str, prefs: Preferences, token: str | None) -> Preferences | None:
        body = {
            "theme": prefs.theme,
            "explorer_mode": prefs.explorer_mode,
            "updated_at": datetime.now(UTC).isoformat(),
        }
        rows = self._send("PATCH", token, params={"select": COLUMNS, "user_id": f"eq.{user}"}, json=body).json()
        return Preferences(**rows[0]) if rows else None

    def put(self, user: str, prefs: Preferences, auth_token: str | None) -> Preferences:
        saved = self._update(user, prefs, auth_token)
        if saved is not None:
            return saved
        res = self._send(
            "POST",
            auth_token,
            params={"select": COLUMNS},
            json={"user_id": user, "theme": prefs.theme, "explorer_mode": prefs.explorer_mode},
            conflict_ok=True,
        )
        if res.status_code != 409:
            return Preferences(**res.json()[0])
        # A concurrent first save created the row between the update and the insert.
        saved = self._update(user, prefs, auth_token)
        if saved is None:
            raise ProposalStorageFailed("Preference storage failed; retry later.")
        return saved
