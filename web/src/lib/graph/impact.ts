/**
 * Impact propagation for the diagram. Takes the impact paths the backend computed for an
 * incident (GET /api/v1/intelligence/incidents/{id}/impact) and orders them hop by hop, so the
 * canvas can draw each step in sequence. Nothing is traversed or invented here: every edge and
 * node comes from a returned path step.
 */
import type { InsightPath, PathStep } from "@/lib/api/types";

export interface ImpactSequence {
  root: string;
  /** Edge id → the earliest hop (0-based) it is reached at. */
  edges: Map<string, number>;
  /** Node id → hop it is reached at (the root is 0, its direct neighbours 1, …). */
  nodes: Map<string, number>;
  /** Unique steps per hop, in a stable order, with the purposes that reached them. */
  hops: { hop: number; steps: (PathStep & { purposes: string[] })[] }[];
}

export function impactSequence(root: string, paths: InsightPath[]): ImpactSequence {
  const edges = new Map<string, number>();
  const nodes = new Map<string, number>([[root, 0]]);
  const steps = new Map<string, PathStep & { purposes: string[]; hop: number }>();
  for (const p of paths) {
    p.steps.forEach((s, i) => {
      const key = `${s.edge_id}|${s.from}|${s.to}`;
      const cur = steps.get(key);
      if (!cur) steps.set(key, { ...s, purposes: [p.purpose], hop: i });
      else {
        cur.hop = Math.min(cur.hop, i);
        if (!cur.purposes.includes(p.purpose)) cur.purposes.push(p.purpose);
      }
      edges.set(s.edge_id, Math.min(edges.get(s.edge_id) ?? Infinity, i));
      nodes.set(s.from, Math.min(nodes.get(s.from) ?? Infinity, i));
      nodes.set(s.to, Math.min(nodes.get(s.to) ?? Infinity, i + 1));
    });
  }
  nodes.set(root, 0);
  const byHop = new Map<number, (PathStep & { purposes: string[] })[]>();
  for (const { hop, ...s } of steps.values()) byHop.set(hop, [...(byHop.get(hop) ?? []), s]);
  const hops = [...byHop.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([hop, xs]) => ({ hop, steps: xs.sort((a, b) => a.statement.localeCompare(b.statement)) }));
  return { root, edges, nodes, hops };
}

/** Milliseconds between two hops of the propagation animation. */
export const HOP_MS = 520;
