import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";

import type { Bridge, ContractReport, NativeMetrics, SemanticViewDetail } from "@/lib/api/types";
import bridge from "@/test/recorded/bridge.json";
import contract from "@/test/recorded/contract.json";
import summary from "@/test/recorded/incident_summary.json";
import model from "@/test/recorded/model_service_health_v2.json";
import { mockFetch, renderWithQuery } from "@/test/utils";

import { fieldRefs, Journey, ossieMetrics, traceMetric } from "../snowflake/Journey";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/snowflake" }));

const metrics = ossieMetrics(model.document);
const critical = metrics.find((m) => m.name === "critical_incidents")!;
const view = {
  view: { database: "REVORA_DB", schema_name: "SEMANTICS", name: "SERVICE_HEALTH_V2", created_on: "2026-12-14", comment: null, protected: false },
  objects: [],
  metrics: [{ object_kind: "DERIVED_METRIC", object_name: "CRITICAL_INCIDENTS", parent_entity: null, property: "EXPRESSION", property_value: critical.expression }],
  provenance: summary.provenance,
} as unknown as SemanticViewDetail;
const native = {
  metrics: { ...summary.metrics },
  computation: "snowflake_semantic_view",
  semantic_view: "REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2",
  statement: "SELECT * FROM SEMANTIC_VIEW(REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2 METRICS CRITICAL_INCIDENTS)",
  query_id: "01native",
  reconciliation: { core_metrics: { ...summary.metrics }, core_query_id: "01core", equal: true, differences: {} },
  provenance: { ...summary.provenance, source: "snowflake" },
} as unknown as NativeMetrics;

describe("Snowflake journey helpers", () => {
  it("reads all eight model-level metrics from the governed Ossie model", () => {
    expect(metrics.map((m) => m.name)).toEqual([
      "total_incidents",
      "unresolved_incidents",
      "resolved_incidents",
      "critical_incidents",
      "high_incidents",
      "medium_incidents",
      "low_incidents",
      "unresolved_critical_incidents",
    ]);
    expect(fieldRefs("SUM(CASE WHEN UPPER(incidents.severity) = 'X' AND incidents.status <> 'Y' AND incidents.severity IS NOT NULL THEN 1 END)")).toEqual([
      { dataset: "incidents", field: "severity" },
      { dataset: "incidents", field: "status" },
    ]);
  });

  it("traces a metric from its column through the contract, the mapping, the view and reconciliation", () => {
    const t = traceMetric(critical, bridge as unknown as Bridge, contract as unknown as ContractReport, view, native);
    expect(t.columns).toEqual([
      { field: "severity", column: "SEVERITY", predicate: "rev:severity", table: "REVORA_DB.CORE.INCIDENTS", cls: "Incident", verified: true },
    ]);
    expect(t.viewExpression).toBe(critical.expression);
    expect(t.native).toBe(summary.metrics.critical_incidents);
    expect(t.core).toBe(summary.metrics.critical_incidents);
  });
});

describe("Snowflake journey page", () => {
  const routes = {
    "system/contract": contract,
    "ontology/bridge": bridge,
    "semantic/models/git": model,
    "semantic/views/SEMANTICS/SERVICE_HEALTH_V2": view,
    "incidents/summary/native": native,
    "incidents/summary": { ...summary, computation: "core_sql", provenance: { ...summary.provenance, source: "snowflake" } },
  };

  it("walks a chosen metric through all eight stages", async () => {
    mockFetch(routes);
    const user = userEvent.setup();
    renderWithQuery(<Journey />);
    const stages = await screen.findByRole("list", { name: "From source tables to a governed metric" });
    expect(within(stages).getAllByRole("heading", { level: 2 }).map((h) => h.textContent?.replace(/^Stage \d+/, ""))).toEqual([
      "Source tables",
      "Data contract",
      "Ontology mapping",
      "Semantic definition (Apache Ossie)",
      "Native Snowflake Semantic View",
      "Governed metric value",
      "Reconciliation against CORE",
      "Query evidence and provenance",
    ]);
    // One stage is open at a time; the first opens on arrival and each stage is a disclosure.
    const stage = (n: number) => within(stages).getByRole("button", { name: new RegExp(`^Stage ${n}`) });
    expect(stage(1)).toHaveAttribute("aria-expanded", "true");
    expect(stage(2)).toHaveAttribute("aria-expanded", "false");
    await user.click(screen.getByRole("radio", { name: "critical incidents" }));
    await user.click(stage(4));
    expect(stage(1)).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByLabelText("Ossie metric expression")).toHaveTextContent(critical.expression);
    await user.click(stage(5));
    expect(await screen.findByText(/identical to the Ossie definition/)).toBeInTheDocument();
    await user.click(stage(3));
    expect(screen.getByText("rev:severity")).toBeInTheDocument();
    await user.click(stage(7));
    expect(await screen.findByText("agree")).toBeInTheDocument();
    await user.click(stage(8));
    expect(screen.getByText("01native")).toBeInTheDocument();
    expect(screen.getByText("01core")).toBeInTheDocument();
    // "Next" moves through the sequence
    await user.click(stage(2));
    await user.click(screen.getByRole("button", { name: /Next: Ontology mapping/ }));
    expect(stage(3)).toHaveAttribute("aria-expanded", "true");
  });

  it("has no detectable accessibility violations", async () => {
    mockFetch(routes);
    const { container } = renderWithQuery(<Journey />);
    await userEvent.click(await screen.findByRole("button", { name: /^Stage 8/ }));
    await screen.findByText("01native");
    const r = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });
});
