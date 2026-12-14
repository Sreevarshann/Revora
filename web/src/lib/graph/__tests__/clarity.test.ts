import { describe, expect, it } from "vitest";

import graph from "@/test/recorded/graph.json";
import type { Change, EntityDetail, GraphOut } from "@/lib/api/types";

import { describeRefs, inventory, modelSentence, summarise } from "../../ossie/summary";
import { guidedQuestions, listing, overviewSentence, relationshipGroups } from "../explain";
import { applyMode, incidentAlerts, isOpenIncident } from "../modes";

const G = graph as unknown as GraphOut;
const byId = Object.fromEntries(G.nodes.map((n) => [n.id, n]));

/** The entity-detail shape the Inspector receives, rebuilt from the recorded graph. */
function detail(id: string): EntityDetail {
  const edges = G.edges.filter((e) => e.source === id || e.target === id);
  const others = new Set(edges.map((e) => (e.source === id ? e.target : e.source)));
  return { node: byId[id], edges, neighbours: G.nodes.filter((n) => others.has(n.id)), provenance: G.provenance } as EntityDetail;
}

describe("graph modes", () => {
  it("simple mode drops incident nodes and every edge that touches one", () => {
    const { nodes, edges } = applyMode("simple", G.nodes, G.edges);
    expect(nodes.some((n) => n.class_name === "Incident")).toBe(false);
    const ids = new Set(nodes.map((n) => n.id));
    expect(edges.every((e) => ids.has(e.source) && ids.has(e.target))).toBe(true);
    expect(nodes.length).toBe(G.nodes.filter((n) => n.class_name !== "Incident").length);
  });

  it("explore and expert modes draw everything", () => {
    for (const m of ["explore", "expert"] as const) {
      expect(applyMode(m, G.nodes, G.edges)).toEqual({ nodes: G.nodes, edges: G.edges });
    }
  });

  it("alerts count only open incidents, per affected entity", () => {
    const alerts = incidentAlerts(byId, G.edges);
    const open = G.nodes.filter(isOpenIncident);
    const total = [...alerts.values()].reduce((a, x) => a + x.open, 0);
    // every open incident in the fixture affects exactly one application
    expect(total).toBe(open.length);
    for (const [id, a] of alerts) {
      expect(byId[id].class_name).not.toBe("Incident");
      expect(a.incidents.every((i) => isOpenIncident(byId[i]))).toBe(true);
      expect(a.critical).toBeLessThanOrEqual(a.open);
    }
  });

  it("treats RESOLVED and CLOSED as not open, case-insensitively", () => {
    const inc = G.nodes.find((n) => n.class_name === "Incident")!;
    expect(isOpenIncident({ ...inc, attributes: { ...inc.attributes, STATUS: "closed" } })).toBe(false);
    expect(isOpenIncident({ ...inc, attributes: { ...inc.attributes, STATUS: "RESOLVED" } })).toBe(false);
    expect(isOpenIncident({ ...inc, attributes: { ...inc.attributes, STATUS: "MITIGATED" } })).toBe(true);
  });
});

describe("plain-language explanations", () => {
  const app = G.nodes.find((n) => n.class_name === "Application" && G.edges.some((e) => e.source === n.id && e.property === "ownedBy"))!;

  it("lists phrases in a fixed order and covers every edge exactly once", () => {
    const d = detail(app.id);
    const groups = relationshipGroups(d);
    expect(groups.reduce((a, g) => a + g.items.length, 0)).toBe(d.edges.length);
    expect(groups[0].phrase).toBe("Owned by");
  });

  it("is deterministic regardless of edge order", () => {
    const d = detail(app.id);
    const reversed = { ...d, edges: [...d.edges].reverse(), neighbours: [...d.neighbours].reverse() };
    expect(overviewSentence(reversed)).toBe(overviewSentence(d));
    expect(relationshipGroups(reversed)).toEqual(relationshipGroups(d));
  });

  it("names the owner in the overview sentence", () => {
    const d = detail(app.id);
    const owner = d.edges.find((e) => e.property === "ownedBy" && e.source === app.id)!;
    expect(overviewSentence(d)).toContain(`owned by ${byId[owner.target].label}`);
  });

  it("reports unmapped relationship codes without interpreting them", () => {
    // The recorded fixture must keep one unmapped edge; without it this test would check nothing.
    const unmapped = G.edges.find((e) => e.property === null);
    expect(unmapped).toBeDefined();
    const g = relationshipGroups(detail(unmapped!.source)).find((x) => !x.mapped)!;
    expect(g.phrase).toContain("recorded, not interpreted");
  });

  it("answers guided questions only from recorded edges", () => {
    const d = detail(app.id);
    const owner = guidedQuestions("Application").find((q) => q.id === "owner")!.answer(d);
    expect(owner.entities.every((e) => d.neighbours.some((n) => n.id === e.id))).toBe(true);
    const wrong = guidedQuestions("Application").find((q) => q.id === "wrong")!.answer(d);
    const openHere = d.neighbours.filter(isOpenIncident).length;
    expect(wrong.entities.length).toBe(openHere);
    expect(wrong.text.startsWith(openHere ? "Yes" : "No open incidents")).toBe(true);
  });

  it("joins lists like a person would", () => {
    expect(listing([])).toBe("");
    expect(listing(["A"])).toBe("A");
    expect(listing(["A", "B"])).toBe("A and B");
    expect(listing(["A", "B", "C"])).toBe("A, B and C");
  });
});

describe("Ossie change summary", () => {
  const ch = (object_type: string, path: string, message: string): Change => ({ kind: "semantic", object_type, path, message, a: null, b: null, compatibility: "breaking", affects_metrics: [] });
  const doc = {
    semantic_model: [{
      name: "M",
      datasets: [{ name: "d1", fields: [{ name: "f1" }, { name: "f2" }] }, { name: "d2", fields: [{ name: "g1" }] }],
      relationships: [{ name: "r1" }],
      metrics: [{ name: "m1" }, { name: "m2" }],
    }],
  };

  it("inventories every named object", () => {
    expect(inventory(doc).map((o) => `${o.type}:${o.path}`)).toEqual([
      "model:M", "dataset:d1", "field:d1.f1", "field:d1.f2", "dataset:d2", "field:d2.g1", "relationship:r1", "metric:m1", "metric:m2",
    ]);
  });

  it("groups changes per object and counts the rest as unchanged", () => {
    const s = summarise([
      ch("metric", "m3", "metric added"),
      ch("metric", "m1", "ANSI_SQL expression changed"),
      ch("metric", "m1", "SNOWFLAKE expression changed"),
      ch("dataset", "d2", "dataset removed"),
      ch("field", "d1.f1", "description changed"),
    ], inventory(doc));
    expect(s.added).toEqual([{ type: "metric", path: "m3" }]);
    expect(s.removed).toEqual([{ type: "dataset", path: "d2" }]);
    expect(s.modified.map((r) => r.path)).toEqual(["d1.f1", "m1"]);
    // 9 objects; d2 and its field g1 removed, f1 and m1 modified → M, d1, f2, r1, m2
    expect(s.unchanged).toBe(5);
    expect(describeRefs([...s.modified, ...s.removed])).toBe("1 dataset, 1 field, 1 metric");
  });

  it("an add or remove outranks edits on the same object", () => {
    const s = summarise([ch("metric", "m1", "description changed"), ch("metric", "m1", "metric removed")]);
    expect(s.removed).toHaveLength(1);
    expect(s.modified).toHaveLength(0);
    expect(s.unchanged).toBeNull();
  });

  it("describes a model without awkward zero counts", () => {
    expect(modelSentence({ name: "X", datasets: 1, fields: 5, relationships: 0, metrics: 8, dialects: ["SNOWFLAKE"] }))
      .toBe("X describes 1 dataset with 5 fields and defines 8 metrics. Expressions are written for SNOWFLAKE.");
  });
});
