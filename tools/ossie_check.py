#!/usr/bin/env python3
"""Revora Apache Ossie 0.1.1 checker.

Commands
  validate    <model.yaml> [--schema PATH | --no-schema]
              Official 0.1.1 JSON Schema + Revora semantic lint (references, keys,
              metric expressions, Snowflake import compatibility).
  embed-check <model.yaml> <batch.sql>
              The YAML block embedded in the SQL batch is byte-identical to the Git file.
              Prints the SHA-256 that Snowflake's SHA2(yaml_text, 256) should report.
  sql-safety  <batch.sql> [--allow-import-target FQN ...] [--allow-model NAME ...]
              No destructive / account / security DDL; no writes to protected schemas;
              Ossie imports only into allowed schemas with allow-listed model names.
              SERVICE_HEALTH and SERVICE_HEALTH_OSSIE_TEST can never be import targets.
  simulate    <model.yaml> <batch.sql> [--expect k=v,...]
              Evaluate the model's ANSI_SQL metrics over the batch's seed rows (SQLite).
  compare     <a.yaml> <b.yaml> [--mode export|version]
              export : B is Snowflake's export of A. Every metric of A must be NATIVE in B
                       with an equal expression; extension-only / lost / changed = FAIL.
              version: report every change between two model versions. `equivalent` is
                       true only when nothing differs; lost metrics are always FAIL.
  diff        <source.yaml> <export.yaml>   (alias of: compare --mode export)
  results     <test_log.csv|json> [--batch-version V] [--tests T00..T10]
              Verdict from the Snowflake test log: PASS only if every required test's
              latest status is PASS.

Every command accepts --json-out PATH (machine-readable report).
Exit codes: 0 = pass, 1 = findings (fail), 2 = tool / input error.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import sqlite3
import sys
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

import yaml

TOOL_VERSION = "0.3.0"
OSSIE_VERSION = "0.1.1"
PORTABLE_FOR_SNOWFLAKE = {"SNOWFLAKE", "ANSI_SQL"}
DEFAULT_SCHEMA = Path(__file__).resolve().parent.parent / "vendor" / "ossie-0.1.1" / "osi-schema.json"
PROTECTED_WRITE_SCHEMAS = ("REVORA_DB.SEMANTICS", "REVORA_DB.CORE", "REVORA_DB.ONTOLOGY")
DEFAULT_IMPORT_TARGETS = {"REVORA_DB.QUALITY"}
DEFAULT_MODEL_NAMES = {"OSSIE_RT_FIXTURE", "OSSIE_RT_FIXTURE_GEN2"}
DENIED_MODEL_NAMES = {"SERVICE_HEALTH", "SERVICE_HEALTH_OSSIE_TEST"}  # never import targets
BEGIN, END = "# OSSIE-YAML-BEGIN", "# OSSIE-YAML-END"
AGGREGATES = r"\b(COUNT|SUM|AVG|MIN|MAX|COUNT_IF|MEDIAN|APPROX_COUNT_DISTINCT|STDDEV|VARIANCE|LISTAGG|ANY_VALUE)\s*\("
QUALIFIED_REF = re.compile(r"\b([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)\b")
DEFAULT_TESTS = [f"T{i:02d}" for i in range(11)]


class ToolError(Exception):
    """Input or environment problem (exit code 2), not a model finding."""


@dataclass
class Finding:
    code: str
    message: str
    severity: str = "error"          # error | warning
    path: str = ""


@dataclass
class Report:
    command: str
    inputs: dict[str, str]
    findings: list[Finding] = field(default_factory=list)
    details: dict[str, Any] = field(default_factory=dict)

    def add(self, code: str, message: str, path: str = "", severity: str = "error") -> None:
        self.findings.append(Finding(code, message, severity, path))

    @property
    def errors(self) -> list[Finding]:
        return [f for f in self.findings if f.severity == "error"]

    def to_dict(self, status: str) -> dict[str, Any]:
        return {"tool": "revora-ossie-check", "tool_version": TOOL_VERSION, "ossie_version": OSSIE_VERSION,
                "command": self.command, "inputs": self.inputs, "status": status,
                "error_count": len(self.errors),
                "warning_count": len(self.findings) - len(self.errors),
                "findings": [asdict(f) for f in self.findings], "details": self.details}


# Untrusted documents can put any type anywhere. The schema check reports wrong types;
# these guards keep the lint and comparison from crashing on them.
def dicts(x: Any) -> list[dict]:
    return [i for i in x if isinstance(i, dict)] if isinstance(x, list) else []


def strs(x: Any) -> list[str]:
    return [i for i in x if isinstance(i, str)] if isinstance(x, list) else []


def keylists(x: Any) -> list[list[str]]:
    return [strs(u) for u in x if isinstance(u, list)] if isinstance(x, list) else []


# ----------------------------------------------------------------------- helpers
def load_yaml(path: str) -> dict:
    try:
        with open(path, encoding="utf-8") as fh:
            doc = yaml.safe_load(fh)
    except (OSError, yaml.YAMLError) as exc:
        raise ToolError(f"cannot read YAML {path}: {exc}") from exc
    if not isinstance(doc, dict):
        raise ToolError(f"{path}: top level is not a mapping")
    return doc


def read_text(path: str) -> str:
    try:
        return Path(path).read_text(encoding="utf-8")
    except OSError as exc:
        raise ToolError(f"cannot read {path}: {exc}") from exc


def dialects(expr: Any) -> dict[str, str]:
    if not isinstance(expr, dict):
        return {}
    return {d.get("dialect"): d.get("expression", "") for d in dicts(expr.get("dialects")) if isinstance(d, dict)}


def models(doc: dict) -> list[dict]:
    m = doc.get("semantic_model")
    return [x for x in m if isinstance(x, dict)] if isinstance(m, list) else []


def snowflake_expr(expr: Any) -> str:
    d = dialects(expr)
    return d.get("SNOWFLAKE") or d.get("ANSI_SQL") or ""


def norm_expr(expr: str) -> str:
    """Whitespace-, case- and identifier-quote-insensitive form for comparisons."""
    return re.sub(r"\s+", "", (expr or "").replace('"', "")).upper()


def strip_sql_strings(expr: str) -> str:
    return re.sub(r"'(?:[^']|'')*'", "''", expr or "")


def line_of(text: str, pos: int) -> int:
    return text[:pos].count("\n") + 1


# ---------------------------------------------------------------------- validate
def cmd_validate(rep: Report, path: str, schema_path: str | None, no_schema: bool) -> None:
    doc = load_yaml(path)

    # 1. Official JSON Schema
    if no_schema:
        rep.add("V000", "official JSON Schema check disabled (--no-schema)", severity="warning")
        rep.details["schema"] = "skipped"
    else:
        sf = Path(schema_path) if schema_path else DEFAULT_SCHEMA
        if not sf.exists():
            raise ToolError(f"official schema not found at {sf} (vendor it, or pass --no-schema explicitly)")
        import jsonschema
        schema = json.loads(sf.read_text(encoding="utf-8"))
        for e in jsonschema.Draft202012Validator(schema).iter_errors(doc):
            rep.add("S001", e.message, "/".join(map(str, e.absolute_path)) or "<root>")
        rep.details["schema"] = str(sf)
        rep.details["schema_sha256"] = hashlib.sha256(sf.read_bytes()).hexdigest()

    # 2. Revora semantic lint (runs even if the schema failed, to report everything)
    if str(doc.get("version")) != OSSIE_VERSION:
        rep.add("V001", f"version must be '{OSSIE_VERSION}' (Snowflake imports only 0.1.1); got {doc.get('version')!r}", "version")
    if not models(doc):
        rep.add("V002", "0.1.1 requires a non-empty 'semantic_model' list", "semantic_model")

    # Model names are matched case-insensitively wherever models are paired (compare, diff),
    # so two models whose names differ only in case would silently shadow each other.
    seen_models: set[str] = set()
    for mi, m in enumerate(models(doc)):
        key = str(m.get("name", "")).upper()
        if key in seen_models:
            rep.add("V003", f"duplicate semantic model name '{m.get('name')}' (names are compared "
                            "case-insensitively)", f"semantic_model/{mi}")
        seen_models.add(key)

    summary = []
    for mi, m in enumerate(models(doc)):
        mname = str(m.get("name", f"#{mi}"))
        base = f"semantic_model/{mi}"
        datasets: dict[str, dict] = {}
        fields_by_ds: dict[str, set[str]] = {}
        all_field_names: set[str] = set()

        for di, ds in enumerate(dicts(m.get("datasets"))):
            dname = str(ds.get("name", f"#{di}"))
            dpath = f"{base}/datasets/{di}"
            if dname in datasets:
                rep.add("V010", f"duplicate dataset name '{dname}'", dpath)
            datasets[dname] = ds
            if "metrics" in ds:
                rep.add("V011", f"dataset '{dname}' has dataset-level 'metrics'; 0.1.1 forbids them and "
                                "Snowflake would keep them only as non-queryable extensions", dpath)
            src = str(ds.get("source", ""))
            if not re.fullmatch(r"[A-Za-z_][\w$]*\.[A-Za-z_][\w$]*\.[A-Za-z_][\w$]*", src):
                rep.add("V012", f"dataset '{dname}' source {src!r} is not a database.schema.table identifier",
                        f"{dpath}/source", severity="warning")
            names: set[str] = set()
            for fi, f in enumerate(dicts(ds.get("fields"))):
                fname = str(f.get("name"))
                if fname in names:
                    rep.add("V013", f"duplicate field '{dname}.{fname}'", f"{dpath}/fields/{fi}")
                names.add(fname)
                if not PORTABLE_FOR_SNOWFLAKE & set(dialects(f.get("expression"))):
                    rep.add("V015", f"field '{dname}.{fname}' has no SNOWFLAKE/ANSI_SQL expression "
                                    "(Snowflake import silently skips it)", f"{dpath}/fields/{fi}")
            fields_by_ds[dname] = names
            all_field_names |= {n.upper() for n in names}
            for pk in strs(ds.get("primary_key")):
                if pk not in names:
                    rep.add("V014", f"primary_key '{dname}.{pk}' is not a declared field", f"{dpath}/primary_key")
            for uk in keylists(ds.get("unique_keys")):
                for col in uk:
                    if col not in names:
                        rep.add("V014", f"unique key column '{dname}.{col}' is not a declared field", f"{dpath}/unique_keys")

        rel_names: set[str] = set()
        for ri, r in enumerate(dicts(m.get("relationships"))):
            rpath = f"{base}/relationships/{ri}"
            rname = str(r.get("name"))
            if rname in rel_names:
                rep.add("V024", f"duplicate relationship '{rname}'", rpath)
            rel_names.add(rname)
            fr, to = r.get("from"), r.get("to")
            fc, tc = strs(r.get("from_columns")), strs(r.get("to_columns"))
            for side, cols in ((fr, fc), (to, tc)):
                if side not in datasets:
                    rep.add("V020", f"relationship '{rname}' references unknown dataset '{side}'", rpath)
                    continue
                for c in cols:
                    if c not in fields_by_ds[side]:
                        rep.add("V021", f"relationship '{rname}' column '{side}.{c}' is not a declared field", rpath)
            if len(fc) != len(tc):
                rep.add("V023", f"relationship '{rname}' has {len(fc)} from_columns but {len(tc)} to_columns", rpath)
            if to in datasets:
                keys = [list(strs(datasets[to].get("primary_key")))] + [list(u) for u in keylists(datasets[to].get("unique_keys"))]
                if sorted(tc) not in [sorted(k) for k in keys if k]:
                    rep.add("V022", f"relationship '{rname}': to_columns {tc} are not the primary/unique key of '{to}' "
                                    "(the 'one' side must be keyed)", rpath)

        metric_names = [str(x.get("name")) for x in dicts(m.get("metrics"))]
        upper_metrics = {n.upper() for n in metric_names}
        seen: set[str] = set()
        for xi, met in enumerate(dicts(m.get("metrics"))):
            xname = str(met.get("name"))
            xpath = f"{base}/metrics/{xi}"
            if xname.upper() in seen:
                rep.add("V030", f"duplicate metric '{xname}'", xpath)
            seen.add(xname.upper())
            if xname.upper() in all_field_names:
                rep.add("V035", f"metric '{xname}' has the same name as a field; unqualified SEMANTIC_VIEW "
                                "references would be ambiguous", xpath, severity="warning")
            d = dialects(met.get("expression"))
            usable = PORTABLE_FOR_SNOWFLAKE & set(d)
            if not usable:
                rep.add("V031", f"metric '{xname}' has no SNOWFLAKE/ANSI_SQL expression (silently skipped on import)", xpath)
            for dialect in sorted(usable):
                expr = d[dialect]
                bare = strip_sql_strings(expr)
                refs = QUALIFIED_REF.findall(bare)
                if not refs:
                    rep.add("V032", f"metric '{xname}' [{dialect}] has no dataset.field reference", xpath)
                # QUALIFIED_REF matches only unquoted identifiers, which SQL resolves without regard
                # to case (Snowflake's own export writes them in lowercase), so match case-insensitively.
                ds_upper = {n.upper(): n for n in datasets}
                for ds_name, fld in refs:
                    declared = ds_upper.get(ds_name.upper())
                    if declared is None:
                        rep.add("V033", f"metric '{xname}' [{dialect}] references unknown dataset '{ds_name}'", xpath)
                    elif fld.upper() not in {f.upper() for f in fields_by_ds[declared]}:
                        rep.add("V033", f"metric '{xname}' [{dialect}] references undeclared field '{ds_name}.{fld}'", xpath)
                if not re.search(AGGREGATES, bare, re.I):
                    rep.add("V034", f"metric '{xname}' [{dialect}] has no aggregate function "
                                    "(derived metrics may not reference unaggregated facts/dimensions)", xpath)
                tokens = {t.upper() for t in re.findall(r"(?<![.\w])([A-Za-z_]\w*)(?![\w.(])", bare)}
                nested = (tokens & upper_metrics) - {xname.upper()}
                if nested and re.search(AGGREGATES, bare, re.I):
                    rep.add("V037", f"metric '{xname}' [{dialect}] appears to aggregate other metric(s) {sorted(nested)}; "
                                    "Snowflake derived metrics may not aggregate metrics", xpath)
        summary.append({"model": mname, "datasets": len(datasets),
                        "fields": sum(len(v) for v in fields_by_ds.values()),
                        "relationships": len(rel_names), "metrics": metric_names})
    rep.details["models"] = summary


# -------------------------------------------------------------- embed / safety
def embedded_blocks(sql: str) -> list[str]:
    return re.findall(re.escape(BEGIN) + r"\n.*?\n" + re.escape(END), sql, re.S)


def cmd_embed_check(rep: Report, yaml_path: str, sql_path: str) -> None:
    sql, source = read_text(sql_path), read_text(yaml_path).rstrip("\n")
    want = {str(m.get("name")).upper() for m in models(yaml.safe_load(source) or {})}
    matches = []
    for block in embedded_blocks(sql):
        names = {str(m.get("name")).upper() for m in models(yaml.safe_load(block) or {})}
        if names & want:
            matches.append(block)
    if len(matches) != 1:
        rep.add("E001", f"expected exactly 1 embedded block for model(s) {sorted(want)} in {sql_path}, found {len(matches)}")
        return
    block = matches[0]
    if block[len(BEGIN) + 1:-(len(END) + 1)] != source:
        rep.add("E002", f"YAML embedded in {sql_path} differs from {yaml_path}")
        return
    rep.details["registry_yaml_sha256"] = hashlib.sha256(block.encode("utf-8")).hexdigest()


def cmd_sql_safety(rep: Report, sql_path: str, targets: set[str], allowed_models: set[str]) -> None:
    text = read_text(sql_path)
    code = "\n".join(line.split("--", 1)[0] for line in text.splitlines())
    checks = ((r"\bDROP\s+", "Q001", "DROP"), (r"\bCREATE\s+OR\s+REPLACE\b", "Q002", "CREATE OR REPLACE"),
              (r"\bALTER\s+(TABLE|VIEW|SEMANTIC|WAREHOUSE|SCHEMA|DATABASE|ACCOUNT|USER|ROLE)\b", "Q003", "ALTER"),
              (r"\bTRUNCATE\b", "Q004", "TRUNCATE"), (r"\bDELETE\s+FROM\b", "Q005", "DELETE"),
              (r"\b(GRANT|REVOKE)\b", "Q006", "GRANT/REVOKE"),
              (r"\bCREATE\s+(USER|ROLE|RESOURCE\s+MONITOR|WAREHOUSE|DATABASE|INTEGRATION|NETWORK\s+POLICY)\b", "Q007", "account-level CREATE"))
    for pat, code_id, what in checks:
        for mm in re.finditer(pat, code, re.I):
            rep.add(code_id, f"forbidden {what}", f"line {line_of(code, mm.start())}")
    write = re.compile(r"\b(CREATE\s+(?:TABLE|VIEW|SCHEMA|SEMANTIC\s+VIEW)(?:\s+IF\s+NOT\s+EXISTS)?|INSERT\s+INTO|MERGE\s+INTO|UPDATE)\s+([\w$.\"]+)", re.I)
    for mm in write.finditer(code):
        target = mm.group(2).replace('"', "").upper()
        for prot in PROTECTED_WRITE_SCHEMAS:
            if target.startswith(prot + "."):
                rep.add("Q010", f"write to protected schema {prot}: {mm.group(1).split()[0].upper()} {target}",
                        f"line {line_of(code, mm.start())}")
    imports = list(re.finditer(r"SYSTEM\$CREATE_SEMANTIC_VIEW_FROM_(?:OSSIE|OSI)_YAML\s*\(\s*'([^']*)'", code, re.I))
    for mm in imports:
        if mm.group(1).upper() not in targets:
            rep.add("Q020", f"Ossie import into non-allowed schema {mm.group(1)!r} (allowed: {sorted(targets)})",
                    f"line {line_of(code, mm.start())}")
    names = []
    for block in embedded_blocks(text):
        for m in models(yaml.safe_load(block) or {}):
            n = str(m.get("name", "")).upper()
            names.append(n)
            if n in DENIED_MODEL_NAMES:
                rep.add("Q021", f"embedded model name {n!r} is a protected view and can never be an import target")
            elif n not in allowed_models:
                rep.add("Q022", f"embedded model name {n!r} is not allow-listed ({sorted(allowed_models)})")
    for n in re.findall(r"'([A-Z0-9_]+)'\s*,\s*1\s*,\s*0\s*,\s*'i'\)", code):  # rename targets in REGEXP_REPLACE
        if n.upper() in DENIED_MODEL_NAMES:
            rep.add("Q021", f"rename target {n!r} is a protected view")
    rep.details.update({"import_calls": len(imports), "embedded_models": names,
                        "allowed_import_targets": sorted(targets), "allowed_models": sorted(allowed_models)})


# ---------------------------------------------------------------------- simulate
def cmd_simulate(rep: Report, yaml_path: str, sql_path: str, expect: str | None) -> None:
    sql, doc = read_text(sql_path), load_yaml(yaml_path)
    db = sqlite3.connect(":memory:")
    got: dict[str, Any] = {}
    for m in models(doc):
        for ds in dicts(m.get("datasets")):
            table = str(ds["source"]).split(".")[-1]
            seed = re.search(r"MERGE INTO\s+\S*" + re.escape(table) + r"\b.*?FROM VALUES\s*(.*?)\)\s*s\b", sql, re.S | re.I)
            ddl = re.search(r"CREATE TABLE IF NOT EXISTS\s+\S*" + re.escape(table) + r"\s*\((.*?)\)\s*COMMENT", sql, re.S | re.I)
            if not seed or not ddl:
                rep.add("M001", f"no seed MERGE / CREATE TABLE found for {table}")
                continue
            cols = [ln.strip().split()[0] for ln in ddl.group(1).strip().split("\n")]
            db.execute(f"CREATE TABLE {ds['name']} ({', '.join(cols)})")
            db.execute(f"INSERT INTO {ds['name']} VALUES {seed.group(1).strip()}")
        for met in dicts(m.get("metrics")):
            expr = dialects(met.get("expression")).get("ANSI_SQL")
            if not expr:
                rep.add("M002", f"metric {met.get('name')} has no ANSI_SQL expression to simulate", severity="warning")
                continue
            src = sorted({d for d, _ in QUALIFIED_REF.findall(strip_sql_strings(expr))})
            got[met["name"]] = db.execute(f"SELECT {expr} FROM {', '.join(src)}").fetchone()[0]
    rep.details["simulated"] = got
    if expect:
        want = {k.strip(): int(v) for k, v in (kv.split("=") for kv in expect.split(","))}
        rep.details["expected"] = want
        for k, v in want.items():
            if got.get(k) != v:
                rep.add("M010", f"{k}: expected {v}, simulated {got.get(k)}")


# ----------------------------------------------------------------------- compare
def _find_extension_metric(obj: Any, name: str) -> bool:
    """True if extension data contains {"metrics": [{"name": <name>, ...}]} at any depth.

    Extension `data` is usually a JSON *string*, so strings are decoded recursively.
    A bare mention of the name in text does not count.
    """
    if isinstance(obj, str):
        s = obj.strip()
        if not s or s[0] not in "[{":
            return False
        try:
            return _find_extension_metric(json.loads(s), name)
        except ValueError:
            return False
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k.lower() == "metrics" and isinstance(v, list) and any(
                    isinstance(x, dict) and str(x.get("name", "")).upper() == name for x in v):
                return True
            if _find_extension_metric(v, name):
                return True
        return False
    if isinstance(obj, list):
        return any(_find_extension_metric(v, name) for v in obj)
    return False


def _model_index(doc: dict) -> dict[str, dict]:
    return {str(m.get("name", "")).upper(): m for m in models(doc)}


def cmd_compare(rep: Report, a_path: str, b_path: str, mode: str) -> None:
    a, b = load_yaml(a_path), load_yaml(b_path)
    for doc, path in ((a, a_path), (b, b_path)):
        names = [str(m.get("name", "")).upper() for m in models(doc)]
        for dup in sorted({n for n in names if names.count(n) > 1}):
            rep.add("C002", f"model name {dup} appears {names.count(dup)} times in {path}; the comparison "
                            "would silently keep only the last one")
    if rep.errors:
        return
    am, bm = _model_index(a), _model_index(b)
    rep.details["mode"] = mode
    metric_rows, changes = [], []
    for name, ma in am.items():
        mb = bm.get(name)
        if mb is None and mode == "export" and len(bm) == 1:
            mb = next(iter(bm.values()))          # export may rename the model; compare the only one
            changes.append(f"model name {name} -> {mb.get('name')}")
        if mb is None:
            rep.add("C001", f"model {name} missing from {b_path}")
            continue
        native_b = {str(x.get("name")).upper(): x for x in dicts(mb.get("metrics"))}
        ext_scopes = [mb.get("custom_extensions")] + [ds.get("custom_extensions") for ds in dicts(mb.get("datasets"))]
        for met in dicts(ma.get("metrics")):
            mn = str(met.get("name")).upper()
            want = norm_expr(snowflake_expr(met.get("expression")))
            if mn in native_b:
                lost_dialects = set(dialects(met.get("expression"))) - set(dialects(native_b[mn].get("expression")))
                if lost_dialects:
                    rep.add("C013", f"{name}.{mn}: dialect(s) {sorted(lost_dialects)} not present in {b_path} "
                                    "(portability loss, not a Snowflake semantic change)", severity="warning")
                got = norm_expr(snowflake_expr(native_b[mn].get("expression")))
                if got == want:
                    status = "NATIVE_EQUAL"
                else:
                    status = "NATIVE_CHANGED"
                    rep.add("C010", f"{name}.{mn}: expression changed: {snowflake_expr(native_b[mn].get('expression'))!r}",
                            severity="error" if mode == "export" else "warning")
                    changes.append(f"metric {mn} expression changed")
            elif any(_find_extension_metric(s, mn) for s in ext_scopes if s):
                status = "EXTENSION_ONLY"
                rep.add("C011", f"{name}.{mn}: present only inside custom_extensions — NOT a native, queryable metric")
                changes.append(f"metric {mn} demoted to extension")
            else:
                status = "LOST"
                rep.add("C012", f"{name}.{mn}: missing")
                changes.append(f"metric {mn} removed")
            metric_rows.append({"model": name, "metric": mn, "status": status})
        added = set(native_b) - {str(x.get("name")).upper() for x in dicts(ma.get("metrics"))}
        for mn in sorted(added):
            changes.append(f"metric {mn} added")
            metric_rows.append({"model": name, "metric": mn, "status": "ADDED"})

        def ds_map(m: dict) -> dict[str, set[str]]:
            return {str(d.get("name")).upper(): {str(f.get("name")).upper() for f in dicts(d.get("fields"))}
                    for d in dicts(m.get("datasets"))}
        da, db_ = ds_map(ma), ds_map(mb)
        for ds in sorted(set(da) | set(db_)):
            if ds not in db_:
                rep.add("C020", f"{name}: dataset {ds} missing in {b_path}")
                changes.append(f"dataset {ds} removed")
            elif ds not in da:
                changes.append(f"dataset {ds} added")
            else:
                if da[ds] - db_[ds]:
                    rep.add("C021", f"{name}.{ds}: fields missing: {sorted(da[ds] - db_[ds])}",
                            severity="error" if mode == "export" else "warning")
                    changes.append(f"{ds} fields removed {sorted(da[ds] - db_[ds])}")
                if db_[ds] - da[ds]:
                    changes.append(f"{ds} fields added {sorted(db_[ds] - da[ds])}")
                sev = "error" if mode == "export" else "warning"
                dsa = next(d for d in dicts(ma.get("datasets")) if str(d.get("name")).upper() == ds)
                dsb = next(d for d in dicts(mb.get("datasets")) if str(d.get("name")).upper() == ds)
                pka = sorted(c.upper() for c in strs(dsa.get("primary_key")))
                pkb = sorted(c.upper() for c in strs(dsb.get("primary_key")))
                if pka != pkb:
                    rep.add("C023", f"{name}.{ds}: primary key {pka} -> {pkb}", severity=sev)
                    changes.append(f"{ds} primary key changed")

                def roles(d: dict) -> dict[str, str]:
                    out = {}
                    for f in dicts(d.get("fields")):
                        dim = f.get("dimension")
                        out[str(f.get("name")).upper()] = ("fact" if dim is None else
                                                           "time_dimension" if (dim or {}).get("is_time") else "dimension")
                    return out
                ra_, rb_ = roles(dsa), roles(dsb)
                for fname in sorted(set(ra_) & set(rb_)):
                    if ra_[fname] != rb_[fname]:
                        rep.add("C022", f"{name}.{ds}.{fname}: role {ra_[fname]} -> {rb_[fname]}", severity=sev)
                        changes.append(f"{ds}.{fname} role changed")

        def rel_set(m: dict) -> set[tuple]:
            return {(str(r.get("from")).upper(), str(r.get("to")).upper(),
                     tuple(c.upper() for c in strs(r.get("from_columns"))),
                     tuple(c.upper() for c in strs(r.get("to_columns")))) for r in dicts(m.get("relationships"))}
        ra, rb = rel_set(ma), rel_set(mb)
        for r in sorted(ra - rb):
            rep.add("C030", f"{name}: relationship {r[0]}->{r[1]} {list(r[2])}->{list(r[3])} missing in {b_path}",
                    severity="error" if mode == "export" else "warning")
            changes.append(f"relationship {r[0]}->{r[1]} removed")
        for r in sorted(rb - ra):
            changes.append(f"relationship {r[0]}->{r[1]} added")
    rep.details["metrics"] = metric_rows
    rep.details["changes"] = changes
    rep.details["equivalent"] = not changes and not rep.errors
    for row in metric_rows:
        print(f"  {row['model']:<26} {row['metric']:<28} {row['status']}")


# ----------------------------------------------------------------------- results
def cmd_results(rep: Report, path: str, batch_version: str | None, tests: list[str]) -> None:
    raw = read_text(path)
    rows: list[dict[str, str]]
    if path.lower().endswith(".json"):
        data = json.loads(raw)
        rows = data if isinstance(data, list) else data.get("rows", [])
    else:
        rows = list(csv.DictReader(raw.splitlines()))
    if not rows:
        raise ToolError(f"{path}: no rows")
    norm = [{k.strip().upper(): (v or "").strip() for k, v in r.items() if k} for r in rows]
    if batch_version:
        norm = [r for r in norm if r.get("BATCH_VERSION", batch_version) == batch_version]
    latest: dict[str, dict[str, str]] = {}
    for r in norm:                         # keep the latest row per test
        tid = r.get("TEST_ID", "")
        if tid and (tid not in latest or r.get("RUN_AT", "") >= latest[tid].get("RUN_AT", "")):
            latest[tid] = r
    table = []
    for tid in tests:
        r = latest.get(tid)
        status = r.get("STATUS", "?") if r else "MISSING"
        table.append({"test_id": tid, "test_name": r.get("TEST_NAME", "") if r else "", "status": status,
                      "detail": (r.get("DETAIL", "") if r else "")[:300]})
        if status != "PASS":
            rep.add("R001", f"{tid} latest status is {status}", tid)
        print(f"  {tid}  {status:<8} {table[-1]['test_name']}")
    passed = sum(1 for t in table if t["status"] == "PASS")
    rep.details.update({"tests": table, "passed": passed, "required": len(tests),
                        "verdict": "ROUND-TRIP VERIFIED" if passed == len(tests) else "NOT VERIFIED"})
    print(f"  verdict: {rep.details['verdict']} ({passed}/{len(tests)})")


# -------------------------------------------------------------------------- main
def build_parser() -> argparse.ArgumentParser:
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--json-out", help="write a machine-readable JSON report to this path")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    v = sub.add_parser("validate", parents=[common]); v.add_argument("yaml")
    v.add_argument("--schema"); v.add_argument("--no-schema", action="store_true")
    e = sub.add_parser("embed-check", parents=[common]); e.add_argument("yaml"); e.add_argument("sql")
    s = sub.add_parser("sql-safety", parents=[common]); s.add_argument("sql")
    s.add_argument("--allow-import-target", action="append", default=[])
    s.add_argument("--allow-model", action="append", default=[])
    m = sub.add_parser("simulate", parents=[common]); m.add_argument("yaml"); m.add_argument("sql"); m.add_argument("--expect")
    c = sub.add_parser("compare", parents=[common]); c.add_argument("a"); c.add_argument("b")
    c.add_argument("--mode", choices=["export", "version"], default="export")
    d = sub.add_parser("diff", parents=[common]); d.add_argument("a"); d.add_argument("b")
    r = sub.add_parser("results", parents=[common]); r.add_argument("log")
    r.add_argument("--batch-version"); r.add_argument("--tests", default=",".join(DEFAULT_TESTS))
    return p


def main(argv: list[str] | None = None) -> int:
    a = build_parser().parse_args(argv)
    inputs = {k: str(v) for k, v in vars(a).items() if k not in ("cmd", "json_out") and v not in (None, [], False)}
    rep = Report(a.cmd, inputs)
    try:
        if a.cmd == "validate":
            cmd_validate(rep, a.yaml, a.schema, a.no_schema)
        elif a.cmd == "embed-check":
            cmd_embed_check(rep, a.yaml, a.sql)
        elif a.cmd == "sql-safety":
            cmd_sql_safety(rep, a.sql, {t.upper() for t in a.allow_import_target} or DEFAULT_IMPORT_TARGETS,
                           {n.upper() for n in a.allow_model} or DEFAULT_MODEL_NAMES)
        elif a.cmd == "simulate":
            cmd_simulate(rep, a.yaml, a.sql, a.expect)
        elif a.cmd in ("compare", "diff"):
            cmd_compare(rep, a.a, a.b, getattr(a, "mode", "export"))
        elif a.cmd == "results":
            cmd_results(rep, a.log, a.batch_version, [t.strip() for t in a.tests.split(",") if t.strip()])
        status, code = ("fail", 1) if rep.errors else ("pass", 0)
    except ToolError as exc:
        rep.add("X001", str(exc))
        status, code = "error", 2
    for f in rep.findings:
        print(f"{'FAIL' if f.severity == 'error' else 'WARN'}  [{f.code}] {f.message}" + (f"  ({f.path})" if f.path else ""))
    if "registry_yaml_sha256" in rep.details:
        print(f"registry yaml_sha256 expected in Snowflake: {rep.details['registry_yaml_sha256']}")
    if a.cmd == "validate" and "schema" in rep.details:
        print(f"official schema: {rep.details['schema']}")
    print(f"{a.cmd}: {status.upper()}" + (f" ({len(rep.errors)} error(s))" if rep.errors else ""))
    if a.json_out:
        Path(a.json_out).write_text(json.dumps(rep.to_dict(status), indent=2, default=str) + "\n", encoding="utf-8")
    return code


if __name__ == "__main__":
    sys.exit(main())
