import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";

import bridge from "@/test/recorded/bridge.json";
import entity from "@/test/recorded/entity_atlas.json";
import graph from "@/test/recorded/graph.json";
import insight from "@/test/recorded/insight_atlas.json";
import ontology from "@/test/recorded/ontology.json";
import summary from "@/test/recorded/incident_summary.json";
import roundtrip from "@/test/recorded/roundtrip.json";
import shacl from "@/test/recorded/shacl.json";
import models from "@/test/recorded/models.json";
import { ApiError } from "@/lib/api/client";
import { mockFetch, renderWithQuery } from "@/test/utils";

import { ModelBridge } from "../bridge/ModelBridge";
import { Explorer } from "../explorer/Explorer";
import { Overview } from "../overview/Overview";
import { NodeConstraints, ShaclReportView } from "../quality/Shacl";
import { ErrorState, ProvenanceBar } from "../ui/states";
import { CompareResult } from "../studio/Compare";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/" }));

describe("states", () => {
  it("explains a missing Snowflake configuration and lists the missing settings", () => {
    renderWithQuery(<ErrorState error={new ApiError(503, "DATA_SOURCE_NOT_CONFIGURED", "x", { missing_settings: ["REVORA_SNOWFLAKE_ACCOUNT"] }, "rid123")} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Snowflake isn't configured");
    expect(screen.getByText("REVORA_SNOWFLAKE_ACCOUNT")).toBeInTheDocument();
  });

  it("explains a missing role and names the role the server requires", () => {
    renderWithQuery(<ErrorState error={new ApiError(403, "FORBIDDEN", "x", { required_role: "semantic_model_editor" }, "rid")} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Your role doesn't allow this");
    expect(screen.getByText("semantic model editor")).toBeInTheDocument();
  });

  it("asks a signed-out visitor to sign in instead of blaming their role", async () => {
    mockFetch({ "system/whoami": { auth_mode: "oidc", method: "anonymous", subject: "anonymous", roles: [], highest_role: null, display_name: null, expires_at: null } });
    renderWithQuery(<ErrorState error={new ApiError(403, "FORBIDDEN", "x", { required_role: "analyst" }, "rid")} />);
    expect(await screen.findByText("Sign in to do this")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/signin");
    expect(screen.getByText("analyst")).toBeInTheDocument();
  });

  it("explains an expired or missing sign-in", () => {
    renderWithQuery(<ErrorState error={new ApiError(401, "UNAUTHENTICATED", "x", {}, "rid")} />);
    expect(screen.getByRole("alert")).toHaveTextContent("You're not signed in");
  });

  it("explains a proposal refused because its base moved", () => {
    renderWithQuery(<ErrorState error={new ApiError(409, "BASE_CHANGED", "x", {}, "rid")} />);
    expect(screen.getByRole("alert")).toHaveTextContent("The model changed while you were editing");
  });

  it("treats an identity-provider outage as an outage, not a failed sign-in", () => {
    renderWithQuery(<ErrorState error={new ApiError(503, "IDENTITY_PROVIDER_UNAVAILABLE", "x", {}, "rid")} />);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Sign-in can't be checked right now");
    expect(alert).not.toHaveTextContent("You're not signed in");
  });

  it("flags fixture provenance as not Snowflake", () => {
    renderWithQuery(<ProvenanceBar provenance={graph.provenance as never} />);
    expect(screen.getByText(/Fixture data · not Snowflake/)).toBeInTheDocument();
  });
});

describe("overview", () => {
  /* The incident list the fixture backend serves, derived from the recorded fixture graph. */
  const incidentList = {
    incidents: graph.nodes
      .filter((n) => n.class_name === "Incident")
      .map((n) => {
        const a = n.attributes as unknown as Record<string, string>;
        return { incident_id: a.INCIDENT_ID, application_id: a.APPLICATION_ID, severity: a.SEVERITY, status: a.STATUS, opened_at: a.OPENED_AT, unresolved: !["RESOLVED", "CLOSED"].includes(a.STATUS) };
      }),
    truncated: false,
    provenance: summary.provenance,
  };
  const live = { ...summary, provenance: { ...summary.provenance, source: "snowflake" } };
  const base = { "api/v1/incidents": incidentList, "api/v1/graph?": graph, "api/v1/ontology": ontology, "semantic/roundtrip": roundtrip, "semantic/models": models };
  const nativeOk = (over: Record<string, unknown> = {}) => ({
    metrics: summary.metrics, computation: "snowflake_semantic_view", semantic_view: "REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2",
    statement: "SELECT * FROM SEMANTIC_VIEW(...)", query_id: "01native-qid",
    reconciliation: { core_metrics: summary.metrics, core_query_id: "01core", equal: true, differences: {} },
    provenance: { ...summary.provenance, source: "snowflake", query_ids: ["01native-qid", "01core"] },
    ...over,
  });
  const notConfigured = { status: 503, body: { error: { code: "DATA_SOURCE_NOT_CONFIGURED", message: "x" } } };

  it("tells the live story on fixture data, labels it, and has no axe violations", async () => {
    mockFetch({ ...base, "incidents/summary": summary, "incidents/summary/native": notConfigured });
    const { container } = renderWithQuery(<Overview />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Connected data.Trusted meaning.");
    expect(screen.getByText("Enterprise Ontology & Semantic Intelligence")).toBeInTheDocument();
    expect(await screen.findByText((_, el) => el?.tagName === "P" && /^4 incidents are open, 2 critical\. 2 resolved of 6 recorded\.$/.test(el.textContent ?? ""))).toBeInTheDocument();
    expect(screen.getAllByText(/Fixture data · not Snowflake/).length).toBeGreaterThan(0);
    const rightNow = screen.getByRole("region", { name: "Right now" });
    const open = incidentList.incidents.filter((i) => i.unresolved);
    await waitFor(() => expect(within(rightNow).getAllByRole("listitem")).toHaveLength(open.length));
    // the native check is asked for, and the fixture's refusal is explained, not simulated
    expect(await screen.findByText("No agreement check on this backend")).toBeInTheDocument();
    expect(screen.queryByText(/metrics agree/)).not.toBeInTheDocument();
    // the hero diagram is the real pipeline, each stage linking to the page that shows it
    const flow = screen.getByRole("list", { name: "How a metric becomes trusted" });
    expect(within(flow).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/bridge", "/ontology", "/studio", "/semantic-views", "/governance"]);
    // on fixture data the verified-answers stage says the check is live-only rather than inventing a number
    expect(within(flow).getByText("live only")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Ways into the workspace" })).getAllByRole("link").length).toBe(4);
    const res = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(res.violations.map((v) => v.id)).toEqual([]);
  });

  it("shows the native semantic view agreement, with query ids inside the evidence", async () => {
    mockFetch({ ...base, "incidents/summary": live, "incidents/summary/native": nativeOk() });
    renderWithQuery(<Overview />);
    expect(await screen.findByText("Native semantic view agrees with CORE")).toBeInTheDocument();
    expect(screen.getByText((_, el) => el?.tagName === "P" && el.textContent === "8 of 8 metrics agree")).toBeInTheDocument();
    expect(screen.queryByText("Snowflake query 01native-qid")).not.toBeInTheDocument(); // collapsed in Guided mode
    await userEvent.click(screen.getByRole("button", { name: /Show the evidence/ }));
    expect(screen.getByText("Snowflake query 01native-qid")).toBeInTheDocument();
    expect(screen.getByText("01core")).toBeInTheDocument();
  });

  it("reports a live native failure instead of hiding it", async () => {
    mockFetch({ ...base, "incidents/summary": live, "incidents/summary/native": { status: 403, body: { error: { code: "DATA_SOURCE_PERMISSION_DENIED", message: "x" } } } });
    renderWithQuery(<Overview />);
    expect(await screen.findByText("The Snowflake role can't read a required object")).toBeInTheDocument();
  });

  it("flags a native result that disagrees with CORE", async () => {
    const native = nativeOk({
      metrics: { ...summary.metrics, unresolved_incidents: 3 }, query_id: null,
      reconciliation: { core_metrics: summary.metrics, core_query_id: null, equal: false, differences: { unresolved_incidents: [3, 4] } },
    });
    mockFetch({ ...base, "incidents/summary": live, "incidents/summary/native": native });
    renderWithQuery(<Overview />);
    expect(await screen.findByText("1 metric differs from CORE")).toBeInTheDocument();
    expect(screen.getByText((_, el) => el?.tagName === "P" && el.textContent === "7 of 8 metrics agree")).toBeInTheDocument();
  });

  it("shows an actionable error when the backend is offline", async () => {
    mockFetch({ "api/v1": { status: 502, body: { error: { code: "BACKEND_UNREACHABLE", message: "down" } } } });
    renderWithQuery(<Overview />);
    expect((await screen.findAllByText("The Revora backend isn't running")).length).toBeGreaterThan(0);
  });

  it("without Snowflake, says so and keeps the Git-backed definitions, never showing fixture data", async () => {
    mockFetch({
      "incidents/summary": notConfigured, "incidents/summary/native": notConfigured, "api/v1/incidents": notConfigured, "api/v1/graph?": notConfigured,
      "api/v1/ontology": ontology, "semantic/models": models, "semantic/roundtrip": roundtrip,
    });
    renderWithQuery(<Overview />);
    expect((await screen.findAllByText("Snowflake isn't configured for this backend")).length).toBeGreaterThan(0);
    expect(await screen.findByText("Business Entity")).toBeInTheDocument(); // the Git-backed ontology preview still renders
    expect(screen.queryByText(/Fixture data/i)).not.toBeInTheDocument();
    expect(screen.queryByText("No agreement check on this backend")).not.toBeInTheDocument();
  });
});

describe("explorer", () => {
  const routes = {
    "api/v1/graph?": graph,
    "api/v1/ontology": ontology,
    "graph/entities/Application%3AA-ATLAS": entity,
    "applications/Application%3AA-ATLAS/health": insight,
    "api/v1/ontology/shacl": shacl,
  };
  const table = () => within(screen.getByRole("table"));

  it("lists entities, selects one, and shows its lineage, insight and evidence", async () => {
    mockFetch(routes);
    const user = userEvent.setup();
    renderWithQuery(<Explorer />);
    await user.click(await screen.findByRole("button", { name: "Show as list" }));
    await user.click(table().getByRole("button", { name: "Atlas Billing" }));
    const inspector = screen.getByRole("complementary", { name: "Inspector" });
    expect(within(inspector).getAllByLabelText("Class lineage")[0]).toHaveTextContent("BusinessEntity › TechnologyAsset › Application");
    expect(await within(inspector).findByText("Unresolved critical")).toBeInTheDocument();
    expect(await within(inspector).findAllByText(/ENTITY_RELATIONSHIPS/)).not.toHaveLength(0);
    expect(await within(inspector).findByText("Passes every SHACL shape that targets it.")).toBeInTheDocument();
  });

  it("starts in Simple mode: incidents become alerts on the applications they affect", async () => {
    window.localStorage.clear();
    mockFetch(routes);
    const user = userEvent.setup();
    renderWithQuery(<Explorer />);
    expect(await screen.findByRole("radio", { name: "Simple" })).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("button", { name: "Show as list" }));
    expect(table().queryByRole("button", { name: /Ledger replication lag/ })).toBeNull();
    const atlas = table().getByRole("button", { name: "Atlas Billing" }).closest("tr")!;
    expect(within(atlas).getByText(/open incident/)).toBeInTheDocument();
  });

  it("hides a class from the legend's class toggle in Guided mode", async () => {
    window.localStorage.clear();
    mockFetch(routes);
    const user = userEvent.setup();
    renderWithQuery(<Explorer />);
    await user.click(await screen.findByRole("radio", { name: "Explore" }));
    // the legend lives on the diagram; toggle there, then read the result in the list
    const toggles = await screen.findByRole("group", { name: "Show or hide classes" });
    const incident = within(toggles).getByRole("button", { name: /Incident/ });
    expect(incident).toHaveAttribute("aria-pressed", "true");
    await user.click(incident);
    expect(incident).toHaveAttribute("aria-pressed", "false");
    await user.click(screen.getByRole("button", { name: "Show as list" }));
    expect(table().queryByRole("button", { name: /Ledger replication lag/ })).toBeNull();
    expect(table().getByRole("button", { name: "Atlas Billing" })).toBeInTheDocument();
    // the ontology class tree is an Expert control
    expect(screen.queryByRole("list", { name: "Ontology class hierarchy" })).toBeNull();
    window.localStorage.clear();
  });

  it("answers a guided question from recorded relationships and passes axe with the inspector open", async () => {
    window.localStorage.clear();
    mockFetch(routes);
    const user = userEvent.setup();
    const { container } = renderWithQuery(<Explorer />);
    await user.click(await screen.findByRole("button", { name: "Show as list" }));
    await user.click(table().getByRole("button", { name: "Atlas Billing" }));
    const inspector = screen.getByRole("complementary", { name: "Inspector" });
    const q = await within(inspector).findByRole("button", { name: "Who owns this?" });
    expect(q).toHaveAttribute("aria-expanded", "false");
    await user.click(q);
    expect(q).toHaveAttribute("aria-expanded", "true");
    expect(within(inspector).getAllByRole("button", { name: "Payments" }).length).toBeGreaterThan(0);
    const res = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(res.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });

  it("shows the configuration error instead of an empty graph", async () => {
    mockFetch({ "api/v1/graph?": { status: 503, body: { error: { code: "DATA_SOURCE_NOT_CONFIGURED", message: "x", details: { missing_settings: ["REVORA_SNOWFLAKE_USER"] } } } }, "api/v1/ontology": ontology });
    renderWithQuery(<Explorer />);
    expect(await screen.findByText("Snowflake isn't configured for this backend")).toBeInTheDocument();
  });
});

describe("SHACL", () => {
  it("reports the planted ownerless application with a link to it in the explorer, and passes axe", async () => {
    mockFetch({ "api/v1/ontology/shacl": shacl });
    const { container } = renderWithQuery(<ShaclReportView />);
    expect(await screen.findByText("Conforms")).toBeInTheDocument();
    expect(screen.getByText("No")).toBeInTheDocument();
    const list = screen.getByRole("list", { name: "SHACL results" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(within(list).getByRole("link", { name: "Application:A-FERRO" })).toHaveAttribute("href", "/explorer?entity=Application%3AA-FERRO");
    expect(within(list).getByText(/rev:ownedBy \| \^rev:owns/)).toBeInTheDocument();
    expect(screen.getByText(/inference: none/)).toBeInTheDocument();
    const res = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(res.violations.map((v) => v.id)).toEqual([]);
  });

  it("shows only the selected entity's results in the inspector", async () => {
    mockFetch({ "api/v1/ontology/shacl": shacl });
    renderWithQuery(<NodeConstraints nodeId="Application:A-FERRO" />);
    const list = await screen.findByRole("list", { name: "Constraint results" });
    expect(within(list).getByText(/must be owned by an organization unit/)).toBeInTheDocument();
    expect(within(list).queryByRole("link")).toBeNull();
  });

  it("explains a SHACL failure instead of claiming the entity passes", async () => {
    mockFetch({ "api/v1/ontology/shacl": { status: 500, body: { error: { code: "SHACL_SHAPES_INVALID", message: "The SHACL shapes file could not be parsed." } } } });
    renderWithQuery(<NodeConstraints nodeId="Application:A-ATLAS" />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText(/Passes every SHACL shape/)).toBeNull();
  });
});

describe("model bridge", () => {
  it("links each Ossie field through its column to an ontology predicate, marks unverified columns, and passes axe", async () => {
    mockFetch({ "api/v1/ontology/bridge": bridge });
    const { container } = renderWithQuery(<ModelBridge />);
    const ossie = await screen.findByRole("region", { name: "Incident: Ossie" });
    expect(within(ossie).getByText("SERVICE_HEALTH_V2")).toBeInTheDocument();
    const severity = within(ossie).getByText("severity").closest("tr")!;
    expect(severity).toHaveTextContent("SEVERITY");
    expect(severity).toHaveTextContent("rev:severity");
    const cols = screen.getByRole("region", { name: "Incident: Snowflake columns" });
    expect(within(cols).getAllByText("verified")).toHaveLength(4);
    expect(within(cols).getByText("TITLE").closest("tr")).toHaveTextContent("candidate");
    // One class is shown at a time; the class with governed metrics opens first.
    expect(screen.queryByRole("region", { name: "Cloud Resource: Ossie" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Cloud Resource/ }));
    expect(await screen.findByRole("region", { name: "Cloud Resource: Ossie" })).toHaveTextContent("No Ossie dataset in Git reads");
    expect(screen.getByRole("button", { name: /^Cloud Resource/ })).toHaveAttribute("aria-pressed", "true");
    const res = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(res.violations.map((v) => v.id)).toEqual([]);
  });
});


describe("compare", () => {
  const change = (over: Record<string, unknown>) => ({
    kind: "semantic", object_type: "field", path: "incidents.status", message: "field removed", a: null, b: null,
    compatibility: "breaking", affects_metrics: ["resolved_incidents", "unresolved_incidents"], ...over,
  });
  const result = (changes: ReturnType<typeof change>[]) => ({
    a: "git:a", b: "inline:b", mode: "structural", identical_text: false, equivalent: false, unpaired_a: [], unpaired_b: [],
    pairs: [{ a_model: "M", b_model: "M", changes, counts: {}, compatibility: {} }],
    validator: { status: "pass", error_count: 0, warning_count: 0, findings: [], details: {}, ossie_version: "0.1.1", tool_version: "t" },
  });

  it("marks breaking changes and names the metrics they affect", () => {
    renderWithQuery(<CompareResult r={result([change({}), change({ message: "metric added", path: "new_one", object_type: "metric", compatibility: "additive", affects_metrics: [] })]) as never} />);
    expect(screen.getByText("Breaking 1")).toBeInTheDocument();
    expect(screen.getByText("affects resolved_incidents, unresolved_incidents")).toBeInTheDocument();
    expect(screen.getAllByText("Breaking")).toHaveLength(1);
  });

  it("shows no breaking marker when nothing breaks", () => {
    renderWithQuery(<CompareResult r={result([change({ kind: "documentation", message: "description changed", compatibility: "compatible", affects_metrics: [] })]) as never} />);
    expect(screen.queryByText(/^Breaking/)).not.toBeInTheDocument();
  });
});
