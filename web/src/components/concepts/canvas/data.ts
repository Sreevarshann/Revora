import type { EdgeOut, GraphOut, NodeOut, Provenance } from "@/lib/api/types";

/* Pure derivations over the live graph payload. Nothing here invents entities or numbers. */

export const SEVERITY_RANK: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
export const SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;

export const CLASS_LABEL: Record<string, string> = {
  Department: "Departments",
  Application: "Applications",
  CloudResource: "Cloud resources",
  Incident: "Incidents",
};

export type Adjacent = { edge: EdgeOut; other: string };

export type GraphIndex = {
  byId: Map<string, NodeOut>;
  byClass: Map<string, NodeOut[]>;
  adj: Map<string, Adjacent[]>;
  edges: EdgeOut[];
};

export function indexGraph(g: GraphOut): GraphIndex {
  const byId = new Map<string, NodeOut>();
  const byClass = new Map<string, NodeOut[]>();
  const adj = new Map<string, Adjacent[]>();
  for (const n of g.nodes) {
    byId.set(n.id, n);
    byClass.set(n.class_name, [...(byClass.get(n.class_name) ?? []), n]);
    adj.set(n.id, []);
  }
  for (const e of g.edges) {
    if (!byId.has(e.source) || !byId.has(e.target)) continue;
    adj.get(e.source)!.push({ edge: e, other: e.target });
    adj.get(e.target)!.push({ edge: e, other: e.source });
  }
  return { byId, byClass, adj, edges: g.edges.filter((e) => byId.has(e.source) && byId.has(e.target)) };
}

export function neighboursOfClass(ix: GraphIndex, id: string, cls: string): string[] {
  return (ix.adj.get(id) ?? []).filter((a) => ix.byId.get(a.other)?.class_name === cls).map((a) => a.other);
}

export function attr(n: NodeOut | undefined, key: string): string | null {
  const v = n?.attributes?.[key];
  return v === null || v === undefined ? null : String(v);
}

export function displayName(n: NodeOut): string {
  if (n.class_name === "Incident") return attr(n, "INCIDENT_TITLE") ?? n.label;
  return n.label;
}

/**
 * The connected chain of an entity across the IT-ops ontology:
 * department ↔ applications ↔ resources/incidents, without spilling into sibling branches.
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

/** Order columns so connected cards sit close together (barycentre on the previous column). */
export function orderColumns(ix: GraphIndex, classes: string[]): NodeOut[][] {
  const cols: NodeOut[][] = [];
  classes.forEach((cls, ci) => {
    const nodes = [...(ix.byClass.get(cls) ?? [])];
    if (ci === 0) {
      nodes.sort((a, b) =>
        cls === "Incident"
          ? (SEVERITY_RANK[attr(a, "SEVERITY") ?? ""] ?? 9) - (SEVERITY_RANK[attr(b, "SEVERITY") ?? ""] ?? 9) || a.label.localeCompare(b.label)
          : displayName(a).localeCompare(displayName(b)),
      );
    } else {
      const prev = new Map(cols[ci - 1].map((n, i) => [n.id, i]));
      const score = (n: NodeOut) => {
        const idx = (ix.adj.get(n.id) ?? []).map((a) => prev.get(a.other)).filter((v): v is number => v !== undefined);
        return idx.length ? idx.reduce((s, v) => s + v, 0) / idx.length : Number.POSITIVE_INFINITY;
      };
      nodes.sort((a, b) => score(a) - score(b) || displayName(a).localeCompare(displayName(b)));
    }
    cols.push(nodes);
  });
  return cols;
}

export function isLive(p: Provenance | undefined): boolean {
  return p?.source === "snowflake";
}

export function formatTime(iso: string | undefined | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en", { hour: "2-digit", minute: "2-digit", month: "short", day: "numeric" }).format(d);
}

export function humanize(key: string): string {
  return key.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}
