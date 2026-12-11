"""Model bridge: ontology class ↔ Snowflake table and columns (R2RML) ↔ Apache Ossie datasets,
fields and metrics. Everything here is read from Git, so the bridge needs no data source."""

from __future__ import annotations

import re
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from ..domain.ontology import Ontology
from ..domain.r2rml import MappingReport, parse_mapping, short, template_class, validate_mapping
from ..errors import ApiError
from ..ossie.library import ModelEntry, dialects_of, parse

IDENT = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
ATTRIBUTE_ORDER = {"rev:entityId": 0, "rdfs:label": 1}


class MappingUnavailable(ApiError):
    status_code = 500
    code = "R2RML_MAPPING_INVALID"


class MappingService:
    def __init__(self, path: Path, ontology: Ontology) -> None:
        self.path, self.ontology = path, ontology
        self._report: MappingReport | None = None
        self._lock = threading.Lock()

    def report(self) -> MappingReport:
        with self._lock:
            if self._report is None:
                try:
                    maps = parse_mapping(self.path.read_text(encoding="utf-8"))
                except Exception as exc:  # rdflib raises several parser exception types
                    raise MappingUnavailable(
                        "The R2RML mapping could not be parsed.", details={"path": self.path.name}
                    ) from exc
                self._report = validate_mapping(maps, self.ontology)
            return self._report


@dataclass
class _Column:
    predicate: str
    column: str
    datatype: str | None
    status: str


def _ossie_datasets(entries: list[ModelEntry], table: str, columns: dict[str, str]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for e in entries:
        try:
            doc = parse(e.text)
        except ApiError:
            continue  # invalid models are reported by the Studio, not here
        for model in doc.get("semantic_model") or []:
            if not isinstance(model, dict):
                continue
            for ds in model.get("datasets") or []:
                if not isinstance(ds, dict) or str(ds.get("source", "")).upper() != table.upper():
                    continue
                fields = []
                for f in ds.get("fields") or []:
                    if not isinstance(f, dict):
                        continue
                    exprs = dialects_of(f.get("expression"))
                    expr = exprs.get("SNOWFLAKE") or next(iter(exprs.values()), "")
                    col = expr.strip().upper() if IDENT.match(expr.strip()) else None
                    fields.append(
                        {
                            "name": str(f.get("name")),
                            "expression": expr,
                            "is_time": bool((f.get("dimension") or {}).get("is_time")),
                            "column": col,
                            "predicate": columns.get(col) if col else None,
                        }
                    )
                out.append(
                    {
                        "model_id": e.id,
                        "location": e.location,
                        "model": str(model.get("name")),
                        "dataset": str(ds.get("name")),
                        "source": str(ds.get("source")),
                        "fields": fields,
                        "metrics": [str(m.get("name")) for m in model.get("metrics") or [] if isinstance(m, dict)],
                    }
                )
    return out


def build_bridge(onto: Ontology, report: MappingReport, entries: list[ModelEntry]) -> list[dict[str, Any]]:
    status = {(c.map, c.column): c.status for c in report.columns}
    classes: list[dict[str, Any]] = []
    for m in report.maps:
        if not m.table or not m.subject_class:
            continue
        attrs: list[_Column] = []
        relations: list[dict[str, Any]] = []
        for o in m.objects:
            if o.column:
                attrs.append(
                    _Column(
                        short(o.predicate),
                        o.column.upper(),
                        o.datatype and short(o.datatype),
                        status.get((m.name, o.column.upper()), "unknown"),
                    )
                )
            elif o.template:
                cols = re.findall(r"\{([A-Za-z0-9_]+)\}", o.template)
                relations.append(
                    {
                        "property": short(o.predicate),
                        "target_class": template_class(o.template),
                        "triples_map": m.name,
                        "source": "foreign_key",
                        "columns": cols,
                        "column_status": [status.get((m.name, c.upper()), "unknown") for c in cols],
                        "codes": [],
                    }
                )
        for r in report.maps:
            if r.sql is None or r.subject_template_class != m.subject_class:
                continue
            for o in r.objects:
                relations.append(
                    {
                        "property": short(o.predicate),
                        "target_class": template_class(o.template),
                        "triples_map": r.name,
                        "source": "relationship_table",
                        "columns": ["SOURCE_ENTITY_ID", "TARGET_ENTITY_ID"],
                        "column_status": [
                            status.get((r.name, c), "unknown") for c in ("SOURCE_ENTITY_ID", "TARGET_ENTITY_ID")
                        ],
                        "codes": r.filters().get("RELATIONSHIP_TYPE", []),
                    }
                )
        column_predicates = {a.column: a.predicate for a in attrs}
        for rel in relations:
            if rel["source"] == "foreign_key":
                for c in rel["columns"]:
                    column_predicates.setdefault(c.upper(), rel["property"])
        k = onto.classes[m.subject_class]
        classes.append(
            {
                "class_name": m.subject_class,
                "label": k.label,
                "ancestors": onto.ancestors(m.subject_class),
                "triples_map": m.name,
                "table": m.source_table,
                "subject_template": m.subject_template,
                "attributes": [
                    a.__dict__ for a in sorted(attrs, key=lambda a: (ATTRIBUTE_ORDER.get(a.predicate, 9), a.predicate))
                ],
                "relationships": sorted(relations, key=lambda r: (r["property"], r["triples_map"])),
                "ossie": _ossie_datasets(entries, m.source_table or "", column_predicates),
                "findings": [f.__dict__ for f in report.findings if f.subject in (m.name, m.subject_class)],
            }
        )
    order = {"Department": 0, "Application": 1, "CloudResource": 2, "Incident": 3}
    return sorted(classes, key=lambda c: (order.get(c["class_name"], 9), c["class_name"]))
