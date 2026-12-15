"""Per-user display preferences (theme, Explorer mode).

With Supabase configured they live in public.user_preferences, written with the caller's own
token so row-level security limits every user to their own row. Without it they are kept in
process memory (development and test). Anonymous visitors have no stored preferences."""

from __future__ import annotations

import threading
from dataclasses import dataclass
from typing import Literal, Protocol

import httpx

from ..auth.authenticators import Forbidden, Unauthenticated
from ..ossie.proposals import ProposalStorageFailed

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
    def __init__(
        self, url: str, publishable_key: str, transport: httpx.BaseTransport | None = None, timeout: float = 5.0
    ) -> None:
        self._key = publishable_key
        self._http = httpx.Client(
            base_url=url.rstrip("/") + "/rest/v1/", timeout=timeout, transport=transport, follow_redirects=False
        )

    def _send(
        self,
        method: str,
        token: str | None,
        *,
        params: dict[str, str],
        extra_headers: dict[str, str] | None = None,
        json: dict[str, str] | None = None,
    ) -> httpx.Response:
        if not token:
            raise Unauthenticated("Sign in to store preferences.")
        headers = {"apikey": self._key, "Authorization": f"Bearer {token}", "Accept": "application/json"}
        headers.update(extra_headers or {})
        try:
            res = self._http.request(method, "user_preferences", headers=headers, params=params, json=json)
        except httpx.HTTPError as exc:
            raise ProposalStorageFailed("Preference storage is unavailable; retry later.") from exc
        if res.status_code == 401:
            raise Unauthenticated("Your session is not accepted by preference storage. Sign in again.")
        if res.status_code == 403:
            raise Forbidden("Preference storage refused this action.")
        if res.status_code >= 400:
            raise ProposalStorageFailed("Preference storage failed; retry later.")
        return res

    def get(self, user: str, auth_token: str | None) -> Preferences:
        rows = self._send("GET", auth_token, params={"select": "theme,explorer_mode", "user_id": f"eq.{user}"}).json()
        return Preferences(**rows[0]) if rows else Preferences()

    def put(self, user: str, prefs: Preferences, auth_token: str | None) -> Preferences:
        res = self._send(
            "POST",
            auth_token,
            params={"on_conflict": "user_id", "select": "theme,explorer_mode"},
            extra_headers={
                "Prefer": "resolution=merge-duplicates,return=representation",
                "Content-Type": "application/json",
            },
            json={"user_id": user, "theme": prefs.theme, "explorer_mode": prefs.explorer_mode},
        )
        return Preferences(**res.json()[0])
