import { describe, expect, it } from "vitest";

import graph from "@/test/recorded/graph.json";
import neighborhood from "@/test/recorded/neighborhood_delta.json";
import type { GraphOut } from "@/lib/api/types";

import { initialState, neighbourhoodOf, reducer, visibleGraph } from "../state";

const G = graph as unknown as GraphOut;
const N = neighborhood as unknown as GraphOut;
const sub = (ids: string[]): GraphOut => ({
  ...G, nodes: G.nodes.filter((n) => ids.includes(n.id)), edges: G.edges.filter((e) => ids.includes(e.source) && ids.includes(e.target)),
});

describe("explorer reducer", () => {
  it("loads every node from the backend graph", () => {
    const s = reducer(initialState, { type: "load", graph: G });
    expect(s.visible).toHaveLength(G.nodes.length);
    expect(visibleGraph(s).edges).toHaveLength(G.edges.length);
  });

  it("expands a node and collapses it again", () => {
    let s = reducer(initialState, { type: "load", graph: sub(["Application:A-DELTA"]) });
    s = reducer(s, { type: "expand", id: "Application:A-DELTA", graph: N });
    const added = s.expansions["Application:A-DELTA"];
    expect(added.length).toBe(N.nodes.length - 1);
    expect(s.visible).toEqual(expect.arrayContaining(N.nodes.map((n) => n.id)));
    s = reducer(s, { type: "collapse", id: "Application:A-DELTA" });
    expect(s.visible).toEqual(["Application:A-DELTA"]);
    expect(s.expansions["Application:A-DELTA"]).toBeUndefined();
  });

  it("collapse keeps nodes another expansion also brought in, and the selection", () => {
    let s = reducer(initialState, { type: "load", graph: sub(["Application:A-DELTA"]) });
    s = reducer(s, { type: "expand", id: "Application:A-DELTA", graph: N });
    const shared = s.expansions["Application:A-DELTA"][0];
    s = { ...s, expansions: { ...s.expansions, "Other:1": [shared] } };
    const selected = s.expansions["Application:A-DELTA"][1];
    s = reducer(s, { type: "select-node", id: selected });
    s = reducer(s, { type: "collapse", id: "Application:A-DELTA" });
    expect(s.visible).toEqual(expect.arrayContaining(["Application:A-DELTA", shared, selected]));
  });

  it("filters by class and relationship without losing data", () => {
    let s = reducer(initialState, { type: "load", graph: G });
    s = reducer(s, { type: "toggle-class", className: "Incident" });
    expect(visibleGraph(s).nodes.some((n) => n.class_name === "Incident")).toBe(false);
    s = reducer(s, { type: "toggle-relationship", key: "runsOn" });
    expect(visibleGraph(s).edges.some((e) => e.property === "runsOn")).toBe(false);
    s = reducer(s, { type: "toggle-class", className: "Incident" });
    expect(visibleGraph(s).nodes.some((n) => n.class_name === "Incident")).toBe(true);
    expect(Object.keys(s.nodes)).toHaveLength(G.nodes.length);
  });

  it("focus replaces the canvas with the neighbourhood and selects the root", () => {
    const s = reducer(reducer(initialState, { type: "load", graph: G }), { type: "focus", id: "Application:A-DELTA", graph: N });
    expect(s.mode).toBe("focus");
    expect(s.visible.sort()).toEqual(N.nodes.map((n) => n.id).sort());
    expect(s.selectedNode).toBe("Application:A-DELTA");
  });

  it("set-path makes path nodes visible", () => {
    let s = reducer(initialState, { type: "load", graph: sub(["Application:A-DELTA"]) });
    s = reducer(s, { type: "set-path", from: "Application:A-DELTA", to: "Department:D-PAY", found: true, graph: G,
      steps: [{ edge_id: "x", from: "Application:A-DELTA", to: "Department:D-PAY", forward: true, statement: "s", evidence: [] }] });
    expect(s.visible).toContain("Department:D-PAY");
    expect(reducer(s, { type: "clear-path" }).path).toBeNull();
  });

  it("neighbourhoodOf returns the node and its direct neighbours", () => {
    const ids = neighbourhoodOf("Application:A-DELTA", G.edges);
    expect(ids.has("Application:A-DELTA")).toBe(true);
    expect(ids.has("Department:D-PAY")).toBe(true);
    expect(ids.has("Department:D-CX")).toBe(false);
  });
});
