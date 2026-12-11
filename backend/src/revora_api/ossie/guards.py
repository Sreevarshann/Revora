"""Type guards for untrusted Ossie documents. The schema check reports wrong types;
these keep summaries and diffs from crashing on them (they skip what they can't read)."""

from __future__ import annotations

from typing import Any


def dicts(x: Any) -> list[dict[str, Any]]:
    return [i for i in x if isinstance(i, dict)] if isinstance(x, list) else []


def strs(x: Any) -> list[str]:
    return [i for i in x if isinstance(i, str)] if isinstance(x, list) else []


def keylists(x: Any) -> list[list[str]]:
    return [strs(u) for u in x if isinstance(u, list)] if isinstance(x, list) else []
