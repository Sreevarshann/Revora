import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { Change, ModelEntry, RoundTrip } from "@/lib/api/types";
import models from "@/test/recorded/models.json";
import { mockFetch, renderWithQuery } from "@/test/utils";

import { ChangeList, ChangeSummary, verdictSentence } from "../studio/Compare";
import { changeSentence, describeView, featuredMetric, groupChanges, humanise, lineageFor, listValue, sameMetricCount } from "../studio/model";
import { diffOptions, plainVerdict, stageStatus } from "../studio/RoundTrip";
import { Studio } from "../studio/Studio";
import { SemanticViews } from "../system/SemanticViews";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/studio" }));

const change = (over: Partial<Change>): Change => ({
  kind: "semantic", object_type: "metric", path: "total_incidents", message: "description changed", compatibility: "compatible", affects_metrics: [], ...over,
});

const entry = (id: string, origin: string, name: string, metrics: number, revision: string | null = null): ModelEntry => ({
  id, origin, location: id.split(":")[1] ?? id, revision, sha256: "0".repeat(64), ossie_version: "0.1.1",
  models: [{ name, description: null, datasets: 1, fields: 5, relationships: 0, metrics, dialects: ["SNOWFLAKE"], has_custom_extensions: false }],
  validation: { status: "pass", error_count: 0, warning_count: 0 },
});

describe("studio model helpers", () => {
  it("turns identifiers into plain names", () => {
    expect(humanise("unresolved_incidents")).toBe("Unresolved incidents");
    expect(humanise("CRITICAL_INCIDENTS")).toBe("Critical incidents");
    expect(humanise(undefined)).toBe("");
  });

  it("features the unresolved-incidents metric when the model has one", () => {
    expect(featuredMetric([{ name: "total_incidents" }, { name: "unresolved_critical_incidents" }, { name: "unresolved_incidents" }])?.name).toBe("unresolved_incidents");
    expect(featuredMetric([{ name: "total_incidents" }])?.name).toBe("total_incidents");
    expect(featuredMetric([])).toBeUndefined();
  });

  it("follows SERVICE_HEALTH_V2 from Git to its Snowflake copies", () => {
    const entries = [
      entry("git:semantic/fixtures/rt.ossie.yaml", "git", "OSSIE_RT_FIXTURE", 4),
      entry("git:semantic/service_health_v2.ossie.yaml", "git", "SERVICE_HEALTH_V2", 8),
      entry("capture:snowflake/captures/003/x.yaml", "capture", "SERVICE_HEALTH_V2", 8),
      entry("registry:SERVICE_HEALTH_V2@003-r1", "snowflake_registry", "SERVICE_HEALTH_V2", 8, "003-r1"),
      entry("registry:OSSIE_RT_FIXTURE@002", "snowflake_registry", "OSSIE_RT_FIXTURE", 4),
    ];
    const l = lineageFor(entries)!;
    expect(l.name).toBe("SERVICE_HEALTH_V2");
    expect(l.git.id).toBe("git:semantic/service_health_v2.ossie.yaml");
    expect(l.snowflake.map((e) => e.origin)).toEqual(["capture", "snowflake_registry"]);
    expect(sameMetricCount(l)).toBe(true);
    expect(sameMetricCount({ ...l, snowflake: [entry("capture:c", "capture", "SERVICE_HEALTH_V2", 7)] })).toBe(false);
    expect(sameMetricCount({ ...l, snowflake: [] })).toBeNull();
    expect(lineageFor([])).toBeNull();
  });

  it("groups changes metrics first and keeps the backend's message", () => {
    const groups = groupChanges([
      change({ object_type: "field", path: "incidents.status", message: "field removed" }),
      change({}),
      change({ object_type: "relationship", path: "r1", message: "relationship added" }),
    ]);
    expect(groups.map((g) => g.label)).toEqual(["Metrics", "Fields", "Relationships"]);
    expect(groups[1].changes[0].status).toBe("removed");
    expect(groups[2].changes[0].status).toBe("added");
    expect(changeSentence(change({}))).toBe("total_incidents: description changed");
  });

  it("folds DESCRIBE SEMANTIC VIEW rows into tables, dimensions and metrics", () => {
    const s = describeView([
      { object_kind: null, object_name: null, parent_entity: null, property: "COMMENT", property_value: "Governed incident metrics" },
      { object_kind: "TABLE", object_name: "INCIDENTS", parent_entity: null, property: "PRIMARY_KEY", property_value: '["INCIDENT_ID"]' },
      { object_kind: "TABLE", object_name: "INCIDENTS", parent_entity: null, property: "BASE_TABLE_NAME", property_value: "INCIDENTS" },
      { object_kind: "DIMENSION", object_name: "STATUS", parent_entity: "INCIDENTS", property: "DATA_TYPE", property_value: "VARCHAR" },
      { object_kind: "DIMENSION", object_name: "SEVERITY", parent_entity: "INCIDENTS", property: "DATA_TYPE", property_value: "VARCHAR" },
      { object_kind: "DERIVED_METRIC", object_name: "UNRESOLVED_INCIDENTS", parent_entity: null, property: "COMMENT", property_value: "Not resolved or closed" },
      { object_kind: "DERIVED_METRIC", object_name: "UNRESOLVED_INCIDENTS", parent_entity: null, property: "EXPRESSION", property_value: "SUM(1)" },
    ]);
    expect(s.comment).toBe("Governed incident metrics");
    expect(s.tables).toHaveLength(1);
    expect(listValue(s.tables[0].props.PRIMARY_KEY)).toBe("INCIDENT_ID");
    expect(s.dimensions.map((d) => d.name)).toEqual(["STATUS", "SEVERITY"]);
    expect(s.metrics).toHaveLength(1);
    expect(s.metrics[0].props).toEqual({ COMMENT: "Not resolved or closed", EXPRESSION: "SUM(1)" });
    expect(listValue("plain")).toBe("plain");
  });
});

describe("compare summary", () => {
  it("counts up to added, removed, modified and unchanged, in that order", async () => {
    renderWithQuery(
      <ChangeSummary
        changes={[change({ message: "metric added", path: "a" }), change({ message: "metric added", path: "b" }), change({})]}
        baseline={[{ type: "metric", path: "total_incidents" }, { type: "metric", path: "other" }]}
      />,
    );
    const region = screen.getByRole("region", { name: "Change summary" });
    const figures = region.querySelectorAll("p.tnum");
    expect(figures).toHaveLength(4);
    await waitFor(() => expect([...figures].map((p) => p.textContent)).toEqual(["2", "0", "1", "1"]));
    expect(within(region).getByText("2 metrics")).toBeInTheDocument();
  });

  it("writes each change as a sentence, grouped by object type", () => {
    renderWithQuery(<ChangeList changes={[change({ object_type: "field", path: "incidents.status", message: "field removed" }), change({})]} />);
    expect(screen.getByText("Metrics")).toBeInTheDocument();
    expect(screen.getByText("Fields")).toBeInTheDocument();
    expect(screen.getByText((_, el) => el?.tagName === "P" && el.textContent === "total_incidents: description changed")).toBeInTheDocument();
    expect(screen.getByText("Removed")).toBeInTheDocument();
  });

  it("states the verdict in plain words", () => {
    const base = { a: "a", b: "b", mode: "version", unpaired_a: [], unpaired_b: [], pairs: [], validator: {} as never };
    expect(verdictSentence({ ...base, identical_text: true, equivalent: true }, [])).toMatch(/exactly the same/);
    expect(verdictSentence({ ...base, identical_text: false, equivalent: false }, [change({ compatibility: "breaking" })])).toBe(
      "1 difference found, 1 of them could break a report; at least one metric no longer means the same thing.",
    );
  });
});

describe("round-trip", () => {
  const rt: RoundTrip = {
    batch_version: "002", evidence_origin: "snowflake:LOG", note: null, passed: 3, total: 4, verdict: "INCOMPLETE", scope: "s", known_incompatibilities: [],
    source_model_id: "git:semantic/fixtures/rt.ossie.yaml",
    tests: [
      { test_id: "T01", stage: "source", name: "Source", status: "PASS", detail: null },
      { test_id: "T03", stage: "import_gen1", name: "Import", status: "PASS", detail: null },
      { test_id: "T06", stage: "export", name: "Export", status: "PASS", detail: "version: 0.1.1\nsemantic_model:\n  - name: X\n" },
      { test_id: "T07", stage: "import_gen2", name: "Re-import", status: "FAIL", detail: null },
    ],
  };

  it("derives each stage's status from the test log", () => {
    expect(stageStatus(rt.tests, ["source"]).state).toBe("pass");
    expect(stageStatus(rt.tests, ["export", "import_gen2"])).toMatchObject({ passed: 1, state: "fail" });
    expect(stageStatus(rt.tests, ["baseline"]).state).toBe("missing");
  });

  it("gives a plain verdict that never claims success on failures", () => {
    expect(plainVerdict(rt)).toEqual({ ok: false, headline: "1 of 4 checks did not pass, so the round trip is not proven." });
    expect(plainVerdict({ verdict: "ROUND-TRIP VERIFIED", passed: 4, total: 4 }).ok).toBe(true);
  });

  it("offers the logged export and each Git model against its captured export", () => {
    const opts = diffOptions(rt, [entry("git:semantic/service_health_v2.ossie.yaml", "git", "SERVICE_HEALTH_V2", 8), entry("capture:snowflake/x.yaml", "capture", "SERVICE_HEALTH_V2", 8)]);
    expect(opts.map((o) => o.label)).toEqual(["Tested model", "SERVICE_HEALTH_V2"]);
    expect(opts[0].request).toMatchObject({ a_id: rt.source_model_id, mode: "export" });
    expect(opts[1].request).toEqual({ a_id: "git:semantic/service_health_v2.ossie.yaml", b_id: "capture:snowflake/x.yaml", mode: "export" });
  });
});

const doc = (name: string, metrics: { name: string; description: string }[]) => ({
  version: "0.1.1",
  semantic_model: [{
    name,
    datasets: [{ name: "INCIDENTS", source: "DB.CORE.INCIDENTS", primary_key: ["INCIDENT_ID"], fields: [{ name: "INCIDENT_ID", dimension: {} }, { name: "OPENED_AT", dimension: { is_time: true } }] }],
    metrics: metrics.map((m) => ({ ...m, expression: { dialects: [{ dialect: "SNOWFLAKE", expression: "COUNT(*)" }] } })),
  }],
});

const detail = (i: number, document: unknown) => ({
  ...models.models[i],
  document,
  yaml: "version: 0.1.1\n",
  validation_report: { status: "pass", error_count: 0, warning_count: 0, findings: [], details: {}, ossie_version: "0.1.1", tool_version: "t" },
});

describe("studio page", () => {
  it("explains one definition with the real metric and inspects the default model", async () => {
    mockFetch({
      "semantic/models": models,
      "semantic/models/git%3Asemantic/fixtures": detail(0, doc("OSSIE_RT_FIXTURE", [{ name: "total_incidents", description: "Number of incidents." }])),
      "semantic/models/git%3Asemantic/service_health_v2": detail(1, doc("SERVICE_HEALTH_V2", [
        { name: "total_incidents", description: "Number of incidents." },
        { name: "unresolved_incidents", description: "Incidents whose status is not RESOLVED or CLOSED." },
      ])),
      "semantic/proposals": { proposals: [], storage: "memory", used: 0, capacity: 10 },
    });
    renderWithQuery(<Studio />);
    expect(await screen.findByText(/describes 2 datasets with 9 fields, joined by 1 relationship, and defines 4 metrics/)).toBeInTheDocument();
    // the diagram uses the governed model's unresolved-incidents definition, read from Git; it sits behind a disclosure
    expect(screen.queryByRole("heading", { name: "Unresolved incidents" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /How one definition reaches every system/ }));
    expect(await screen.findByRole("heading", { name: "Unresolved incidents" })).toBeInTheDocument();
    expect(screen.getByText("Incidents whose status is not RESOLVED or CLOSED.")).toBeInTheDocument();
    expect(screen.getByText("No Snowflake copy found")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Model at a glance" })).toHaveTextContent("4 metrics");
    expect(screen.getByRole("navigation", { name: "Model library" })).toHaveAttribute("data-tour", "models");
    const git = screen.getByRole("button", { name: /SERVICE_HEALTH_V2/ });
    expect(git).toHaveAttribute("title", expect.stringContaining("semantic/service_health_v2.ossie.yaml"));
    await userEvent.click(git);
    expect(push).toHaveBeenCalledWith("/studio?model=git%3Asemantic%2Fservice_health_v2.ossie.yaml", { scroll: false });
    expect(screen.getByRole("link", { name: /Verify the numbers/ })).toHaveAttribute("href", "/governance");
  });
});

describe("semantic views page", () => {
  it("reports an unconfigured data source honestly", async () => {
    mockFetch({ "semantic/views": { status: 503, body: { error: { code: "DATA_SOURCE_NOT_CONFIGURED", message: "not configured" } } } });
    renderWithQuery(<SemanticViews />);
    expect(await screen.findByText("Snowflake isn't configured for this backend")).toBeInTheDocument();
    expect(screen.getByText("DATA_SOURCE_NOT_CONFIGURED")).toBeInTheDocument();
  });

  it("shows each view's contents and opens its details", async () => {
    const provenance = { source: "snowflake", generated_at: "2026-12-15T00:00:00Z", objects: ["SHOW SEMANTIC VIEWS"], truncated: false, notes: [], query_ids: [] };
    const view = { database: "REVORA_DB", schema_name: "SEMANTICS", name: "SERVICE_HEALTH_V2", created_on: null, comment: "Governed incident health metrics", protected: false };
    mockFetch({
      "semantic/views": { views: [view], provenance },
      "semantic/views/SEMANTICS/SERVICE_HEALTH_V2": {
        view, provenance, metrics: [],
        objects: [
          { object_kind: "TABLE", object_name: "INCIDENTS", parent_entity: null, property: "BASE_TABLE_NAME", property_value: "INCIDENTS" },
          { object_kind: "DIMENSION", object_name: "STATUS", parent_entity: "INCIDENTS", property: "DATA_TYPE", property_value: "VARCHAR" },
          { object_kind: "DERIVED_METRIC", object_name: "UNRESOLVED_INCIDENTS", parent_entity: null, property: "COMMENT", property_value: "Incidents whose status is not RESOLVED or CLOSED." },
        ],
      },
    });
    renderWithQuery(<SemanticViews />);
    const card = await screen.findByRole("button", { name: /SERVICE_HEALTH_V2/ });
    await waitFor(() => expect(card).toHaveTextContent("1 table1 dimension1 metric"));
    await userEvent.click(card);
    expect(card).toHaveAttribute("aria-pressed", "true");
    expect(await screen.findByText("Incidents whose status is not RESOLVED or CLOSED.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "SEMANTICS.SERVICE_HEALTH_V2" })).toBeInTheDocument();
  });
});
