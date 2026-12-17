"""W3C R2RML mappings: parsing, consistency checks, and a small evaluator used by tests and the
model bridge.

There are two mappings because the two data sources really differ:
- `ontology/mappings.r2rml.ttl` describes the live Snowflake schema (INCIDENT_TITLE, and the
  relationship view's SOURCE_CLASS / SOURCE_ID / RELATIONSHIP / TARGET_CLASS / TARGET_ID, where a
  `supports` row is the inverse of `runsOn`);
- `ontology/mappings.fixture.r2rml.ttl` describes the labelled local fixture (TITLE and the
  older SOURCE_ENTITY_* names).
The backend serves the one that matches its data source.

The mapping is checked against three other sources of truth:
- the ontology: classes, properties, and domain/range via the IRI templates;
- the data contract (`contracts.py`): every column is verified, a candidate, or unknown;
- the relationship vocabulary: SQL code filters must equal `rev:relationshipCode`, and type
  filters must equal the backend's accepted spellings.

The evaluator is not a general R2RML processor. It handles exactly the constructs this file
uses (rr:tableName, simple rr:sqlQuery filters of the form `UPPER(col) IN (...)`, rr:column,
rr:template, rr:class and rr:datatype), so tests can prove that the mapping and the backend's
RDF view agree.
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import quote

from rdflib import RDF, RDFS, XSD, Graph, Literal, Namespace, URIRef
from rdflib.term import Node as RdfNode

from ..contracts import (
    ENTITY_TABLES,
    RELATIONSHIP_CANDIDATES,
    RELATIONSHIP_VERIFIED_COLUMNS,
    RELATIONSHIPS_TABLE,
    TYPE_ALIASES,
)
from .graph import GraphFinding
from .ontology import Ontology
from .shacl import DATA, REV, _timestamp

RR = Namespace("http://www.w3.org/ns/r2rml#")
DATATYPE_PREDICATES = {str(REV.entityId), str(REV.severity), str(REV.status), str(REV.openedAt), str(RDFS.label)}

TEMPLATE_RE = re.compile(r"^" + re.escape(str(DATA)) + r"([A-Za-z]+)/\{([A-Za-z0-9_]+)\}$")
IN_RE = re.compile(r"UPPER\(\s*([A-Za-z0-9_]+)\s*\)\s+IN\s*\(([^)]*)\)", re.I)
FROM_RE = re.compile(r"\bFROM\s+([A-Za-z0-9_.\"]+)", re.I)
SELECT_RE = re.compile(r"^\s*SELECT\s+(.*?)\s+FROM\b", re.I | re.S)


@dataclass
class ObjectMapSpec:
    predicate: str  # full IRI
    column: str | None = None
    template: str | None = None
    datatype: str | None = None


@dataclass
class TriplesMapSpec:
    name: str
    label: str
    table: str | None  # rr:tableName
    sql: str | None  # rr:sqlQuery
    subject_template: str
    subject_class: str | None  # ontology class local name (rr:class)
    objects: list[ObjectMapSpec] = field(default_factory=list)

    @property
    def subject_template_class(self) -> str | None:
        return template_class(self.subject_template)

    @property
    def source_table(self) -> str | None:
        """Fully qualified table read by this map (tableName, or the FROM of its query)."""
        if self.table:
            return self.table.replace('"', "").upper()
        m = FROM_RE.search(self.sql or "")
        return m.group(1).replace('"', "").upper() if m else None

    def filters(self) -> dict[str, list[str]]:
        """`UPPER(col) IN ('A', 'B')` filters of a relationship query, keyed by column."""
        out: dict[str, list[str]] = {}
        for col, values in IN_RE.findall(self.sql or ""):
            out[col.upper()] = [v.strip().strip("'").upper() for v in values.split(",") if v.strip()]
        return out


@dataclass
class ColumnUse:
    map: str
    table: str
    column: str
    status: str  # verified | candidate | unknown


@dataclass
class MappingReport:
    maps: list[TriplesMapSpec]
    findings: list[GraphFinding]
    columns: list[ColumnUse]

    @property
    def conforms(self) -> bool:
        return not any(f.severity == "error" for f in self.findings)


def _local(term: RdfNode | None) -> str | None:
    if term is None:
        return None
    text = str(term)
    return text.rsplit("#", 1)[-1].rsplit("/", 1)[-1]


def short(iri: str) -> str:
    for ns, prefix in ((str(REV), "rev:"), (str(RDFS), "rdfs:"), (str(XSD), "xsd:")):
        if iri.startswith(ns):
            return prefix + iri[len(ns) :]
    return iri


def parse_mapping(text: str) -> list[TriplesMapSpec]:
    g = Graph()
    g.parse(data=text, format="turtle")
    maps: list[TriplesMapSpec] = []
    for tm in sorted(set(g.subjects(RDF.type, RR.TriplesMap)), key=str):
        lt = g.value(tm, RR.logicalTable)
        sm = g.value(tm, RR.subjectMap)
        objects: list[ObjectMapSpec] = []
        for pom in g.objects(tm, RR.predicateObjectMap):
            om = g.value(pom, RR.objectMap)
            for pred in g.objects(pom, RR.predicate):
                objects.append(
                    ObjectMapSpec(
                        predicate=str(pred),
                        column=None if om is None or g.value(om, RR.column) is None else str(g.value(om, RR.column)),
                        template=None
                        if om is None or g.value(om, RR.template) is None
                        else str(g.value(om, RR.template)),
                        datatype=None
                        if om is None or g.value(om, RR.datatype) is None
                        else str(g.value(om, RR.datatype)),
                    )
                )
        objects.sort(key=lambda o: (o.predicate, o.column or "", o.template or ""))
        table = g.value(lt, RR.tableName) if lt is not None else None
        sql = g.value(lt, RR.sqlQuery) if lt is not None else None
        template = g.value(sm, RR.template) if sm is not None else None
        maps.append(
            TriplesMapSpec(
                name=_local(tm) or str(tm),
                label=str(g.value(tm, RDFS.label) or _local(tm)),
                table=None if table is None else str(table),
                sql=None if sql is None else str(sql).strip(),
                subject_template="" if template is None else str(template),
                subject_class=_local(g.value(sm, RR["class"])) if sm is not None else None,
                objects=objects,
            )
        )
    return maps


def template_class(template: str | None) -> str | None:
    m = TEMPLATE_RE.match(template or "")
    return m.group(1) if m else None


def _template_columns(template: str | None) -> list[str]:
    return re.findall(r"\{([A-Za-z0-9_]+)\}", template or "")


def column_status(table_fqn: str | None, column: str) -> str:
    """verified | candidate | unknown, against contracts.py."""
    if not table_fqn:
        return "unknown"
    bare = table_fqn.split(".")[-1].upper()
    col = column.upper()
    for t in ENTITY_TABLES.values():
        if t.table == bare:
            if col in t.verified_columns:
                return "verified"
            return "candidate" if col in (*t.id_columns, *t.label_columns) else "unknown"
    if bare == RELATIONSHIPS_TABLE:
        if col in RELATIONSHIP_VERIFIED_COLUMNS:
            return "verified"
        return "candidate" if any(col in c for c in RELATIONSHIP_CANDIDATES.values()) else "unknown"
    return "unknown"


def _aliases(class_name: str) -> list[str]:
    return sorted(k for k, v in TYPE_ALIASES.items() if v == class_name)


def validate_mapping(maps: list[TriplesMapSpec], onto: Ontology) -> MappingReport:
    findings: list[GraphFinding] = []
    columns: list[ColumnUse] = []

    def err(code: str, msg: str, subject: str, severity: str = "error") -> None:
        findings.append(GraphFinding(code, severity, msg, subject))

    mapped_props: set[str] = set()
    mapped_tables: dict[str, str] = {}
    for m in maps:
        table = m.source_table
        subj_cls = m.subject_template_class
        if subj_cls is None:
            err("R003", f"subject template {m.subject_template!r} is not {DATA}<Class>/{{COLUMN}}", m.name)
        elif subj_cls not in onto.classes:
            err("R001", f"subject template names unknown class {subj_cls}", m.name)
        if m.subject_class is not None:
            if m.subject_class not in onto.classes:
                err("R001", f"rr:class {m.subject_class} is not an ontology class", m.name)
            elif subj_cls and subj_cls != m.subject_class:
                err("R003", f"subject template class {subj_cls} differs from rr:class {m.subject_class}", m.name)
            if m.table and m.subject_class in onto.classes:
                mapped_tables[m.subject_class] = (table or "").upper()

        used_cols = [*_template_columns(m.subject_template)]
        for o in m.objects:
            used_cols += [o.column] if o.column else _template_columns(o.template)
            pred_local = _local(URIRef(o.predicate)) or ""
            prop = onto.properties.get(pred_local) if o.predicate.startswith(str(REV)) else None
            if prop is not None:
                mapped_props.add(prop.name)
                if prop.inferred_only:
                    err(
                        "R009",
                        f"{short(o.predicate)} is inferred-only: only the reasoner may produce it",
                        m.name,
                    )
                if o.template is None:
                    err("R002", f"object property {short(o.predicate)} must map to an IRI template", m.name)
                    continue
                target = template_class(o.template)
                if target is None or target not in onto.classes:
                    err("R004", f"object template {o.template!r} does not name an ontology class", m.name)
                elif prop.range and not onto.is_a(target, prop.range):
                    err("R004", f"{short(o.predicate)} range is {prop.range}, template points to {target}", m.name)
                if subj_cls in onto.classes and prop.domain and not onto.is_a(subj_cls or "", prop.domain):
                    err("R003", f"{short(o.predicate)} domain is {prop.domain}, subject is {subj_cls}", m.name)
            elif o.predicate not in DATATYPE_PREDICATES:
                err(
                    "R002",
                    f"predicate {short(o.predicate)} is neither an ontology property nor a known attribute",
                    m.name,
                )
            elif o.template is not None:
                err("R002", f"attribute {short(o.predicate)} should map a column, not an IRI template", m.name)

        if m.sql is not None:
            filters = m.filters()
            sel = SELECT_RE.match(m.sql)
            if sel:
                used_cols += [c.strip().upper() for c in sel.group(1).split(",")]
            used_cols += list(filters)
            props = [
                onto.properties[p] for p in (_local(URIRef(o.predicate)) for o in m.objects) if p in onto.properties
            ]
            target_cls = next((c for o in m.objects if (c := template_class(o.template))), None)
            # A map whose subject comes from the row's *target* id reads the inverse direction:
            # `X supports Y` asserts `Y runsOn X`, so it must filter on the property's inverse codes
            # and swap the source and target types.
            subject_cols = set(_template_columns(m.subject_template))
            inverse = bool(subject_cols & set(RELATIONSHIP_CANDIDATES["target_id"]))
            prop = props[0] if props else None
            codes = (prop.inverse_codes if inverse else prop.relationship_codes) if prop else []
            src_cls, tgt_cls = (target_cls, subj_cls) if inverse else (subj_cls, target_cls)
            want = {
                "relationship": sorted(codes),
                "source_type": _aliases(src_cls or ""),
                "target_type": _aliases(tgt_cls or ""),
            }
            for role, expected in want.items():
                cols = [c for c in filters if c in RELATIONSHIP_CANDIDATES[role]]
                if len(cols) != 1:
                    err("R006", f"expected one {role} filter, found {cols or 'none'}", m.name)
                    continue
                got = sorted(filters[cols[0]])
                if got != expected:
                    err("R006", f"{cols[0]} filter {got} should be {expected}", m.name)

        for col in dict.fromkeys(c.upper() for c in used_cols):
            status = column_status(table, col)
            columns.append(ColumnUse(m.name, table or "?", col, status))
            if status == "unknown":
                err("R005", f"column {col} of {table} is not in the data contract", m.name)

    for name, k in onto.classes.items():
        if k.source_table:
            mapped = mapped_tables.get(name)
            if mapped is None:
                err("R007", f"class {name} has rev:sourceTable {k.source_table} but no TriplesMap", name)
            elif mapped != k.source_table.upper():
                err("R007", f"class {name} maps table {mapped}, ontology says {k.source_table}", name)
    for p, spec in onto.properties.items():
        if p not in mapped_props and not spec.inferred_only:
            err("R008", f"object property {p} is not produced by any TriplesMap", p, severity="warning")
    return MappingReport(maps=maps, findings=findings, columns=columns)


def _expand(template: str, row: Mapping[str, Any]) -> URIRef | None:
    values = {}
    for col in _template_columns(template):
        v = row.get(col)
        if v is None or str(v) == "":
            return None  # R2RML: a NULL in a template produces no term
        values[col] = quote(str(v), safe="")
    return URIRef(re.sub(r"\{([A-Za-z0-9_]+)\}", lambda m: values[m.group(1)], template))


def _rows_for(m: TriplesMapSpec, tables: Mapping[str, Iterable[Mapping[str, Any]]]) -> list[Mapping[str, Any]]:
    bare = (m.source_table or "").split(".")[-1]
    rows = list(tables.get(bare, []))
    for col, allowed in m.filters().items():
        rows = [r for r in rows if str(r.get(col) or "").strip().upper() in allowed]
    return rows


def apply_mapping(maps: list[TriplesMapSpec], tables: Mapping[str, Iterable[Mapping[str, Any]]]) -> Graph:
    """Evaluate the mapping over in-memory rows keyed by bare table name."""
    g = Graph()
    for m in maps:
        for row in _rows_for(m, tables):
            s = _expand(m.subject_template, row)
            if s is None:
                continue
            if m.subject_class:
                g.add((s, RDF.type, REV[m.subject_class]))
            for o in m.objects:
                obj: URIRef | Literal | None
                if o.template:
                    obj = _expand(o.template, row)
                else:
                    v = row.get(o.column or "")
                    if v is None or str(v).strip() == "":
                        continue
                    obj = _timestamp(v) if o.datatype == str(XSD.dateTime) else Literal(str(v))
                if obj is not None:
                    g.add((s, URIRef(o.predicate), obj))
    return g
