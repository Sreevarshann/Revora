import { describe, expect, it } from "vitest";

import graph from "@/test/recorded/graph.json";
import type { GraphOut } from "@/lib/api/types";

import { buildOutline } from "../hierarchy";

const G = graph as unknown as GraphOut;

describe("hierarchy outline", () => {
  const o = buildOutline(G.nodes, G.edges);

  it("places every application exactly once: under its recorded owner or as unowned", () => {
    const placed = [...o.departments.flatMap((d) => d.apps), ...o.unowned].map((a) => a.app.id);
    const apps = G.nodes.filter((n) => n.class_name === "Application").map((n) => n.id);
    // an application with two owners would appear twice; the fixture has none
    expect([...placed].sort()).toEqual([...apps].sort());
  });

  it("follows ownedBy and runsOn edges only", () => {
    for (const d of o.departments) {
      for (const a of d.apps) {
        expect(G.edges.some((e) => e.source === a.app.id && e.target === d.dept.id && e.property === "ownedBy")).toBe(true);
        for (const r of a.runsOn) expect(G.edges.some((e) => e.source === a.app.id && e.target === r.id && e.property === "runsOn")).toBe(true);
      }
    }
  });

  it("lists the fixture's ownerless application separately instead of guessing", () => {
    expect(o.unowned.map((a) => a.app.entity_id)).toContain("A-FERRO");
  });

  it("is sorted and stable regardless of input order", () => {
    const again = buildOutline([...G.nodes].reverse(), [...G.edges].reverse());
    expect(again).toEqual(o);
    const names = o.departments.map((d) => d.dept.label);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });
});
