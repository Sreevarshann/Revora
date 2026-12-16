/**
 * Derivations for the Columns lens: the graph as pivotable columns of classes, with the
 * connected chain of a selection lit across them. Pure functions over loaded nodes and edges;
 * nothing here invents an entity or a link.
 */
import type { EdgeOut, NodeOut } from "@/lib/api/types";

import { displayName } from "./visual";

export const LENS_PIVOTS = [
  { id: "ownership", label: "Ownership", hint: "Who owns each application and what it runs on", classes: ["Department", "Application", "CloudResource"] },
  { id: "impact", label: "Impact", hint: "Which incidents affect which applications, and whose they are", classes: ["Incident", "Application", "Department"] },
  { id: "infrastructure", label: "Infrastructure", hint: "Which resources carry which applications, and what is failing", classes: ["CloudResource", "Application", "Incident"] },
] as const;
export type LensPivot = (typeof LENS_PIVOTS)[number]["id"];

const SEVERITY_RANK: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

export interface GraphIndex {
  byId: Map<string, NodeOut>;
  byClass: Map<string, NodeOut[]>;
  adj: Map<string, { edge: EdgeOut; other: string }[]>;
}

export function indexGraph(nodes: readonly NodeOut[], edges: readonly EdgeOut[]): GraphIndex {
  const byId = new Map<string, NodeOut>();
  const byClass = new Map<string, NodeOut[]>();
  const adj = new Map<string, { edge: EdgeOut; other: string }[]>();
  for (const n of nodes) {
    byId.set(n.id, n);
    byClass.set(n.class_name, [...(byClass.get(n.class_name) ?? []), n]);
    adj.set(n.id, []);
  }
  for (const e of edges) {
    if (!byId.has(e.source) || !byId.has(e.target)) continue;
    adj.get(e.source)!.push({ edge: e, other: e.target });
    adj.get(e.target)!.push({ edge: e, other: e.source });
  }
  return { byId, byClass, adj };
}

export function neighboursOfClass(ix: GraphIndex, id: string, cls: string): string[] {
  return [...new Set((ix.adj.get(id) ?? []).filter((a) => ix.byId.get(a.other)?.class_name === cls).map((a) => a.other))];
}

/**
 * The connected chain of an entity across the ontology: department ↔ applications ↔
 * resources/incidents, without spilling into sibling branches.
 */
export function chainOf(ix: GraphIndex, id: string | null): Set<string> {
  const out = new Set<string>();
  if (!id) return out;
  const node = ix.byId.get(id);
  if (!node) return out;
  out.add(id);
  const addApp = (app: string, withResources: boolean) => {
    out.add(app);
    for (const d of neighboursOfClass(ix, app, "Department")) out.add(d);
    for (const i of neighboursOfClass(ix, app, "Incident")) out.add(i);
    if (withResources) for (const r of neighboursOfClass(ix, app, "CloudResource")) out.add(r);
  };
  switch (node.class_name) {
    case "Department":
      for (const app of neighboursOfClass(ix, id, "Application")) {
        out.add(app);
        for (const r of neighboursOfClass(ix, app, "CloudResource")) out.add(r);
        for (const i of neighboursOfClass(ix, app, "Incident")) out.add(i);
      }
      break;
    case "Application":
      addApp(id, true);
      break;
    case "CloudResource":
      for (const app of neighboursOfClass(ix, id, "Application")) addApp(app, false);
      break;
    case "Incident":
      for (const app of neighboursOfClass(ix, id, "Application")) addApp(app, true);
      break;
    default:
      for (const a of ix.adj.get(id) ?? []) out.add(a.other);
  }
  return out;
}

/** Orders columns so connected cards sit close together (barycentre on the previous column). */
export function orderColumns(ix: GraphIndex, classes: readonly string[]): NodeOut[][] {
  const cols: NodeOut[][] = [];
  classes.forEach((cls, ci) => {
    const nodes = [...(ix.byClass.get(cls) ?? [])];
    if (ci === 0) {
      nodes.sort((a, b) =>
        cls === "Incident"
          ? (SEVERITY_RANK[String(a.attributes.SEVERITY ?? "").toUpperCase()] ?? 9) - (SEVERITY_RANK[String(b.attributes.SEVERITY ?? "").toUpperCase()] ?? 9) || a.label.localeCompare(b.label)
          : displayName(a).localeCompare(displayName(b)) || a.id.localeCompare(b.id),
      );
    } else {
      const prev = new Map(cols[ci - 1].map((n, i) => [n.id, i]));
      const score = (n: NodeOut) => {
        const idx = (ix.adj.get(n.id) ?? []).map((a) => prev.get(a.other)).filter((v): v is number => v !== undefined);
        return idx.length ? idx.reduce((s, v) => s + v, 0) / idx.length : Number.POSITIVE_INFINITY;
      };
      nodes.sort((a, b) => score(a) - score(b) || displayName(a).localeCompare(displayName(b)) || a.id.localeCompare(b.id));
    }
    cols.push(nodes);
  });
  return cols;
}

/** Links between adjacent columns, one per (left, right) pair even when several edges join them. */
export function columnLinks(ix: GraphIndex, cols: NodeOut[][]): { id: string; from: string; to: string }[] {
  const out: { id: string; from: string; to: string }[] = [];
  for (let c = 0; c < cols.length - 1; c++) {
    const right = new Set(cols[c + 1].map((n) => n.id));
    for (const n of cols[c]) {
      const seen = new Set<string>();
      for (const a of ix.adj.get(n.id) ?? []) {
        if (!right.has(a.other) || seen.has(a.other)) continue;
        seen.add(a.other);
        out.push({ id: `${n.id}>${a.other}`, from: n.id, to: a.other });
      }
    }
  }
  return out;
}
