import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ApplicationHealth, GraphOut, IncidentImpact } from "@/lib/api/types";
import graph from "@/test/recorded/graph.json";
import insight from "@/test/recorded/insight_atlas.json";
import { mockFetch, renderWithQuery } from "@/test/utils";

import { ImpactDiagram } from "../intelligence/ImpactDiagram";
import { Intelligence } from "../intelligence/Intelligence";
import { buildTrace, columns, defaultSubject, edgePath, LABEL_ZONE, layoutColumns, parseStatement, whySentence } from "../intelligence/trace";

const push = vi.fn();
const replace = vi.fn();
let search = new URLSearchParams();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace }), useSearchParams: () => search, usePathname: () => "/intelligence" }));

const ER = "REVORA_DB.ONTOLOGY.ENTITY_RELATIONSHIPS";
const FK = "REVORA_DB.CORE.INCIDENTS.APPLICATION_ID";
const affects = { edge_id: "e1", from: "Incident:INC002", to: "Application:APP005", forward: true, statement: "INC002 (Incident) —affects→ Orion Identity (Application)", evidence: [{ kind: "foreign_key", source: FK, detail: null }, { kind: "relationship_table", source: ER, detail: "row 13" }] };
const runsOn = { edge_id: "e2", from: "Application:APP005", to: "CloudResource:RES006", forward: true, statement: "Orion Identity (Application) —runs on→ orion-auth-01 (CloudResource)", evidence: [{ kind: "relationship_table", source: ER, detail: "row 11" }] };
const ownedBy = { edge_id: "e3", from: "Application:APP005", to: "Department:DEP001", forward: true, statement: "Orion Identity (Application) —owned by→ Platform Engineering (Department)", evidence: [{ kind: "relationship_table", source: ER, detail: "row 5" }] };
const dependsOn = { edge_id: "e4", from: "Application:APP005", to: "Application:APP009", forward: false, statement: "Vega Portal (Application) —depends on→ Orion Identity (Application)", evidence: [{ kind: "relationship_table", source: ER, detail: "row 20" }] };

/** The live INC002 impact shape, plus one dependent application. */
const impact = {
  subject: { id: "Incident:INC002", class_name: "Incident", label: "INC002", depth: null },
  paths: [
    { purpose: "affected application", steps: [affects] },
    { purpose: "resource of the affected application", steps: [affects, runsOn] },
    { purpose: "owning department", steps: [affects, ownedBy] },
    { purpose: "dependent application", steps: [affects, dependsOn] },
  ],
  calculation: ["Affected applications: edges of property `affects` from the incident."],
  semantic_metric: "SERVICE_HEALTH_V2.unresolved_incidents (promoted view definition, computed on CORE)",
  data_gaps: [],
  provenance: { source: "snowflake", generated_at: "2026-12-15T16:55:53+00:00", objects: ["REVORA_DB.CORE.INCIDENTS"], truncated: false, notes: [], query_ids: ["01qid-abc"] },
  facts: { severity: "CRITICAL", status: "OPEN", opened_at: "2026-12-09 14:00:00", unresolved: true },
  affected_applications: [{ id: "Application:APP005", class_name: "Application", label: "Orion Identity", depth: null }],
  related_resources: [{ id: "CloudResource:RES006", class_name: "CloudResource", label: "orion-auth-01", depth: null }],
  owning_departments: [{ id: "Department:DEP001", class_name: "Department", label: "Platform Engineering", depth: null }],
  dependent_applications: [{ id: "Application:APP009", class_name: "Application", label: "Vega Portal", depth: 1 }],
} as unknown as IncidentImpact;

const incidents = {
  incidents: [
    { incident_id: "INC-1004", application_id: "A-COBALT", severity: "MEDIUM", status: "RESOLVED", opened_at: "2026-11-07T09:30:00Z", unresolved: false },
    { incident_id: "INC-1005", application_id: "A-EMBER", severity: "LOW", status: "ACKNOWLEDGED", opened_at: "2026-11-09T17:12:00Z", unresolved: true },
    { incident_id: "INC-1002", application_id: "A-DELTA", severity: "CRITICAL", status: "OPEN", opened_at: "2026-11-03T22:41:00Z", unresolved: true },
    { incident_id: "INC-1001", application_id: "A-ATLAS", severity: "CRITICAL", status: "INVESTIGATING", opened_at: "2026-11-02T08:14:00Z", unresolved: true },
  ],
  truncated: false,
  provenance: graph.provenance,
};

describe("investigate: trace logic", () => {
  it("parses the API's relationship statements", () => {
    expect(parseStatement(runsOn.statement)).toEqual({ sourceLabel: "Orion Identity", sourceClass: "Application", label: "runs on", targetLabel: "orion-auth-01", targetClass: "CloudResource" });
    expect(parseStatement("not a statement")).toBeNull();
  });

  it("roots the trace at the incident with hops and recorded directions", () => {
    const t = buildTrace("incident", impact);
    expect(t.subject.severity).toBe("CRITICAL");
    expect([...t.nodes.values()].map((n) => [n.id, n.hop])).toEqual([
      ["Incident:INC002", 0], ["Application:APP005", 1], ["CloudResource:RES006", 2], ["Department:DEP001", 2], ["Application:APP009", 2],
    ]);
    const dep = t.edges.get("e4")!;
    expect([dep.parent, dep.child]).toEqual(["Application:APP005", "Application:APP009"]);
    expect([dep.source, dep.target]).toEqual(["Application:APP009", "Application:APP005"]); // forward: false
    expect(t.edges.get("e1")!.purposes).toHaveLength(4);
  });

  it("explains why each entity is affected from the path statements", () => {
    const t = buildTrace("incident", impact);
    expect(whySentence(t, "Application:APP005", "incident")).toBe("Orion Identity is affected because INC002 affects it directly.");
    expect(whySentence(t, "CloudResource:RES006", "incident")).toBe("orion-auth-01 is affected because Orion Identity, which INC002 affects, runs on it.");
    expect(whySentence(t, "Department:DEP001", "incident")).toBe("Platform Engineering is affected because Orion Identity, which INC002 affects, is owned by it.");
    expect(whySentence(t, "Application:APP009", "incident")).toBe("Vega Portal is affected because it depends on Orion Identity, which INC002 affects.");
  });

  it("follows backward steps for an application and attaches listed entities through recorded map edges", () => {
    const t = buildTrace("application", insight as unknown as ApplicationHealth, graph as unknown as GraphOut);
    expect(whySentence(t, "Incident:INC-1001", "application")).toBe("Card authorisations timing out is connected to Atlas Billing because it affects Atlas Billing.");
    const delta = t.edges.get(t.nodes.get("Application:A-DELTA")!.via!)!;
    expect(delta.origin).toBe("map");
    expect(delta.label).toBe("depends on");
    expect(t.nodes.get("Application:A-BEACON")!.hop).toBe(1);
    expect(t.unplaced).toEqual([]);
  });

  it("chooses the most severe unresolved incident, oldest first on a tie", () => {
    expect(defaultSubject(incidents.incidents)).toBe("Incident:INC-1001");
    expect(defaultSubject([])).toBeNull();
    expect(defaultSubject([incidents.incidents[0]])).toBeNull(); // resolved only
  });

  it("lays columns out without overlapping boxes or labels, and stacks when too narrow", () => {
    const t = buildTrace("incident", impact);
    const cols = columns(t);
    const l = layoutColumns(cols, 1000)!;
    expect(l).not.toBeNull();
    for (const col of cols) {
      const bs = col.map((n) => l.boxes.get(n.id)!);
      for (let i = 1; i < bs.length; i++) expect(bs[i].y).toBeGreaterThanOrEqual(bs[i - 1].y + bs[i - 1].h);
    }
    // the gap between columns holds the label zone plus a curve
    expect(l.gap).toBeGreaterThan(LABEL_ZONE);
    expect(edgePath(l.boxes.get("Incident:INC002")!, l.boxes.get("Application:APP005")!)).toMatch(/^M.* C.* H\d/);
    expect(layoutColumns(cols, 360)).toBeNull();
  });
});

describe("investigate: page", () => {
  beforeEach(() => {
    push.mockReset();
    replace.mockReset();
    localStorage.clear();
  });

  const routes = {
    "api/v1/graph?": graph,
    "api/v1/incidents": incidents,
    "applications/Application%3AA-ATLAS/health": insight,
    "incidents/Incident%3AINC-1001/impact": { ...impact, subject: { id: "Incident:INC-1001", class_name: "Incident", label: "Card authorisations timing out", depth: null } },
  };

  it("shows an application subject with its heading, evidence and plain-English reasons", async () => {
    search = new URLSearchParams("entity=Application:A-ATLAS");
    mockFetch(routes);
    const user = userEvent.setup();
    const { container } = renderWithQuery(<Intelligence />);
    expect(await screen.findByRole("heading", { name: "Atlas Billing", level: 2 })).toBeInTheDocument();
    const evidence = screen.getByRole("complementary", { name: "Evidence" });
    expect(evidence).toHaveTextContent("SERVICE_HEALTH_V2");
    expect(evidence).toHaveTextContent(/ENTITY_RELATIONSHIPS|INCIDENTS/);
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getAllByText(/Fixture data · not Snowflake/).length).toBeGreaterThan(0);

    const entities = screen.getByRole("list", { name: "Connected entities, nearest first" });
    await user.click(within(entities).getByRole("button", { name: /^k8s-prod-east/ }));
    const why = screen.getByRole("region", { name: "Why it is affected" });
    expect(why).toHaveTextContent("k8s-prod-east is connected to Atlas Billing because Atlas Billing runs on it directly.");
    expect(within(why).getByText(/row 6/)).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(why).toHaveTextContent("Select a box to see why");

    await user.click(within(entities).getByRole("button", { name: /^Card authorisations timing out/ }));
    await user.click(screen.getByRole("button", { name: /Investigate Card authorisations timing out/ }));
    expect(push).toHaveBeenLastCalledWith(`/intelligence?entity=${encodeURIComponent("Incident:INC-1001")}`, { scroll: false });

    const res = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(res.violations.map((v) => v.id)).toEqual([]);
  });

  it("defaults to the most severe open incident and writes it to the URL", async () => {
    search = new URLSearchParams();
    mockFetch(routes);
    renderWithQuery(<Intelligence />);
    const cards = await screen.findByRole("list", { name: "Incidents" });
    // open incidents only, most severe and oldest first; the resolved one is behind a toggle
    expect(within(cards).getAllByRole("button").map((b) => b.textContent)).toEqual([
      expect.stringContaining("Card authorisations timing out"),
      expect.stringContaining("Ledger replication lag"),
      expect.stringContaining("Delayed email notifications"),
    ]);
    expect(within(cards).getAllByRole("button")[0]).toHaveTextContent("affects Atlas Billing");
    expect(replace).toHaveBeenCalledWith(`/intelligence?entity=${encodeURIComponent("Incident:INC-1001")}`, { scroll: false });
  });

  it("searches applications and departments and picks one", async () => {
    search = new URLSearchParams("entity=Application:A-ATLAS");
    mockFetch(routes);
    const user = userEvent.setup();
    renderWithQuery(<Intelligence />);
    await user.type(await screen.findByRole("searchbox", { name: /application or department/i }), "pay");
    const list = screen.getByRole("list", { name: "Applications and departments" });
    expect(within(list).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Payments, Department"]);
    await user.click(within(list).getByRole("button", { name: "Payments, Department" }));
    expect(push).toHaveBeenLastCalledWith(`/intelligence?entity=${encodeURIComponent("Department:D-PAY")}`, { scroll: false });
  });
});

describe("investigate: diagram", () => {
  it("draws labelled arrows in the recorded direction and highlights the selected path", async () => {
    const t = buildTrace("incident", impact);
    const onSelect = vi.fn();
    const { container, rerender } = renderWithQuery(<ImpactDiagram trace={t} selected={null} onSelect={onSelect} run={0} width={1100} />);
    const nodes = within(screen.getByRole("list", { name: "Connected entities, nearest first" })).getAllByRole("button");
    expect(nodes).toHaveLength(5);
    expect(screen.getByRole("button", { name: /^orion-auth-01/ })).toHaveAccessibleDescription("orion-auth-01, Cloud resource: Orion Identity runs on it");
    expect(screen.getByRole("button", { name: /^Vega Portal/ })).toHaveAccessibleDescription("Vega Portal, Application: depends on Orion Identity");
    expect(container.textContent).toContain("runs on →");
    expect(container.textContent).toContain("← depends on");
    await userEvent.click(nodes[2]);
    expect(onSelect).toHaveBeenCalledWith(nodes[2].getAttribute("data-node"));
    rerender(<ImpactDiagram trace={t} selected="CloudResource:RES006" onSelect={onSelect} run={0} width={1100} />);
    expect(screen.getByRole("button", { name: /^orion-auth-01/ })).toHaveAttribute("aria-pressed", "true");
  });
});
