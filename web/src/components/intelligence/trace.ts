/**
 * Pure logic behind the Investigate page: turns an insight response (incident impact,
 * application health or department exposure) into a rooted trace of connected entities,
 * lays it out deterministically, and explains each entity in a plain sentence.
 *
 * Every node and edge comes from the API: the insight's own relationship paths first, then,
 * for entities the insight lists without a path, the matching edge from the relationship map
 * (GET /graph). Nothing is inferred or invented here.
 */
import type {
  ApplicationHealth,
  DepartmentExposure,
  EdgeOut,
  EntityRef,
  GraphOut,
  IncidentImpact,
  IncidentList,
  InsightPath,
  NodeOut,
} from "@/lib/api/types";

export type InsightKind = "incident" | "application" | "department";
export type AnyInsight = IncidentImpact | ApplicationHealth | DepartmentExposure;
export type EvidenceItem = InsightPath["steps"][number]["evidence"][number];

export interface TraceNode {
  id: string;
  className: string;
  label: string;
  hop: number;
  /** The edge that connects this node to its parent, nearer the subject. Null for the subject. */
  via: string | null;
  severity?: string | null;
  status?: string | null;
  unresolved?: boolean | null;
}

export interface TraceEdge {
  id: string;
  /** Traversal direction: parent is nearer the subject. */
  parent: string;
  child: string;
  /** Relationship direction, as recorded: source —label→ target. */
  source: string;
  target: string;
  label: string;
  statement: string;
  evidence: EvidenceItem[];
  /** "path": returned by the insight; "map": the matching edge from the relationship map. */
  origin: "path" | "map";
  purposes: string[];
}

export interface Trace {
  subject: TraceNode;
  nodes: Map<string, TraceNode>;
  edges: Map<string, TraceEdge>;
  /** Entities the insight lists that no recorded edge connects to the trace. */
  unplaced: EntityRef[];
}

/* ── Statements ────────────────────────────────────────────────────────── */

const STATEMENT = /^(.*) \(([^()]+)\) —(.+?)→ (.*) \(([^()]+)\)$/;

/** Parses the API's "A (Class) —label→ B (Class)" statement. */
export function parseStatement(s: string): { sourceLabel: string; sourceClass: string; label: string; targetLabel: string; targetClass: string } | null {
  const m = STATEMENT.exec(s.trim());
  if (!m) return null;
  return { sourceLabel: m[1], sourceClass: m[2], label: m[3].trim(), targetLabel: m[4], targetClass: m[5] };
}

export const classOf = (id: string) => id.split(":")[0];
export const localId = (id: string) => id.slice(id.indexOf(":") + 1);

/* ── Building the trace ────────────────────────────────────────────────── */

function refsOf(kind: InsightKind, d: AnyInsight): EntityRef[] {
  if (kind === "incident") {
    const x = d as IncidentImpact;
    return [...x.affected_applications, ...x.related_resources, ...x.owning_departments, ...x.dependent_applications];
  }
  if (kind === "application") {
    const x = d as ApplicationHealth;
    return [...x.incidents, ...x.resources, ...x.owning_departments, ...x.depends_on, ...x.dependents];
  }
  const x = d as DepartmentExposure;
  return [...x.applications, ...x.resources, ...x.critical_resources];
}

export function buildTrace(kind: InsightKind, d: AnyInsight, graph?: GraphOut | null): Trace {
  const labels = new Map<string, string>();
  const meta = new Map<string, Pick<TraceNode, "severity" | "status" | "unresolved">>();
  const gnodes = new Map<string, NodeOut>((graph?.nodes ?? []).map((n) => [n.id, n]));
  for (const n of gnodes.values()) labels.set(n.id, n.label);
  labels.set(d.subject.id, d.subject.label);
  const refs = refsOf(kind, d);
  for (const r of refs) labels.set(r.id, r.label);
  for (const p of d.paths)
    for (const s of p.steps) {
      const st = parseStatement(s.statement);
      if (!st) continue;
      const [src, tgt] = s.forward ? [s.from, s.to] : [s.to, s.from];
      if (!labels.has(src)) labels.set(src, st.sourceLabel);
      if (!labels.has(tgt)) labels.set(tgt, st.targetLabel);
    }
  // incident facts
  for (const n of gnodes.values())
    if (n.class_name === "Incident") {
      const a = n.attributes as Record<string, unknown>;
      const status = a.STATUS == null ? null : String(a.STATUS);
      meta.set(n.id, { severity: a.SEVERITY == null ? null : String(a.SEVERITY), status, unresolved: status ? !["RESOLVED", "CLOSED"].includes(status.toUpperCase()) : null });
    }
  if (kind === "application") for (const i of (d as ApplicationHealth).incidents) meta.set(i.id, { severity: i.severity, status: i.status, unresolved: i.unresolved });
  if (kind === "incident") {
    const f = (d as IncidentImpact).facts as Record<string, unknown>;
    meta.set(d.subject.id, { severity: f.severity == null ? null : String(f.severity), status: f.status == null ? null : String(f.status), unresolved: typeof f.unresolved === "boolean" ? f.unresolved : null });
  }

  const mk = (id: string, hop: number, via: string | null): TraceNode => ({ id, className: classOf(id), label: labels.get(id) ?? localId(id), hop, via, ...meta.get(id) });
  const subject = mk(d.subject.id, 0, null);
  const nodes = new Map<string, TraceNode>([[subject.id, subject]]);
  const edges = new Map<string, TraceEdge>();

  for (const p of d.paths) {
    for (const s of p.steps) {
      const existing = edges.get(s.edge_id);
      if (existing) {
        if (!existing.purposes.includes(p.purpose)) existing.purposes.push(p.purpose);
        continue;
      }
      const parent = nodes.get(s.from);
      if (!parent || nodes.has(s.to)) continue;
      const st = parseStatement(s.statement);
      const [source, target] = s.forward ? [s.from, s.to] : [s.to, s.from];
      edges.set(s.edge_id, { id: s.edge_id, parent: s.from, child: s.to, source, target, label: st?.label ?? "related to", statement: s.statement, evidence: s.evidence, origin: "path", purposes: [p.purpose] });
      nodes.set(s.to, mk(s.to, parent.hop + 1, s.edge_id));
    }
  }

  // Entities the insight lists without a path: attach them through the recorded map edge.
  const wanted = new Map<string, EntityRef>();
  for (const r of refs) if (!nodes.has(r.id)) wanted.set(r.id, r);
  const gedges = graph?.edges ?? [];
  const attach = (e: EdgeOut, parentId: string, childId: string) => {
    const parent = nodes.get(parentId)!;
    const sl = labels.get(e.source) ?? localId(e.source);
    const tl = labels.get(e.target) ?? localId(e.target);
    edges.set(e.id, {
      id: e.id, parent: parentId, child: childId, source: e.source, target: e.target, label: e.label,
      statement: `${sl} (${classOf(e.source)}) —${e.label}→ ${tl} (${classOf(e.target)})`,
      evidence: e.evidence, origin: "map", purposes: [],
    });
    nodes.set(childId, mk(childId, parent.hop + 1, e.id));
  };
  // Breadth-first: each round attaches through the nearest node already on the trace, so an
  // entity hangs off the shortest recorded route (Atlas → depends on → Delta, not via Payments).
  while (wanted.size) {
    const candidates: [EdgeOut, string, string][] = [];
    for (const e of gedges) {
      if (edges.has(e.id)) continue;
      for (const [a, b] of [[e.source, e.target], [e.target, e.source]] as const)
        if (nodes.has(a) && wanted.has(b) && !nodes.has(b)) candidates.push([e, a, b]);
    }
    if (!candidates.length) break;
    const nearest = Math.min(...candidates.map(([, a]) => nodes.get(a)!.hop));
    for (const [e, a, b] of candidates) {
      if (nodes.get(a)!.hop !== nearest || nodes.has(b)) continue;
      attach(e, a, b);
      wanted.delete(b);
    }
  }
  // A department's exposure includes the incidents on the applications it owns.
  if (kind === "department")
    for (const e of gedges) {
      if (edges.has(e.id) || nodes.has(e.source)) continue;
      const t = nodes.get(e.target);
      if (t && t.className === "Application" && classOf(e.source) === "Incident" && /affect/i.test(e.property ?? e.label)) attach(e, e.target, e.source);
    }

  return { subject, nodes, edges, unplaced: [...wanted.values()] };
}

/** The edges from the subject to `id`, subject first. */
export function chainTo(t: Trace, id: string): TraceEdge[] {
  const out: TraceEdge[] = [];
  let n = t.nodes.get(id);
  while (n?.via) {
    const e = t.edges.get(n.via)!;
    out.unshift(e);
    n = t.nodes.get(e.parent);
  }
  return out;
}

/* ── Plain-English explanation ─────────────────────────────────────────── */

/** "owned by" → "is owned by"; "runs on" stays as it is. */
function verb(label: string): string {
  return /(ed|en) by$|^part of|^member of/.test(label) ? `is ${label}` : label;
}

/** "Orion Identity, which INC002 affects," */
function describe(t: Trace, id: string): string {
  const n = t.nodes.get(id)!;
  if (!n.via) return n.label;
  const e = t.edges.get(n.via)!;
  const parent = describe(t, e.parent);
  const forward = e.source === e.parent;
  return forward ? `${n.label}, which ${parent} ${verb(e.label)},` : `${n.label}, which ${verb(e.label)} ${parent},`;
}

const tidy = (s: string) => s.replace(/,(\s*[.,])/g, "$1").replace(/\s+/g, " ").trim();

/** Why an entity appears in the trace, built only from the recorded relationships. */
export function whySentence(t: Trace, id: string, kind: InsightKind): string {
  const n = t.nodes.get(id);
  if (!n) return "";
  const why = kind === "incident" ? "is affected because" : `is connected to ${t.subject.label} because`;
  if (!n.via) {
    return kind === "incident"
      ? `${n.label} is the incident being investigated. Everything else on the map is reached from it.`
      : `${n.label} is the ${kind} being investigated. Everything else on the map is connected to it.`;
  }
  const e = t.edges.get(n.via)!;
  const forward = e.source === e.parent;
  const parent = describe(t, e.parent);
  const direct = e.parent === t.subject.id;
  const s = forward
    ? `${n.label} ${why} ${parent} ${verb(e.label)} it${direct ? " directly" : ""}.`
    : `${n.label} ${why} it ${verb(e.label)} ${parent}.`;
  return tidy(s);
}

/* ── Layout ────────────────────────────────────────────────────────────── */

const CLASS_RANK: Record<string, number> = { Incident: 0, Application: 1, CloudResource: 2, Department: 3 };

/** Nodes in each column (hop distance), ordered so children follow their parent's row. */
export function columns(t: Trace): TraceNode[][] {
  const cols: TraceNode[][] = [];
  for (const n of t.nodes.values()) (cols[n.hop] ??= []).push(n);
  const row = new Map<string, number>([[t.subject.id, 0]]);
  for (let h = 1; h < cols.length; h++) {
    cols[h] ??= [];
    cols[h].sort((a, b) => {
      const pa = row.get(t.edges.get(a.via!)!.parent) ?? 0;
      const pb = row.get(t.edges.get(b.via!)!.parent) ?? 0;
      return pa - pb || (CLASS_RANK[a.className] ?? 9) - (CLASS_RANK[b.className] ?? 9) || a.label.localeCompare(b.label) || a.id.localeCompare(b.id);
    });
    cols[h].forEach((n, i) => row.set(n.id, i));
  }
  return cols;
}

/** Depth-first order (parent, then its children in column order), for the stacked layout. */
export function depthFirst(t: Trace): TraceNode[] {
  const cols = columns(t);
  const order = new Map<string, number>();
  cols.forEach((c) => c.forEach((n, i) => order.set(n.id, i)));
  const kids = new Map<string, TraceNode[]>();
  for (const n of t.nodes.values()) if (n.via) {
    const p = t.edges.get(n.via)!.parent;
    kids.set(p, [...(kids.get(p) ?? []), n]);
  }
  const out: TraceNode[] = [];
  const walk = (n: TraceNode) => {
    out.push(n);
    (kids.get(n.id) ?? []).sort((a, b) => order.get(a.id)! - order.get(b.id)!).forEach(walk);
  };
  walk(t.subject);
  return out;
}

export interface Box { id: string; x: number; y: number; w: number; h: number }
export interface ColumnLayout { width: number; height: number; nodeW: number; gap: number; boxes: Map<string, Box> }

export const NODE_H = 56;
export const ROW_GAP = 22;
/** Room on the straight tail of each edge for its relationship label. */
export const LABEL_ZONE = 92;
const MIN_GAP = LABEL_ZONE + 44;
const MIN_NODE_W = 136;
const MAX_NODE_W = 224;
const MAX_GAP = 200;

/**
 * Columns by hop distance, rows centred in each column. Node width and the gap between
 * columns are derived from the available width, so boxes and labels never overlap; returns
 * null when the width cannot hold every column legibly (the page then stacks the trace).
 */
export function layoutColumns(cols: TraceNode[][], available: number): ColumnLayout | null {
  const n = cols.length;
  if (n === 0 || available <= 0) return null;
  const nodeW = Math.min(MAX_NODE_W, n === 1 ? MAX_NODE_W : (available - (n - 1) * MIN_GAP) / n);
  if (nodeW < MIN_NODE_W) return null;
  const gap = n === 1 ? 0 : Math.min(MAX_GAP, (available - n * nodeW) / (n - 1));
  const width = n * nodeW + (n - 1) * gap;
  const offset = Math.max(0, (available - width) / 2);
  const rows = Math.max(...cols.map((c) => c.length));
  const height = rows * NODE_H + (rows - 1) * ROW_GAP;
  const boxes = new Map<string, Box>();
  cols.forEach((col, h) => {
    const colH = col.length * NODE_H + (col.length - 1) * ROW_GAP;
    const top = (height - colH) / 2;
    col.forEach((node, i) => boxes.set(node.id, { id: node.id, x: offset + h * (nodeW + gap), y: top + i * (NODE_H + ROW_GAP), w: nodeW, h: NODE_H }));
  });
  return { width: available, height, nodeW, gap, boxes };
}

/** Parent right edge → a curve → a straight tail (where the label sits) → child left edge. */
export function edgePath(p: Box, c: Box): string {
  const x1 = p.x + p.w;
  const y1 = p.y + p.h / 2;
  const x2 = c.x;
  const y2 = c.y + c.h / 2;
  const xs = x2 - LABEL_ZONE;
  const mid = (x1 + xs) / 2;
  return `M${x1},${y1} C${mid},${y1} ${mid},${y2} ${xs},${y2} H${x2}`;
}

/* ── Default subject and summaries ─────────────────────────────────────── */

const SEV_RANK: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
export const sevRank = (s: string | null | undefined) => SEV_RANK[(s ?? "").toUpperCase()] ?? 9;

type Incident = IncidentList["incidents"][number];

/** Unresolved first, then most severe, then oldest; resolved incidents follow. */
export function sortIncidents(list: Incident[]): Incident[] {
  return [...list].sort(
    (a, b) => Number(b.unresolved) - Number(a.unresolved) || sevRank(a.severity) - sevRank(b.severity) || String(a.opened_at ?? "").localeCompare(String(b.opened_at ?? "")) || a.incident_id.localeCompare(b.incident_id),
  );
}

/** The most severe unresolved incident (oldest on a tie), as an entity id. */
export function defaultSubject(list: Incident[] | undefined): string | null {
  const open = sortIncidents((list ?? []).filter((i) => i.unresolved));
  return open.length ? `Incident:${open[0].incident_id}` : null;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return n === 1 ? one : many;
}

/** Every distinct evidence source named by the trace's edges, in first-seen order. */
export function evidenceSources(edges: Iterable<{ evidence: EvidenceItem[] }>): string[] {
  const seen = new Set<string>();
  for (const e of edges) for (const ev of e.evidence) seen.add(ev.source);
  return [...seen];
}

/** Unique steps across all paths, in order, with the purposes they serve. */
export function uniqueSteps(paths: InsightPath[]): { step: InsightPath["steps"][number]; purposes: string[] }[] {
  const out = new Map<string, { step: InsightPath["steps"][number]; purposes: string[] }>();
  for (const p of paths)
    for (const s of p.steps) {
      const cur = out.get(s.edge_id);
      if (cur) {
        if (!cur.purposes.includes(p.purpose)) cur.purposes.push(p.purpose);
      } else out.set(s.edge_id, { step: s, purposes: [p.purpose] });
    }
  return [...out.values()];
}

export const insightHref = (id: string) => `/intelligence?entity=${encodeURIComponent(id)}`;
