import { describe, expect, it } from "vitest";

import graph from "@/test/recorded/graph.json";

import { COLUMN_GAP, layoutGraph } from "../layout";

const nodes = graph.nodes.map((n) => ({ id: n.id, className: n.class_name, label: n.label }));

describe("banded layout", () => {
  it("is deterministic", () => {
    const a = layoutGraph(nodes, graph.edges);
    const b = layoutGraph([...nodes].reverse(), [...graph.edges].reverse());
    for (const n of nodes) expect(a.get(n.id)).toEqual(b.get(n.id));
  });

  it("puts applications in the hub column and resources to the right", () => {
    const p = layoutGraph(nodes, graph.edges);
    for (const n of nodes) {
      const x = p.get(n.id)!.x;
      if (n.className === "Application") expect(x).toBe(COLUMN_GAP);
      if (n.className === "CloudResource") expect(x).toBe(2 * COLUMN_GAP);
      if (n.className === "Department" || n.className === "Incident") expect(x).toBe(0);
    }
  });

  it("never overlaps two nodes", () => {
    const p = [...layoutGraph(nodes, graph.edges).values()].map((v) => `${v.x}:${v.y}`);
    expect(new Set(p).size).toBe(p.length);
  });
});
