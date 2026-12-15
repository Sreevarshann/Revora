/**
 * Explorer interaction state as a pure reducer (unit-tested in __tests__/state.test.ts).
 * The explorer never invents entities or edges: every node and edge here came from
 * a backend response.
 */
import type { EdgeOut, GraphOut, NodeOut, PathStep } from "@/lib/api/types";

export interface ExplorerState {
  nodes: Record<string, NodeOut>;
  edges: Record<string, EdgeOut>;
  visible: string[]; // node ids on the canvas
  expansions: Record<string, string[]>; // node id -> node ids its expansion added
  selectedNode: string | null;
  selectedEdge: string | null;
  hidden: { classes: string[]; relationships: string[] };
  path: { from: string; to: string; steps: PathStep[]; found: boolean } | null;
  mode: "overview" | "focus";
  /** Hops around the focused entity when mode is "focus". */
  focusDepth: number;
}

export const initialState: ExplorerState = {
  nodes: {}, edges: {}, visible: [], expansions: {}, selectedNode: null, selectedEdge: null,
  hidden: { classes: [], relationships: [] }, path: null, mode: "overview", focusDepth: 1,
};

export type Action =
  | { type: "load"; graph: GraphOut }
  | { type: "focus"; id: string; graph: GraphOut; depth?: number }
  | { type: "expand"; id: string; graph: GraphOut }
  | { type: "collapse"; id: string }
  | { type: "select-node"; id: string | null }
  | { type: "select-edge"; id: string | null }
  | { type: "toggle-class"; className: string }
  | { type: "toggle-relationship"; key: string }
  | { type: "set-path"; from: string; to: string; steps: PathStep[]; found: boolean; graph?: GraphOut }
  | { type: "clear-path" }
  | { type: "reset"; graph: GraphOut };

function merge(state: ExplorerState, g: GraphOut): Pick<ExplorerState, "nodes" | "edges"> {
  const nodes = { ...state.nodes };
  const edges = { ...state.edges };
  for (const n of g.nodes) nodes[n.id] = { ...nodes[n.id], ...n, hops: n.hops ?? nodes[n.id]?.hops ?? null };
  for (const e of g.edges) edges[e.id] = e;
  return { nodes, edges };
}

const uniq = (xs: string[]) => [...new Set(xs)];

export const relKey = (e: EdgeOut) => e.property ?? e.relationship;

export function reducer(state: ExplorerState, a: Action): ExplorerState {
  switch (a.type) {
    case "load":
    case "reset":
      return { ...initialState, hidden: state.hidden, ...merge(initialState, a.graph), visible: a.graph.nodes.map((n) => n.id) };
    case "focus":
      return {
        ...state, ...merge(state, a.graph), mode: "focus", focusDepth: a.depth ?? 1, visible: a.graph.nodes.map((n) => n.id),
        expansions: { [a.id]: a.graph.nodes.map((n) => n.id).filter((x) => x !== a.id) },
        selectedNode: a.id, selectedEdge: null, path: null,
      };
    case "expand": {
      const before = new Set(state.visible);
      const added = a.graph.nodes.map((n) => n.id).filter((x) => !before.has(x));
      return {
        ...state, ...merge(state, a.graph), visible: uniq([...state.visible, ...a.graph.nodes.map((n) => n.id)]),
        expansions: { ...state.expansions, [a.id]: uniq([...(state.expansions[a.id] ?? []), ...added]) },
      };
    }
    case "collapse": {
      const added = state.expansions[a.id] ?? [];
      // keep nodes that another expansion also brought in, the selection, and path nodes
      const keptByOthers = new Set(Object.entries(state.expansions).filter(([k]) => k !== a.id).flatMap(([, v]) => v));
      const protectedIds = new Set([a.id, state.selectedNode ?? "", ...pathNodeIds(state)]);
      const remove = new Set(added.filter((x) => !keptByOthers.has(x) && !protectedIds.has(x)));
      const expansions = { ...state.expansions };
      delete expansions[a.id];
      return { ...state, visible: state.visible.filter((x) => !remove.has(x)), expansions };
    }
    case "select-node":
      return { ...state, selectedNode: a.id, selectedEdge: null };
    case "select-edge":
      return { ...state, selectedEdge: a.id, selectedNode: null };
    case "toggle-class": {
      const has = state.hidden.classes.includes(a.className);
      return { ...state, hidden: { ...state.hidden, classes: has ? state.hidden.classes.filter((c) => c !== a.className) : [...state.hidden.classes, a.className] } };
    }
    case "toggle-relationship": {
      const has = state.hidden.relationships.includes(a.key);
      return { ...state, hidden: { ...state.hidden, relationships: has ? state.hidden.relationships.filter((c) => c !== a.key) : [...state.hidden.relationships, a.key] } };
    }
    case "set-path": {
      const merged = a.graph ? merge(state, a.graph) : { nodes: state.nodes, edges: state.edges };
      const ids = [a.from, ...a.steps.map((s) => s.to)];
      return { ...state, ...merged, path: { from: a.from, to: a.to, steps: a.steps, found: a.found }, visible: uniq([...state.visible, ...ids]) };
    }
    case "clear-path":
      return { ...state, path: null };
  }
}

export function pathNodeIds(s: Pick<ExplorerState, "path">): string[] {
  return s.path ? [s.path.from, ...s.path.steps.map((x) => x.to)] : [];
}

/** What the canvas should render after filters. */
export function visibleGraph(s: ExplorerState): { nodes: NodeOut[]; edges: EdgeOut[] } {
  const hiddenClasses = new Set(s.hidden.classes);
  const keep = new Set(s.visible.filter((id) => s.nodes[id] && !hiddenClasses.has(s.nodes[id].class_name)));
  const hiddenRels = new Set(s.hidden.relationships);
  const edges = Object.values(s.edges).filter((e) => keep.has(e.source) && keep.has(e.target) && !hiddenRels.has(relKey(e)));
  return { nodes: [...keep].map((id) => s.nodes[id]), edges };
}

/** Node ids adjacent to the selection (for highlight/dim). */
export function neighbourhoodOf(id: string | null, edges: EdgeOut[]): Set<string> {
  const out = new Set<string>();
  if (!id) return out;
  out.add(id);
  for (const e of edges) {
    if (e.source === id) out.add(e.target);
    if (e.target === id) out.add(e.source);
  }
  return out;
}
