"""Adapter over tools/ossie_check.py so the Studio and the CLI share one validator.
The CLI stays the source of truth; this module only calls its command functions."""

from __future__ import annotations

import contextlib
import importlib.util
import io
import re
import sys
import tempfile
import threading
from collections.abc import Iterator
from functools import lru_cache
from pathlib import Path
from types import ModuleType
from typing import Any

from ..settings import REPO_ROOT

CHECKER_PATH = REPO_ROOT / "tools" / "ossie_check.py"
# Temp files the checker reads are an implementation detail; never show their paths to clients.
_TEMP_PATH = re.compile(r"\S*revora-ossie-[^/\s]+/(\w+)\.yaml")


def _scrub(out: dict[str, Any]) -> dict[str, Any]:
    for f in out["findings"]:
        f["message"] = _TEMP_PATH.sub(lambda m: m.group(1), f["message"])
    # The CLI reports the schema's absolute path, which would disclose the server's directory
    # layout (and, on a workstation, the user name). Clients get the repo-relative path.
    schema = out.get("details", {}).get("schema")
    if isinstance(schema, str):
        p = Path(schema)
        try:
            out["details"]["schema"] = p.resolve().relative_to(REPO_ROOT.resolve()).as_posix()
        except ValueError:
            out["details"]["schema"] = p.name
    return out


@lru_cache(maxsize=1)
def checker() -> ModuleType:
    spec = importlib.util.spec_from_file_location("revora_ossie_check", CHECKER_PATH)
    if spec is None or spec.loader is None:  # pragma: no cover
        raise RuntimeError("tools/ossie_check.py not found")
    mod = importlib.util.module_from_spec(spec)
    sys.modules["revora_ossie_check"] = mod
    spec.loader.exec_module(mod)
    return mod


def _status(rep: Any) -> str:
    return "fail" if rep.errors else "pass"


# `redirect_stdout` swaps the process-wide sys.stdout. Requests run on a thread pool, so two
# overlapping calls could restore each other's buffer and leave sys.stdout pointing at a
# discarded StringIO (finding M7-011). The checker is CPU-bound, so serialising costs little.
_STDOUT_LOCK = threading.Lock()


@contextlib.contextmanager
def _quiet() -> Iterator[None]:
    with _STDOUT_LOCK, contextlib.redirect_stdout(io.StringIO()):
        yield


def _with_file(text: str, fn: Any) -> Any:
    with tempfile.TemporaryDirectory(prefix="revora-ossie-") as d:
        p = Path(d) / "model.yaml"
        p.write_text(text, encoding="utf-8")
        return fn(str(p))


def validate_text(text: str, schema_path: Path) -> dict[str, Any]:
    mod = checker()
    rep = mod.Report("validate", {"source": "studio"})
    try:
        with _quiet():
            _with_file(text, lambda p: mod.cmd_validate(rep, p, str(schema_path), False))
    except mod.ToolError as exc:
        rep.add("V001", str(exc))
    out: dict[str, Any] = rep.to_dict(_status(rep))
    out.pop("inputs", None)
    return _scrub(out)


def compare_texts(a: str, b: str, mode: str = "version") -> dict[str, Any]:
    mod = checker()
    rep = mod.Report("compare", {"a": "a", "b": "b"})
    with tempfile.TemporaryDirectory(prefix="revora-ossie-") as d:
        pa, pb = Path(d) / "a.yaml", Path(d) / "b.yaml"
        pa.write_text(a, encoding="utf-8")
        pb.write_text(b, encoding="utf-8")
        try:
            # the CLI prints a table; the API returns the same data as JSON
            with _quiet():
                mod.cmd_compare(rep, str(pa), str(pb), mode)
        except mod.ToolError as exc:
            rep.add("C000", str(exc))
    out: dict[str, Any] = rep.to_dict(_status(rep))
    out.pop("inputs", None)
    return _scrub(out)
