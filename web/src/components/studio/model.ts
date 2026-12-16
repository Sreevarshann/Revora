/**
 * Pure helpers for Semantic Studio: reading Ossie documents, grouping structural diffs and
 * turning Snowflake's DESCRIBE SEMANTIC VIEW rows into tables, dimensions and metrics.
 * Nothing here invents data; every value comes from an API response.
 */
import type { Change, ModelEntry } from "@/lib/api/types";
import { statusOf, type ObjectStatus } from "@/lib/ossie/summary";

/* ── Ossie documents ───────────────────────────────────────────────────── */

export type Dialect = { dialect?: string; expression?: string };
export type Expr = { dialects?: Dialect[] } | undefined;
export type OssieField = { name?: string; expression?: Expr; dimension?: { is_time?: boolean } | null; description?: string };
export type OssieDataset = { name?: string; source?: string; primary_key?: string[]; fields?: OssieField[]; description?: string; custom_extensions?: unknown };
export type OssieRelationship = { name?: string; from?: string; to?: string; from_columns?: string[]; to_columns?: string[] };
export type OssieMetric = { name?: string; description?: string; expression?: Expr };
export type OssieModel = {
  name?: string;
  description?: string;
  datasets?: OssieDataset[];
  relationships?: OssieRelationship[];
  metrics?: OssieMetric[];
  custom_extensions?: unknown;
};

export function semanticModels(document: unknown): OssieModel[] {
  const list = (document as { semantic_model?: unknown } | null)?.semantic_model;
  return Array.isArray(list) ? (list as OssieModel[]) : [];
}

/** "unresolved_incidents" or "UNRESOLVED_INCIDENTS" → "Unresolved incidents". */
export function humanise(name: string | null | undefined): string {
  const words = String(name ?? "").replace(/[_\s]+/g, " ").trim().toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : "";
}

/** The plain role of a field: a category to group by, a point in time, or a number to add up. */
export function fieldRole(f: OssieField): "category" | "time" | "number" {
  if (f.dimension && typeof f.dimension === "object") return f.dimension.is_time ? "time" : "category";
  return "number";
}

/** The expression for one dialect, preferring Snowflake. */
export function preferredExpression(expr: Expr): Dialect | undefined {
  const ds = expr?.dialects ?? [];
  return ds.find((d) => d.dialect === "SNOWFLAKE") ?? ds[0];
}

/**
 * The metric used to illustrate "one definition": the unresolved-incidents metric when the
 * model has one (it is the clearest business example), otherwise the first metric.
 */
export function featuredMetric(metrics: OssieMetric[]): OssieMetric | undefined {
  return (
    metrics.find((m) => /^unresolved_incidents$/i.test(m.name ?? "")) ??
    metrics.find((m) => /unresolved/i.test(m.name ?? "")) ??
    metrics[0]
  );
}

/* ── Model library ─────────────────────────────────────────────────────── */

export interface Lineage {
  /** The Git entry the definition is written in. */
  git: ModelEntry;
  /** Model name shared by every copy. */
  name: string;
  /** Snowflake copies of the same model: captured exports and registry revisions. */
  snowflake: ModelEntry[];
}

const metricsOf = (e: ModelEntry, name: string) => e.models.find((m) => m.name === name)?.metrics;

/**
 * Where one model lives: its Git source and the Snowflake copies that carry the same name.
 * SERVICE_HEALTH_V2 is preferred because it is the governed production model.
 */
export function lineageFor(entries: ModelEntry[], prefer = "SERVICE_HEALTH_V2"): Lineage | null {
  const gits = entries.filter((e) => e.origin === "git" && e.models.length > 0);
  const git = gits.find((e) => e.models.some((m) => m.name === prefer)) ?? gits[0];
  const name = git?.models.find((m) => m.name === prefer)?.name ?? git?.models[0]?.name;
  if (!git || !name) return null;
  const snowflake = entries.filter((e) => e.origin !== "git" && e.models.some((m) => m.name === name));
  return { git, name, snowflake };
}

/** True when every Snowflake copy declares the same number of metrics as Git. Null with no copies. */
export function sameMetricCount(l: Lineage): boolean | null {
  if (l.snowflake.length === 0) return null;
  const n = metricsOf(l.git, l.name);
  return l.snowflake.every((e) => metricsOf(e, l.name) === n);
}

/* ── Structural diffs ──────────────────────────────────────────────────── */

export const GROUP_ORDER = ["metric", "field", "relationship", "dataset", "model"] as const;
export const GROUP_LABEL: Record<string, string> = {
  metric: "Metrics",
  field: "Fields",
  relationship: "Relationships",
  dataset: "Datasets",
  model: "Model",
};

export interface ChangeGroup {
  type: string;
  label: string;
  changes: (Change & { status: ObjectStatus })[];
}

/** Changes grouped by the kind of object they touch, metrics first, preserving backend order. */
export function groupChanges(changes: Change[]): ChangeGroup[] {
  const by = new Map<string, ChangeGroup>();
  for (const c of changes) {
    const type = c.object_type || "other";
    const g = by.get(type) ?? { type, label: GROUP_LABEL[type] ?? humanise(type), changes: [] };
    g.changes.push({ ...c, status: statusOf(c) });
    by.set(type, g);
  }
  const rank = (t: string) => {
    const i = (GROUP_ORDER as readonly string[]).indexOf(t);
    return i < 0 ? GROUP_ORDER.length : i;
  };
  return [...by.values()].sort((a, b) => rank(a.type) - rank(b.type));
}

/** "total_incidents: description changed" — the object, then the backend's own message. */
export function changeSentence(c: Pick<Change, "path" | "message">): string {
  return `${c.path}: ${c.message}`;
}

/* ── Snowflake DESCRIBE SEMANTIC VIEW ──────────────────────────────────── */

export interface ViewObject {
  kind: string;
  name: string;
  parent: string | null;
  props: Record<string, string>;
}

export interface ViewStructure {
  tables: ViewObject[];
  dimensions: ViewObject[];
  facts: ViewObject[];
  metrics: ViewObject[];
  relationships: ViewObject[];
  comment: string | null;
}

/** Folds DESCRIBE rows (one per property) into one object per (kind, parent, name). */
export function describeView(rows: Record<string, unknown>[]): ViewStructure {
  const objs = new Map<string, ViewObject>();
  let comment: string | null = null;
  for (const r of rows) {
    const kind = r.object_kind == null ? "" : String(r.object_kind);
    const prop = String(r.property ?? "");
    const value = r.property_value == null ? "" : String(r.property_value);
    if (!kind) {
      if (prop === "COMMENT") comment = value;
      continue;
    }
    const name = String(r.object_name ?? "");
    const parent = r.parent_entity == null ? null : String(r.parent_entity);
    const k = `${kind}|${parent ?? ""}|${name}`;
    const o = objs.get(k) ?? { kind, name, parent, props: {} };
    o.props[prop] = value;
    objs.set(k, o);
  }
  const all = [...objs.values()];
  const of = (...kinds: string[]) => all.filter((o) => kinds.includes(o.kind));
  return {
    tables: of("TABLE"),
    dimensions: of("DIMENSION", "TIME_DIMENSION"),
    facts: of("FACT"),
    metrics: of("METRIC", "DERIVED_METRIC"),
    relationships: of("RELATIONSHIP"),
    comment,
  };
}

/** '["INCIDENT_ID"]' → "INCIDENT_ID"; plain strings pass through. */
export function listValue(v: string | undefined): string {
  if (!v) return "";
  try {
    const parsed: unknown = JSON.parse(v);
    if (Array.isArray(parsed)) return parsed.map(String).join(", ");
  } catch {
    /* not JSON */
  }
  return v;
}
