"""Parsing of untrusted dry-run batches (CSV or JSON) into flat rows (M7).

Bounds: rows ≤ `max_rows`, columns ≤ 64, header names are SQL-identifier-like, each cell ≤ 4 KiB,
JSON nesting is refused (a row must be a flat object of scalars), and duplicate CSV headers are
refused. Nothing parsed here is written anywhere.
"""

from __future__ import annotations

import csv
import io
import json
import re
from typing import Any

from ..errors import BadRequest

HEADER = re.compile(r"^[A-Za-z_][A-Za-z0-9_]{0,63}$")
MAX_COLUMNS = 64
MAX_CELL = 4096


def _header(names: list[str]) -> list[str]:
    if not names:
        raise BadRequest("The batch has no header or columns.")
    if len(names) > MAX_COLUMNS:
        raise BadRequest("The batch has too many columns.", details={"max_columns": MAX_COLUMNS})
    bad = [n for n in names if not HEADER.match(n)]
    if bad:
        raise BadRequest(
            "Column names must be identifiers (letters, digits, underscore).", details={"invalid": bad[:10]}
        )
    upper = [n.upper() for n in names]
    dupes = sorted({n for n in upper if upper.count(n) > 1})
    if dupes:
        raise BadRequest("Column names must be unique (case-insensitive).", details={"duplicates": dupes})
    return [n.upper() for n in names]


def _cell(value: Any, row: int, column: str) -> Any:
    if isinstance(value, (dict, list)):
        raise BadRequest("Nested values are not allowed in a batch row.", details={"row": row, "column": column})
    if isinstance(value, str) and len(value) > MAX_CELL:
        raise BadRequest("A cell is too long.", details={"row": row, "column": column, "max_chars": MAX_CELL})
    return value


def parse_batch(fmt: str, content: str, *, max_rows: int) -> list[dict[str, Any]]:
    if fmt == "csv":
        reader = csv.reader(io.StringIO(content, newline=""), strict=True)
        try:
            raw = next(reader, None)
            header = _header([h.strip() for h in raw or []])
            rows: list[dict[str, Any]] = []
            for n, rec in enumerate(reader, start=1):
                if not rec:
                    continue
                if len(rows) >= max_rows:
                    raise BadRequest("The batch has too many rows.", details={"max_rows": max_rows})
                if len(rec) != len(header):
                    raise BadRequest(
                        "A row has the wrong number of cells.", details={"row": n, "expected": len(header)}
                    )
                rows.append({h: _cell(v, n, h) for h, v in zip(header, rec, strict=True)})
        except csv.Error as exc:
            raise BadRequest("The CSV could not be parsed.", details={"reason": str(exc)[:200]}) from exc
        return rows
    try:
        data = json.loads(content)
    except (ValueError, RecursionError) as exc:
        raise BadRequest("The JSON could not be parsed.") from exc
    if not isinstance(data, list) or not all(isinstance(r, dict) for r in data):
        raise BadRequest("A JSON batch must be an array of flat objects.")
    if len(data) > max_rows:
        raise BadRequest("The batch has too many rows.", details={"max_rows": max_rows})
    out: list[dict[str, Any]] = []
    for n, r in enumerate(data, start=1):
        header = _header([str(k) for k in r])
        out.append({h: _cell(v, n, h) for h, v in zip(header, r.values(), strict=True)})
    return out
