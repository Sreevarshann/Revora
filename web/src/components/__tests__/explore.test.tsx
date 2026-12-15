import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";

import entity from "@/test/recorded/entity_atlas.json";
import graph from "@/test/recorded/graph.json";
import insight from "@/test/recorded/insight_atlas.json";
import ontology from "@/test/recorded/ontology.json";
import shacl from "@/test/recorded/shacl.json";
import type { EdgeOut, GraphOut, InsightPath, NodeOut } from "@/lib/api/types";
import { EXPERIENCE_KEY } from "@/lib/experience";
import { impactSequence } from "@/lib/graph/impact";
import { inferredEdges, predicateLabel, proofTree, type Inference } from "@/lib/graph/inferred";
import { edgeMidpoint, visibleLabels } from "@/lib/graph/labels";
import { chainOf, indexGraph, orderColumns } from "@/lib/graph/lens";
import { classCounts, mapExample, relationshipCounts } from "@/lib/graph/legend";
import { displayName, subtitle } from "@/lib/graph/visual";
import { mockFetch, renderWithQuery } from "@/test/utils";

import { ColumnsLens } from "../explorer/ColumnsLens";
import { Explorer, MODE_KEY } from "../explorer/Explorer";
import { ImpactPanel, InferredEdgeInspector } from "../explorer/Inspector";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/explorer" }));

const G = graph as unknown as GraphOut;
const nodes = G.nodes as NodeOut[];
const edges = G.edges as EdgeOut[];
const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));

const owns: Inference = {
  subject: "Department:D-PAY", predicate: "owns", object: "Application:A-ATLAS", rule: "prp-inv1",
  rule_description: "A relationship implies its declared inverse in the other direction.",
  premises: [["Application:A-ATLAS", "ownedBy", "Department:D-PAY"]],
  asserted_basis: [["Application:A-ATLAS", "ownedBy", "Department:D-PAY"]],
  explanation: {
    fact: ["Department:D-PAY", "owns", "Application:A-ATLAS"], rule: "prp-inv1",
    premises: [{ fact: ["Application:A-ATLAS", "ownedBy", "Department:D-PAY"], rule: "asserted", source: "REVORA_DB.ONTOLOGY.ENTITY_RELATIONSHIPS" }],
  },
};
const typeFact: Inference = { ...owns, predicate: "rdf:type", object: "TechnologyAsset", rule: "cax-sco" };
const offMap: Inference = { ...owns, subject: "Department:D-NOWHERE" };
const duplicate: Inference = { ...owns, subject: "Application:A-ATLAS", predicate: "ownedBy", object: "Department:D-PAY" };

const routes = {
  "api/v1/graph?": graph,
  "api/v1/ontology": ontology,
  "graph/entities/Application%3AA-ATLAS": entity,
  "applications/Application%3AA-ATLAS/health": insight,
  "api/v1/ontology/shacl": shacl,
  "ontology/inferences": { profile: "p", rules: { "prp-inv1": "inverse" }, asserted_facts: 23, inferred_facts: 2, schema_axioms_used: 1, by_rule: {}, inconsistencies: [], complete: true, stopped_by: null, rounds: 1, duration_ms: 1, limits: {}, entity: null, total_matching: 2, truncated: false, provenance: G.provenance, items: [owns, typeFact] },
};

afterEach(() => window.localStorage.clear());

describe("inferred relationships", () => {
  it("keeps only relationship predicates between drawn entities, never rdf:type or what the data already asserts", () => {
    const drawn = new Set(nodes.map((n) => n.id));
    const out = inferredEdges([owns, typeFact, offMap, duplicate], drawn, edges);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ source: "Department:D-PAY", target: "Application:A-ATLAS", predicate: "owns", label: "owns" });
  });

  it("reads predicates the way a person would", () => {
    expect(predicateLabel("affectedBy")).toBe("affected by");
    expect(predicateLabel("rev:runsOn")).toBe("runs on");
    expect(predicateLabel("someNewThing")).toBe("some new thing");
  });

  it("turns the explanation into a proof tree down to asserted facts", () => {
    const t = proofTree(owns.explanation)!;
    expect(t.rule).toBe("prp-inv1");
    expect(t.premises[0]).toMatchObject({ rule: "asserted", source: "REVORA_DB.ONTOLOGY.ENTITY_RELATIONSHIPS" });
    expect(proofTree({ nonsense: true })).toBeNull();
  });
});

describe("impact propagation", () => {
  const step = (edge: string, from: string, to: string) => ({ edge_id: edge, from, to, forward: true, statement: `${from} → ${to}`, evidence: [] });
  const paths: InsightPath[] = [
    { purpose: "affected application", steps: [step("e1", "Incident:I", "Application:A")] },
    { purpose: "resource of the affected application", steps: [step("e1", "Incident:I", "Application:A"), step("e2", "Application:A", "CloudResource:R")] },
    { purpose: "owning department", steps: [step("e1", "Incident:I", "Application:A"), step("e3", "Application:A", "Department:D")] },
  ];

  it("orders steps hop by hop and reaches each entity at its earliest hop", () => {
    const s = impactSequence("Incident:I", paths);
    expect(s.nodes.get("Incident:I")).toBe(0);
    expect(s.nodes.get("Application:A")).toBe(1);
    expect(s.nodes.get("CloudResource:R")).toBe(2);
    expect(s.edges.get("e1")).toBe(0);
    expect(s.edges.get("e3")).toBe(1);
    expect(s.hops.map((h) => h.steps.length)).toEqual([1, 2]);
    expect(s.hops[0].steps[0].purposes).toEqual(["affected application", "resource of the affected application", "owning department"]);
  });

  it("lists the hops in the inspector and offers replay", async () => {
    const onReplay = vi.fn();
    const user = userEvent.setup();
    renderWithQuery(<ImpactPanel incident="INC-1" loading={false} error={null} sequence={impactSequence("Incident:I", paths)} missing={1}
      onReplay={onReplay} onClear={() => {}} onSelectEdge={() => {}} />);
    expect(screen.getByText("Step 1")).toBeInTheDocument();
    expect(screen.getByText("Step 2")).toBeInTheDocument();
    expect(screen.getByText(/1 step involves entities not drawn/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Replay" }));
    expect(onReplay).toHaveBeenCalled();
  });
});

describe("labels and legend", () => {
  it("collapses a lower-priority label that would overlap, and keeps the selection's", () => {
    const keep = visibleLabels([
      { id: "a", text: "owned by", priority: 1, x: 100, y: 100 },
      { id: "b", text: "runs on", priority: 10, x: 104, y: 104 },
      { id: "c", text: "affects", priority: 1, x: 100, y: 200 },
    ]);
    expect([...keep].sort()).toEqual(["b", "c"]);
  });

  it("puts an edge label halfway between the handles", () => {
    expect(edgeMidpoint({ x: 0, y: 0 }, { x: 340, y: 84 })).toEqual({ x: (224 + 340) / 2, y: (26 + 110) / 2 });
  });

  it("counts classes in reading order and relationships by frequency", () => {
    expect(classCounts(nodes).map((c) => c.className)).toEqual(["Department", "Application", "CloudResource", "Incident"]);
    expect(relationshipCounts(edges)[0]).toMatchObject({ key: "runsOn", count: 8 });
  });

  it("explains the map with a real chain from the data, preferring an application with an open incident", () => {
    const ex = mapExample(nodes, edges)!;
    expect(ex.department.label).toBe("Payments");
    expect(ex.application.label).toBe("Atlas Billing");
    expect(ex.resource).not.toBeNull();
    expect(ex.incident?.label).toBe("Card authorisations timing out");
  });

  it("names incidents by title and summarises attributes without inventing any", () => {
    const live = { label: "INC001", class_name: "Incident", attributes: { INCIDENT_TITLE: "Database slow", SEVERITY: "HIGH", STATUS: "OPEN" } };
    expect(displayName(live)).toBe("Database slow");
    expect(subtitle(live)).toBe("INC001 · High · open");
    expect(subtitle(byId["Department:D-PAY"])).toBeNull();
  });
});

describe("columns lens", () => {
  it("orders connected cards together and lights the selection's chain", async () => {
    const ix = indexGraph(nodes, edges);
    const chain = chainOf(ix, "Application:A-ATLAS");
    expect(chain.has("Department:D-PAY")).toBe(true);
    expect(chain.has("Incident:INC-1001")).toBe(true);
    expect(chain.has("Department:D-CX")).toBe(false);
    expect(orderColumns(ix, ["Department", "Application"])[0][0].label).toBe("Customer Experience");

    const onSelect = vi.fn();
    const user = userEvent.setup();
    renderWithQuery(<ColumnsLens nodes={nodes} edges={edges} selected="Application:A-ATLAS" onSelect={onSelect} alerts={new Map()} expert={false} />);
    expect(screen.getByRole("button", { name: "Application Atlas Billing" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("radio", { name: "Impact" }));
    expect(screen.getByRole("region", { name: "Incidents" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Department Payments" }));
    expect(onSelect).toHaveBeenCalledWith("Department:D-PAY");
  });
});

describe("explorer experience levels", () => {
  it("Expert starts in Expert mode with the ontology class hierarchy", async () => {
    window.localStorage.setItem(EXPERIENCE_KEY, "expert");
    mockFetch(routes);
    renderWithQuery(<Explorer />);
    expect(await screen.findByRole("radio", { name: "Expert" })).toHaveAttribute("aria-checked", "true");
    expect((await screen.findAllByRole("list", { name: "Ontology class hierarchy" })).length).toBeGreaterThan(0);
    expect(screen.queryByText("How to read this map")).toBeNull();
  });

  it("Guided starts in Simple with a note that explains the map from real data", async () => {
    mockFetch(routes);
    renderWithQuery(<Explorer />);
    expect(await screen.findByRole("radio", { name: "Simple" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("How to read this map")).toBeInTheDocument();
    expect(screen.getAllByText("Payments").length).toBeGreaterThan(0);
  });

  it("respects a mode the visitor chose, whatever the experience level", async () => {
    window.localStorage.setItem(EXPERIENCE_KEY, "expert");
    window.localStorage.setItem(MODE_KEY, "simple");
    mockFetch(routes);
    const user = userEvent.setup();
    renderWithQuery(<Explorer />);
    expect(await screen.findByRole("radio", { name: "Simple" })).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("radio", { name: "Explore" }));
    expect(window.localStorage.getItem(MODE_KEY)).toBe("explore");
  });

  it("asks for inferred relationships only when the toggle is turned on", async () => {
    const { calls } = mockFetch(routes);
    const user = userEvent.setup();
    renderWithQuery(<Explorer />);
    const toggle = await screen.findByRole("switch", { name: /Show inferred/ });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(calls.some((u) => u.includes("ontology/inferences"))).toBe(false);
    // jsdom's matchMedia stub matches every query, so Simple shows the phone outline; draw the diagram
    await user.click(screen.getByRole("radio", { name: "Explore" }));
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "true");
    const rels = await screen.findByRole("group", { name: "Show or hide relationship types" });
    expect(await within(rels).findByText(/inferred/)).toHaveTextContent(/inferred\s*1/);
    const url = calls.find((u) => u.includes("ontology/inferences"))!;
    expect(url).toContain("include_types=false");
  });
});

describe("inferred relationship inspector", () => {
  it("shows the rule, the proof chain and the asserted basis, and passes axe", async () => {
    const [edge] = inferredEdges([owns], new Set(nodes.map((n) => n.id)), []);
    const { container } = renderWithQuery(<InferredEdgeInspector edge={edge} nodes={byId} onSelectNode={() => {}} onClose={() => {}} />);
    expect(screen.getByRole("heading", { name: "owns", level: 2 })).toBeInTheDocument();
    expect(screen.getByText(owns.rule_description)).toBeInTheDocument();
    const proof = screen.getByRole("list", { name: "Proof chain" });
    expect(within(proof).getByText(/asserted/)).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Asserted basis" })).getByText(/owned by/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "inferred relationship" })).toBeInTheDocument(); // the glossary term
    const res = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(res.violations.map((v) => v.id)).toEqual([]);
  });
});
