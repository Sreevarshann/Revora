/**
 * Plain-language summaries of Ossie models and structural diffs.
 *
 * The backend diff reports one row per change (kind, object type, path,
 * message). Here those rows are grouped per object so a reader sees how many
 * datasets, fields, relationships and metrics were added, removed, modified
 * or left unchanged. Nothing is inferred beyond the rows and the baseline
 * document.
 */
import type { Change } from "@/lib/api/types";

export type ObjectStatus = "added" | "removed" | "modified";

export interface ObjectRef {
  type: string; // model | dataset | field | relationship | metric
  path: string; // field paths are "dataset.field"
}

export interface DiffSummary {
  added: ObjectRef[];
  removed: ObjectRef[];
  modified: ObjectRef[];
  unchanged: number | null; // null when the baseline inventory is unknown
}

const key = (o: ObjectRef) => `${o.type}:${o.path}`;

export function statusOf(c: Change): ObjectStatus {
  const m = c.message.toLowerCase();
  if (m.endsWith(" added")) return "added";
  if (m.endsWith(" removed")) return "removed";
  return "modified";
}

/** Objects declared in an Ossie document, used as the baseline for "unchanged". */
export function inventory(document: unknown): ObjectRef[] {
  type Named = { name?: string };
  const models = ((document as { semantic_model?: (Named & { datasets?: (Named & { fields?: Named[] })[]; relationships?: Named[]; metrics?: Named[] })[] })?.semantic_model) ?? [];
  const out: ObjectRef[] = [];
  for (const m of models) {
    if (m.name) out.push({ type: "model", path: m.name });
    for (const ds of m.datasets ?? []) {
      if (!ds.name) continue;
      out.push({ type: "dataset", path: ds.name });
      for (const f of ds.fields ?? []) if (f.name) out.push({ type: "field", path: `${ds.name}.${f.name}` });
    }
    for (const r of m.relationships ?? []) if (r.name) out.push({ type: "relationship", path: r.name });
    for (const x of m.metrics ?? []) if (x.name) out.push({ type: "metric", path: x.name });
  }
  return out;
}

export function summarise(changes: Change[], baseline?: ObjectRef[]): DiffSummary {
  const status = new Map<string, { ref: ObjectRef; s: ObjectStatus }>();
  for (const c of changes) {
    const ref = { type: c.object_type, path: c.path };
    const s = statusOf(c);
    const prev = status.get(key(ref));
    // An add or remove outranks any edit reported for the same object.
    if (!prev || (prev.s === "modified" && s !== "modified")) status.set(key(ref), { ref, s });
  }
  const pick = (s: ObjectStatus) =>
    [...status.values()].filter((x) => x.s === s).map((x) => x.ref).sort((a, b) => key(a).localeCompare(key(b)));
  const touched = new Set([...status.values()].filter((x) => x.s !== "added").map((x) => key(x.ref)));
  // A field inside a removed dataset is removed with it, so it's not "unchanged".
  const removedDatasets = new Set(pick("removed").filter((r) => r.type === "dataset").map((r) => r.path));
  const unchanged = baseline
    ? baseline.filter((o) => !touched.has(key(o)) && !(o.type === "field" && removedDatasets.has(o.path.split(".")[0]))).length
    : null;
  return { added: pick("added"), removed: pick("removed"), modified: pick("modified"), unchanged };
}

const TYPE_PLURAL: Record<string, string> = {
  model: "models", dataset: "datasets", field: "fields", relationship: "relationships", metric: "metrics",
};

/** "2 metrics, 1 dataset" — grouped by object type, in a fixed order. */
export function describeRefs(refs: ObjectRef[]): string {
  const order = ["model", "dataset", "field", "relationship", "metric"];
  const counts = new Map<string, number>();
  for (const r of refs) counts.set(r.type, (counts.get(r.type) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => (order.indexOf(a[0]) + 99 * Number(!order.includes(a[0]))) - (order.indexOf(b[0]) + 99 * Number(!order.includes(b[0]))))
    .map(([t, n]) => `${n} ${n === 1 ? t : TYPE_PLURAL[t] ?? `${t}s`}`)
    .join(", ");
}

/** One sentence describing what a model contains. */
export function modelSentence(s: { name?: string | null; datasets: number; fields: number; relationships: number; metrics: number; dialects: string[] }): string {
  const n = (k: number, one: string) => `${k} ${k === 1 ? one : TYPE_PLURAL[one]}`;
  const dialects = s.dialects.length ? ` Expressions are written for ${s.dialects.join(" and ")}.` : "";
  const joins = s.relationships ? `, joined by ${n(s.relationships, "relationship")},` : "";
  return `${s.name ?? "This model"} describes ${n(s.datasets, "dataset")} with ${n(s.fields, "field")}${joins} and defines ${n(s.metrics, "metric")}.${dialects}`;
}
