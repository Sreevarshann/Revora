import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";

import entity from "@/test/recorded/entity_atlas.json";
import graph from "@/test/recorded/graph.json";
import insight from "@/test/recorded/insight_atlas.json";
import ontology from "@/test/recorded/ontology.json";
import summary from "@/test/recorded/incident_summary.json";
import roundtrip from "@/test/recorded/roundtrip.json";
import models from "@/test/recorded/models.json";
import { ApiError } from "@/lib/api/client";
import { mockFetch, renderWithQuery } from "@/test/utils";

import { Explorer } from "../explorer/Explorer";
import { Overview } from "../overview/Overview";
import { ErrorState, ProvenanceBar } from "../ui/states";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/" }));

describe("states", () => {
  it("explains a missing Snowflake configuration and lists the missing settings", () => {
    renderWithQuery(<ErrorState error={new ApiError(503, "DATA_SOURCE_NOT_CONFIGURED", "x", { missing_settings: ["REVORA_SNOWFLAKE_ACCOUNT"] }, "rid123")} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Snowflake isn't configured");
    expect(screen.getByText("REVORA_SNOWFLAKE_ACCOUNT")).toBeInTheDocument();
  });

  it("flags fixture provenance as not Snowflake", () => {
    renderWithQuery(<ProvenanceBar provenance={graph.provenance as never} />);
    expect(screen.getByText(/Fixture data · not Snowflake/)).toBeInTheDocument();
  });
});

describe("overview", () => {
  it("renders backend metrics and the fixture label, and has no axe violations", async () => {
    mockFetch({ "incidents/summary": summary, "api/v1/ontology": ontology, "semantic/roundtrip": roundtrip, "semantic/models": models });
    const { container } = renderWithQuery(<Overview />);
    expect(await screen.findByText("Total incidents")).toBeInTheDocument();
    expect(screen.getByText(String(summary.metrics.total_incidents))).toBeInTheDocument();
    expect(await screen.findByText("ROUND-TRIP VERIFIED")).toBeInTheDocument();
    expect(screen.getAllByText(/Fixture data · not Snowflake/).length).toBeGreaterThan(0);
    const res = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(res.violations.map((v) => v.id)).toEqual([]);
  });

  it("shows an actionable error when the backend is offline", async () => {
    mockFetch({ "api/v1": { status: 502, body: { error: { code: "BACKEND_UNREACHABLE", message: "down" } } } });
    renderWithQuery(<Overview />);
    expect((await screen.findAllByText("The Revora backend isn't running")).length).toBeGreaterThan(0);
  });
});

describe("explorer", () => {
  const routes = {
    "api/v1/graph?": graph,
    "api/v1/ontology": ontology,
    "graph/entities/Application%3AA-ATLAS": entity,
    "applications/Application%3AA-ATLAS/health": insight,
  };

  it("lists entities, selects one, and shows its lineage, insight and evidence", async () => {
    mockFetch(routes);
    const user = userEvent.setup();
    renderWithQuery(<Explorer />);
    await user.click(await screen.findByRole("button", { name: "Show as list" }));
    await user.click(screen.getByRole("button", { name: "Atlas Billing" }));
    const inspector = screen.getByRole("complementary", { name: "Inspector" });
    expect(within(inspector).getByLabelText("Class lineage")).toHaveTextContent("BusinessEntity › TechnologyAsset › Application");
    expect(await within(inspector).findByText("Unresolved critical")).toBeInTheDocument();
    expect(await within(inspector).findAllByText(/ENTITY_RELATIONSHIPS/)).not.toHaveLength(0);
  });

  it("hides a class when its checkbox is cleared", async () => {
    mockFetch(routes);
    const user = userEvent.setup();
    renderWithQuery(<Explorer />);
    await user.click(await screen.findByRole("button", { name: "Show as list" }));
    const tree = await screen.findAllByRole("list", { name: "Ontology class hierarchy" });
    const before = screen.getAllByRole("row").length;
    await user.click(within(tree[0]).getByRole("checkbox", { name: /Incident/ }));
    await waitFor(() => expect(screen.getAllByRole("row").length).toBeLessThan(before));
    expect(screen.queryByRole("button", { name: /Ledger replication lag/ })).toBeNull();
  });

  it("shows the configuration error instead of an empty graph", async () => {
    mockFetch({ "api/v1/graph?": { status: 503, body: { error: { code: "DATA_SOURCE_NOT_CONFIGURED", message: "x", details: { missing_settings: ["REVORA_SNOWFLAKE_USER"] } } } }, "api/v1/ontology": ontology });
    renderWithQuery(<Explorer />);
    expect(await screen.findByText("Snowflake isn't configured for this backend")).toBeInTheDocument();
  });
});
