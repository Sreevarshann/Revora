/**
 * Explorer view modes. A mode only changes what is drawn, never the data:
 * every node and edge still comes from a backend response.
 *
 *   simple   Department → Application → Infrastructure, left to right.
 *            Incidents are not drawn as nodes; each application carries an
 *            alert badge counting its open incidents instead.
 *   explore  Every class is drawn. Relationship labels appear for the
 *            selection only, so the canvas stays readable.
 *   expert   Everything, including every relationship label and entity ids.
 */
import type { EdgeOut, NodeOut } from "@/lib/api/types";

export type GraphMode = "simple" | "explore" | "expert";
export const GRAPH_MODES: GraphMode[] = ["simple", "explore", "expert"];

export const MODE_COPY: Record<GraphMode, { label: string; hint: string }> = {
  simple: { label: "Simple", hint: "Who owns what, and what it runs on. Open incidents show as alerts." },
  explore: { label: "Explore", hint: "Every entity, including incidents. Select one to see its relationships." },
  expert: { label: "Expert", hint: "Every relationship label, entity id and ontology check." },
};

export interface Alert {
  open: number; // unresolved incidents affecting this entity
  critical: number; // of which severity is CRITICAL
  incidents: string[]; // node ids, sorted
}

const CLOSED = new Set(["RESOLVED", "CLOSED"]);

export function isOpenIncident(n: NodeOut): boolean {
  const status = n.attributes.STATUS;
  return n.class_name === "Incident" && !(typeof status === "string" && CLOSED.has(status.toUpperCase()));
}

/** Open incidents per non-incident entity they are linked to (any relationship direction). */
export function incidentAlerts(nodes: Record<string, NodeOut>, edges: EdgeOut[]): Map<string, Alert> {
  const out = new Map<string, Alert>();
  const seen = new Set<string>();
  for (const e of edges) {
    for (const [inc, other] of [[e.source, e.target], [e.target, e.source]] as const) {
      const n = nodes[inc];
      const o = nodes[other];
      if (!n || !o || !isOpenIncident(n) || o.class_name === "Incident") continue;
      const key = `${inc}|${other}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const a = out.get(other) ?? { open: 0, critical: 0, incidents: [] };
      a.open += 1;
      if (String(n.attributes.SEVERITY ?? "").toUpperCase() === "CRITICAL") a.critical += 1;
      a.incidents = [...a.incidents, inc].sort();
      out.set(other, a);
    }
  }
  return out;
}

/** What a mode draws, given the already-filtered visible graph. */
export function applyMode(mode: GraphMode, nodes: NodeOut[], edges: EdgeOut[]): { nodes: NodeOut[]; edges: EdgeOut[] } {
  if (mode !== "simple") return { nodes, edges };
  const keep = new Set(nodes.filter((n) => n.class_name !== "Incident").map((n) => n.id));
  return {
    nodes: nodes.filter((n) => keep.has(n.id)),
    edges: edges.filter((e) => keep.has(e.source) && keep.has(e.target)),
  };
}

export function alertText(a: Alert): string {
  const crit = a.critical ? `, ${a.critical} critical` : "";
  return `${a.open} open incident${a.open === 1 ? "" : "s"}${crit}`;
}
