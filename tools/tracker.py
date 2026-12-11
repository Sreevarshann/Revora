"""Update docs/FRONTEND_REVAMP_TRACKER.md rows and the status summary.

    python3 tools/tracker.py set F081 F125 --status DONE --files web/src/... --evidence "T: ..." --commit abc1234
    python3 tools/tracker.py summary

`set` updates both the -I and -V rows of each base ID unless a suffix (-I/-V) is given.
"""

from __future__ import annotations

import argparse
import re
from collections import Counter
from pathlib import Path

TRACKER = Path(__file__).resolve().parents[1] / "docs" / "FRONTEND_REVAMP_TRACKER.md"
STATUSES = {"TODO", "DOING", "DONE", "N/A", "BLOCKED"}
ROW = re.compile(r"^\| (F\d{3}-[IV]) \| (.*?) \| (P\d) \| (\S+) \| (.*?) \| (.*?) \| (.*?) \| (.*?) \|$")


def expand(ids: list[str]) -> set[str]:
    out: set[str] = set()
    for i in ids:
        if re.fullmatch(r"F\d{3}-[IV]", i):
            out.add(i)
        elif m := re.fullmatch(r"F(\d{3})\.\.F?(\d{3})", i):  # inclusive range of base ids
            for n in range(int(m.group(1)), int(m.group(2)) + 1):
                out |= {f"F{n:03d}-I", f"F{n:03d}-V"}
        elif re.fullmatch(r"F\d{3}", i):
            n = int(i[1:])
            base = n if n % 2 else n - 1  # F001-I pairs with F002-V
            out |= {f"F{base:03d}-I", f"F{base + 1:03d}-V"}
        else:
            raise SystemExit(f"bad id {i}")
    return out


def summary(text: str) -> str:
    c = Counter(m.group(4) for line in text.splitlines() if (m := ROW.match(line)))
    total = sum(c.values())
    parts = " · ".join(f"{k} {c.get(k, 0)}" for k in ("DONE", "DOING", "TODO", "BLOCKED", "N/A"))
    return f"**Ledger:** {parts} · total {total}"


def main() -> None:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("set")
    s.add_argument("ids", nargs="+")
    s.add_argument("--status", required=True, choices=sorted(STATUSES))
    s.add_argument("--files", default=None)
    s.add_argument("--evidence", default=None)
    s.add_argument("--commit", default=None)
    s.add_argument("--blocker", default=None)
    sub.add_parser("summary")
    a = ap.parse_args()
    text = TRACKER.read_text(encoding="utf-8")
    if a.cmd == "set":
        targets = expand(a.ids)
        seen: set[str] = set()
        lines = []
        for line in text.splitlines():
            m = ROW.match(line)
            if m and m.group(1) in targets:
                seen.add(m.group(1))
                f = list(m.groups())
                f[3] = a.status
                for idx, val in ((4, a.files), (5, a.evidence), (6, a.commit), (7, a.blocker)):
                    if val is not None:
                        f[idx] = val.replace("|", "/")
                line = "| " + " | ".join(f) + " |"
            lines.append(line)
        missing = targets - seen
        if missing:
            raise SystemExit(f"unknown ids: {sorted(missing)}")
        text = "\n".join(lines) + "\n"
    text = re.sub(
        r"<!-- summary:start -->.*?<!-- summary:end -->",
        f"<!-- summary:start -->\n{summary(text)}\n<!-- summary:end -->",
        text,
        flags=re.S,
    )
    TRACKER.write_text(text, encoding="utf-8")
    print(summary(text))


if __name__ == "__main__":
    main()
