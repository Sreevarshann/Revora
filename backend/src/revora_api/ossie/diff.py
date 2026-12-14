"""Structural comparison of two Ossie 0.1.1 documents.

Each change is classified as one of:
- formatting:   the text differs, but whitespace and case normalisation make it equal
- semantic:     meaning differs (expression, key, role, relationship endpoints)
- portability:  a dialect was added or dropped; the Snowflake meaning is unchanged
- metric_loss:  a metric is gone, or survives only inside custom_extensions (not queryable)
- unknown:      keys outside the 0.1.1 vocabulary that this tool doesn't interpret
- vendor:       custom_extensions differ
- documentation: description or ai_context text changed; the queryable meaning is unchanged

Each change also carries a consumer-facing `compatibility` (Mission 6):
- breaking:    something a consumer could rely on is gone or now means something else
- additive:    something new; existing queries are unaffected
- compatible:  formatting or documentation only
- review:      keys or extensions this tool doesn't interpret; a person must judge
and `affects_metrics`: the base model's metrics whose definition reads the changed object,
directly or through another metric (lineage from the expressions as written; not executed).

Metric-loss detection reuses tools/ossie_check.py `compare` (see checker.compare_texts),
and its findings are returned alongside this diff.
"""

from __future__ import annotations

import json
import re
from typing import Any

from .checker import checker
from .guards import dicts, strs
from .library import dialects_of

KNOWN_MODEL_KEYS = {"name", "description", "datasets", "relationships", "metrics", "custom_extensions", "ai_context"}
KNOWN_DATASET_KEYS = {
    "name",
    "source",
    "primary_key",
    "unique_keys",
    "description",
    "fields",
    "custom_extensions",
    "ai_context",
}


def _norm(expr: str) -> str:
    """The validator's normaliser (whitespace-, case- and quote-insensitive), so both tools agree."""
    return str(checker().norm_expr(expr))


def _by_name(items: Any) -> dict[str, dict[str, Any]]:
    return {str(i.get("name")).lower(): i for i in dicts(items) if i.get("name")}


def _change(kind: str, object_type: str, path: str, message: str, a: Any = None, b: Any = None) -> dict[str, Any]:
    return {"kind": kind, "object_type": object_type, "path": path, "message": message, "a": a, "b": b}


def _expr_changes(path: str, object_type: str, ea: Any, eb: Any) -> list[dict[str, Any]]:
    da, db = dialects_of(ea), dialects_of(eb)
    out = []
    for d in sorted(set(da) - set(db)):
        out.append(_change("portability", object_type, path, f"dialect {d} dropped", da[d], None))
    for d in sorted(set(db) - set(da)):
        out.append(_change("portability", object_type, path, f"dialect {d} added", None, db[d]))
    for d in sorted(set(da) & set(db)):
        if da[d] == db[d]:
            continue
        kind = "formatting" if _norm(da[d]) == _norm(db[d]) else "semantic"
        out.append(_change(kind, object_type, path, f"{d} expression changed", da[d], db[d]))
    return out


def _role(field: dict[str, Any]) -> str:
    dim = field.get("dimension")
    if isinstance(dim, dict):
        return "time_dimension" if dim.get("is_time") else "dimension"
    return "fact"


def _in_extensions(model: dict[str, Any], metric: str) -> bool:
    blobs = [model.get("custom_extensions")] + [d.get("custom_extensions") for d in dicts(model.get("datasets"))]
    needle = re.compile(rf"\b{re.escape(metric)}\b", re.IGNORECASE)
    return any(b and needle.search(json.dumps(b, default=str)) for b in blobs)


DOC_KEYS = ("description", "ai_context")


def _doc_changes(object_type: str, path: str, x: dict[str, Any], y: dict[str, Any]) -> list[dict[str, Any]]:
    return [
        _change("documentation", object_type, path, f"{k} changed", x.get(k), y.get(k))
        for k in DOC_KEYS
        if x.get(k) != y.get(k)
    ]


def diff_models(a: dict[str, Any], b: dict[str, Any]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    out += _keys("model", a, b, KNOWN_MODEL_KEYS, a.get("name") or "model")
    out += _doc_changes("model", str(a.get("name") or "model"), a, b)
    # datasets
    dsa, dsb = _by_name(a.get("datasets")), _by_name(b.get("datasets"))
    for n in sorted(set(dsa) - set(dsb)):
        out.append(_change("semantic", "dataset", n, "dataset removed", dsa[n].get("source"), None))
    for n in sorted(set(dsb) - set(dsa)):
        out.append(_change("semantic", "dataset", n, "dataset added", None, dsb[n].get("source")))
    for n in sorted(set(dsa) & set(dsb)):
        x, y = dsa[n], dsb[n]
        out += _keys("dataset", x, y, KNOWN_DATASET_KEYS, n)
        out += _doc_changes("dataset", n, x, y)
        if str(x.get("source", "")).upper() != str(y.get("source", "")).upper():
            out.append(_change("semantic", "dataset", n, "source changed", x.get("source"), y.get("source")))
        elif x.get("source") != y.get("source"):
            out.append(_change("formatting", "dataset", n, "source spelling changed", x.get("source"), y.get("source")))
        pka = [str(k).lower() for k in strs(x.get("primary_key"))]
        pkb = [str(k).lower() for k in strs(y.get("primary_key"))]
        if pka != pkb:
            out.append(_change("semantic", "primary_key", n, "primary key changed", pka, pkb))
        fa, fb = _by_name(x.get("fields")), _by_name(y.get("fields"))
        for f in sorted(set(fa) - set(fb)):
            out.append(_change("semantic", "field", f"{n}.{f}", "field removed"))
        for f in sorted(set(fb) - set(fa)):
            out.append(_change("semantic", "field", f"{n}.{f}", "field added"))
        for f in sorted(set(fa) & set(fb)):
            if _role(fa[f]) != _role(fb[f]):
                out.append(_change("semantic", "field", f"{n}.{f}", "field role changed", _role(fa[f]), _role(fb[f])))
            out += _expr_changes(f"{n}.{f}", "field", fa[f].get("expression"), fb[f].get("expression"))
            out += _doc_changes("field", f"{n}.{f}", fa[f], fb[f])
        if x.get("custom_extensions") != y.get("custom_extensions"):
            out.append(_change("vendor", "dataset", n, "custom_extensions differ"))
    # relationships
    ra, rb = _by_name(a.get("relationships")), _by_name(b.get("relationships"))
    for n in sorted(set(ra) - set(rb)):
        out.append(_change("semantic", "relationship", n, "relationship removed"))
    for n in sorted(set(rb) - set(ra)):
        out.append(_change("semantic", "relationship", n, "relationship added"))
    for n in sorted(set(ra) & set(rb)):
        for k in ("from", "to", "from_columns", "to_columns"):
            va, vb = ra[n].get(k), rb[n].get(k)
            if json.dumps(va).lower() != json.dumps(vb).lower():
                out.append(_change("semantic", "relationship", n, f"{k} changed", va, vb))
    # metrics
    ma, mb = _by_name(a.get("metrics")), _by_name(b.get("metrics"))
    for n in sorted(set(ma) - set(mb)):
        if _in_extensions(b, n):
            out.append(
                _change(
                    "metric_loss",
                    "metric",
                    n,
                    "metric only survives inside custom_extensions (not a native, queryable metric)",
                )
            )
        else:
            out.append(_change("metric_loss", "metric", n, "metric removed"))
    for n in sorted(set(mb) - set(ma)):
        out.append(_change("semantic", "metric", n, "metric added"))
    for n in sorted(set(ma) & set(mb)):
        out += _expr_changes(n, "metric", ma[n].get("expression"), mb[n].get("expression"))
        out += _doc_changes("metric", n, ma[n], mb[n])
    if a.get("custom_extensions") != b.get("custom_extensions"):
        out.append(_change("vendor", "model", a.get("name") or "model", "model custom_extensions differ"))
    return assess(a, out)


def _keys(object_type: str, x: dict[str, Any], y: dict[str, Any], known: set[str], path: str) -> list[dict[str, Any]]:
    unknown = sorted((set(x) | set(y)) - known)
    return [
        _change("unknown", object_type, path, f"key {k!r} is outside the interpreted 0.1.1 vocabulary") for k in unknown
    ]


# `dataset.field` inside an expression.
QUALIFIED_REF = re.compile(r"\b([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)\b")


def _mentions(exprs: list[str], name: str) -> bool:
    return any(re.search(rf"\b{re.escape(name)}\b", x, re.I) for x in exprs)


def metric_lineage(model: dict[str, Any]) -> dict[str, set[tuple[str, str]]]:
    """For each metric (lower-case name), the (dataset, field) pairs it reads, including through
    metrics it references by name. Names are lower-case; only declared datasets count."""
    datasets = set(_by_name(model.get("datasets")))
    metrics = _by_name(model.get("metrics"))
    direct: dict[str, set[tuple[str, str]]] = {}
    uses: dict[str, set[str]] = {}
    for name, met in metrics.items():
        exprs = list(dialects_of(met.get("expression")).values())
        direct[name] = {
            (d.lower(), f.lower()) for x in exprs for d, f in QUALIFIED_REF.findall(x) if d.lower() in datasets
        }
        uses[name] = {other for other in metrics if other != name and _mentions(exprs, other)}
    out: dict[str, set[tuple[str, str]]] = {}
    for name in metrics:
        seen, stack, reads = {name}, [name], set()
        while stack:  # transitive over metric references; `seen` stops cycles
            cur = stack.pop()
            reads |= direct[cur]
            for nxt in uses[cur] - seen:
                seen.add(nxt)
                stack.append(nxt)
        out[name] = reads
    return out


def _compatibility(c: dict[str, Any]) -> str:
    kind, message = c["kind"], c["message"]
    if kind in ("formatting", "documentation"):
        return "compatible"
    if kind in ("unknown", "vendor"):
        return "review"
    if kind == "portability":
        return "additive" if message.endswith("added") else "breaking"
    if kind == "semantic" and message.endswith(" added"):
        return "additive"
    return "breaking"  # semantic removals and changes, metric_loss


def _affected(c: dict[str, Any], base: dict[str, Any], lineage: dict[str, set[tuple[str, str]]]) -> set[str]:
    path, obj = str(c["path"]).lower(), c["object_type"]
    if c["kind"] in ("formatting", "documentation") or c["message"].endswith(" added"):
        return set()
    if obj == "metric":
        hit = {path}
        return hit | {m for m in lineage if m != path and _uses_metric(base, m, path)}
    if obj == "field":
        ds, _, f = path.partition(".")
        return {m for m, reads in lineage.items() if (ds, f) in reads}
    if obj in ("dataset", "primary_key"):
        return {m for m, reads in lineage.items() if any(d == path for d, _ in reads)}
    if obj == "relationship":
        rel = _by_name(base.get("relationships")).get(path, {})
        ends = {str(rel.get("from", "")).lower(), str(rel.get("to", "")).lower()}
        return {m for m, reads in lineage.items() if ends <= {d for d, _ in reads}}
    return set()


def _uses_metric(model: dict[str, Any], metric: str, target: str) -> bool:
    """Whether `metric` references `target`, directly or through other metrics."""
    metrics = _by_name(model.get("metrics"))
    seen, stack = {metric}, [metric]
    while stack:
        exprs = list(dialects_of(metrics.get(stack.pop(), {}).get("expression")).values())
        for other in metrics:
            if other not in seen and _mentions(exprs, other):
                if other == target:
                    return True
                seen.add(other)
                stack.append(other)
    return False


def assess(base: dict[str, Any], changes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Adds `compatibility` and `affects_metrics` to each change (see the module docstring)."""
    lineage = metric_lineage(base)
    names = {k: str(v.get("name")) for k, v in _by_name(base.get("metrics")).items()}
    for c in changes:
        c["compatibility"] = _compatibility(c)
        c["affects_metrics"] = sorted(names.get(m, m) for m in _affected(c, base, lineage))
    return changes


def summarize_compatibility(changes: list[dict[str, Any]]) -> dict[str, int]:
    levels = ("breaking", "additive", "compatible", "review")
    return {k: sum(1 for c in changes if c.get("compatibility") == k) for k in levels}


def pair_models(a_doc: dict[str, Any], b_doc: dict[str, Any]) -> list[tuple[dict[str, Any], dict[str, Any]]]:
    am = [m for m in dicts(a_doc.get("semantic_model"))]
    bm = [m for m in dicts(b_doc.get("semantic_model"))]
    # A name that appears more than once on either side (V003/C002) is never paired: choosing
    # one of the duplicates would compare against an arbitrary model. Both copies stay unpaired.
    a_names = [str(m.get("name")).lower() for m in am]
    b_names = [str(m.get("name")).lower() for m in bm]
    dup = {n for n in a_names if a_names.count(n) > 1} | {n for n in b_names if b_names.count(n) > 1}
    by_b = {n: m for n, m in zip(b_names, bm, strict=True) if n not in dup}
    pairs = [(m, by_b[n]) for n, m in zip(a_names, am, strict=True) if n in by_b]
    if not pairs and len(am) == 1 and len(bm) == 1:  # an export may rename the model
        pairs = [(am[0], bm[0])]
    return pairs


def summarize_changes(changes: list[dict[str, Any]]) -> dict[str, int]:
    kinds = ("formatting", "documentation", "semantic", "portability", "metric_loss", "unknown", "vendor")
    return {k: sum(1 for c in changes if c["kind"] == k) for k in kinds}
