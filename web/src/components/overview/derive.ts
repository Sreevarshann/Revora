import type { GraphOut, IncidentList, IncidentSummary, NodeOut } from "@/lib/api/types";

/*
 * Pure derivations for the overview. Everything here reads a live API payload and never
 * invents an entity, a number or a relationship.
 */

export type Incident = IncidentList["incidents"][number];

export const SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;
export type Severity = (typeof SEVERITIES)[number];
const RANK: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

export const sevKey = (s: string | null | undefined) => String(s ?? "").toUpperCase();
export const sevRank = (s: string | null | undefined) => RANK[sevKey(s)] ?? 9;

/** Open incidents, most severe first, then the longest open (oldest), then by id. */
export function openIncidents(list: Incident[] | undefined): Incident[] {
  return (list ?? [])
    .filter((i) => i.unresolved)
    .sort(
      (a, b) =>
        sevRank(a.severity) - sevRank(b.severity) ||
        String(a.opened_at ?? "").localeCompare(String(b.opened_at ?? "")) ||
        a.incident_id.localeCompare(b.incident_id),
    );
}

/** The incident to investigate first: the most severe unresolved one, the oldest on a tie. */
export function mostSevere(list: Incident[] | undefined): Incident | null {
  return openIncidents(list)[0] ?? null;
}

export const investigateHref = (incidentId: string) => `/intelligence?entity=${encodeURIComponent(`Incident:${incidentId}`)}`;

/** Status sentence parts, so the copy stays exact: "4 incidents are open, 2 critical." */
export function statusParts(m: IncidentSummary["metrics"]) {
  const open = m.unresolved_incidents ?? 0;
  const critical = m.unresolved_critical_incidents ?? 0;
  return {
    open,
    critical,
    lead: open === 0 ? "No incidents are open" : `${open} incident${open === 1 ? " is" : "s are"} open`,
    tail: `${m.resolved_incidents ?? 0} resolved of ${m.total_incidents ?? 0} recorded.`,
  };
}

export interface SeveritySlice {
  severity: Severity;
  /** All recorded incidents of this severity (governed metric). */
  total: number;
  /** Of those, how many are still open (from the incident list, when loaded). */
  open: number | null;
}

export function severitySlices(m: IncidentSummary["metrics"], list: Incident[] | undefined): SeveritySlice[] {
  return SEVERITIES.map((s) => ({
    severity: s,
    total: m[`${s.toLowerCase()}_incidents` as keyof typeof m] ?? 0,
    open: list ? list.filter((i) => i.unresolved && sevKey(i.severity) === s).length : null,
  }));
}

/* ── Graph ─────────────────────────────────────────────────────────────── */

export interface GraphIndex {
  byId: Map<string, NodeOut>;
  byClass: Map<string, NodeOut[]>;
  /** Undirected adjacency: node id → neighbour ids. */
  adj: Map<string, string[]>;
  edges: GraphOut["edges"];
}

export function indexGraph(g: GraphOut): GraphIndex {
  const byId = new Map<string, NodeOut>();
  const byClass = new Map<string, NodeOut[]>();
  const adj = new Map<string, string[]>();
  for (const n of g.nodes) {
    byId.set(n.id, n);
    byClass.set(n.class_name, [...(byClass.get(n.class_name) ?? []), n]);
    adj.set(n.id, []);
  }
  const edges = g.edges.filter((e) => byId.has(e.source) && byId.has(e.target));
  for (const e of edges) {
    adj.get(e.source)!.push(e.target);
    adj.get(e.target)!.push(e.source);
  }
  return { byId, byClass, adj, edges };
}

export function neighbours(ix: GraphIndex, id: string, cls: string): NodeOut[] {
  return [...new Set(ix.adj.get(id) ?? [])].map((n) => ix.byId.get(n)).filter((n): n is NodeOut => n?.class_name === cls);
}

const attr = (n: NodeOut | undefined, k: string) => {
  const v = n?.attributes?.[k];
  return v === null || v === undefined || v === "" ? null : String(v);
};

/** What an open incident affects, in plain words, from the live graph where it is available. */
export interface Impact {
  title: string | null;
  application: string;
  department: string | null;
  resources: number | null;
}

export function describeImpact(inc: Incident, ix: GraphIndex | null): Impact {
  const appId = `Application:${inc.application_id}`;
  const app = ix?.byId.get(appId);
  const node = ix?.byId.get(`Incident:${inc.incident_id}`);
  const title = attr(node, "INCIDENT_TITLE") ?? attr(node, "TITLE") ?? (node && node.label !== inc.incident_id ? node.label : null);
  if (!ix || !app) return { title, application: String(inc.application_id), department: null, resources: null };
  const dept = neighbours(ix, appId, "Department")[0];
  return { title, application: app.label, department: dept?.label ?? null, resources: neighbours(ix, appId, "CloudResource").length };
}

export function impactSentence(i: Impact): string {
  const owner = i.department ? `, owned by ${i.department}` : "";
  const runs = i.resources ? ` and running on ${i.resources} cloud resource${i.resources === 1 ? "" : "s"}` : "";
  return `Affects ${i.application}${owner}${runs}.`;
}

/** Order lens columns so connected cards sit close together (barycentre on the previous column). */
export function orderColumns(ix: GraphIndex, classes: readonly string[]): NodeOut[][] {
  const cols: NodeOut[][] = [];
  classes.forEach((cls, ci) => {
    const nodes = [...(ix.byClass.get(cls) ?? [])];
    if (ci === 0) {
      nodes.sort((a, b) => a.label.localeCompare(b.label));
    } else {
      const prev = new Map(cols[ci - 1].map((n, i) => [n.id, i]));
      const score = (n: NodeOut) => {
        const idx = (ix.adj.get(n.id) ?? []).map((o) => prev.get(o)).filter((v): v is number => v !== undefined);
        return idx.length ? idx.reduce((s, v) => s + v, 0) / idx.length : Number.POSITIVE_INFINITY;
      };
      nodes.sort((a, b) => score(a) - score(b) || a.label.localeCompare(b.label));
    }
    cols.push(nodes);
  });
  return cols;
}

/** Adjacent-column links, oriented left → right whatever the stored edge direction. */
export function lensLinks(ix: GraphIndex, cols: NodeOut[][]) {
  const colOf = new Map<string, number>();
  cols.forEach((col, ci) => col.forEach((n) => colOf.set(n.id, ci)));
  return ix.edges
    .filter((e) => colOf.has(e.source) && colOf.has(e.target) && Math.abs(colOf.get(e.source)! - colOf.get(e.target)!) === 1)
    .map((e) => (colOf.get(e.source)! < colOf.get(e.target)! ? { id: e.id, from: e.source, to: e.target } : { id: e.id, from: e.target, to: e.source }));
}

/* ── Severity ring geometry ────────────────────────────────────────────── */

export interface Arc {
  severity: Severity;
  start: number;
  end: number;
}

/** Arcs in degrees (0 = 12 o'clock, clockwise) for each non-empty slice, with a small gap between. */
export function ringArcs(slices: { severity: Severity; total: number }[], gapDeg = 3): Arc[] {
  const present = slices.filter((s) => s.total > 0);
  const sum = present.reduce((a, s) => a + s.total, 0);
  if (!sum) return [];
  const gap = present.length > 1 ? gapDeg : 0;
  let at = 0;
  return present.map((s) => {
    const span = (s.total / sum) * 360;
    const arc = { severity: s.severity, start: at + gap / 2, end: at + span - gap / 2 };
    at += span;
    return arc;
  });
}

/** SVG path for an arc of a circle centred at (c, c). A full circle is split in two halves. */
export function arcPath(c: number, r: number, start: number, end: number): string {
  if (end - start >= 359.99) return `${arcPath(c, r, 0, 180)} ${arcPath(c, r, 180, 360).replace(/^M [^A]+/, "")}`;
  const pt = (deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return `${round(c + r * Math.cos(rad))} ${round(c + r * Math.sin(rad))}`;
  };
  const large = end - start > 180 ? 1 : 0;
  return `M ${pt(start)} A ${r} ${r} 0 ${large} 1 ${pt(end)}`;
}

const round = (n: number) => Math.round(n * 100) / 100;
