import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import models from "@/test/recorded/models.json";
import ontology from "@/test/recorded/ontology.json";
import roundtrip from "@/test/recorded/roundtrip.json";
import shacl from "@/test/recorded/shacl.json";
import summary from "@/test/recorded/incident_summary.json";
import type { DataQuality, Inferences, NativeMetrics, ShaclResult } from "@/lib/api/types";
import { mockFetch, renderWithQuery } from "@/test/utils";

import { SignIn } from "../auth/SignIn";
import { Governance } from "../governance/Governance";
import {
  factSentence,
  metricRows,
  parseProof,
  pickExamples,
  predicatePlain,
  qualityVerdict,
  reconciliationVerdict,
  shaclPlain,
} from "../governance/logic";
import { SystemPage } from "../system/SystemPage";

let search = new URLSearchParams();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => search, usePathname: () => "/governance" }));

const prov = { source: "snowflake" as const, generated_at: "2026-12-15T16:55:59+00:00", objects: ["REVORA_DB.CORE.INCIDENTS"], truncated: false, notes: [], query_ids: [] };
const live = { ...summary, computation: "core_sql", provenance: { ...summary.provenance, source: "snowflake" } };

const native: NativeMetrics = {
  metrics: summary.metrics,
  computation: "snowflake_semantic_view",
  semantic_view: "REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2",
  statement: "SELECT * FROM SEMANTIC_VIEW(REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2 METRICS TOTAL_INCIDENTS)",
  query_id: "01native-qid",
  reconciliation: { core_metrics: summary.metrics, core_query_id: "01core-qid", equal: true, differences: {} },
  provenance: { ...prov, query_ids: ["01native-qid", "01core-qid"] },
};

const check = (code: string, table: string, severity: string, passed: boolean, checked: number, failed: number, samples: string[] = []) => ({
  code, table, severity, description: code === "Q010" ? "RELATIONSHIP_TYPE maps to an ontology property" : "Ids are unique", passed, checked, failed, samples,
});
const quality: DataQuality = {
  passed: true,
  errors: 0,
  warnings: 6,
  rows: { INCIDENTS: 5, ENTITY_RELATIONSHIPS: 16 },
  checks: [
    check("Q003", "INCIDENTS", "error", true, 5, 0),
    check("Q003", "ENTITY_RELATIONSHIPS", "error", true, 16, 0),
    check("Q010", "ENTITY_RELATIONSHIPS", "warning", false, 16, 6, ["RES001 SUPPORTS APP001"]),
  ],
  catalogue: {},
  provenance: prov,
};

const inferences: Inferences = {
  profile: "Bounded forward chaining with OWL 2 RL/RDF rules.",
  rules: { "prp-inv2": "A relationship implies the property declared inverse of it, in the other direction.", "cax-sco": "Members of a class are members of its superclasses." },
  asserted_facts: 36,
  inferred_facts: 50,
  schema_axioms_used: 7,
  by_rule: { "cax-sco": 40, "prp-inv2": 10 },
  inconsistencies: [],
  complete: true,
  stopped_by: null,
  rounds: 3,
  duration_ms: 0.77,
  limits: { max_rounds: 32 },
  entity: null,
  total_matching: 50,
  truncated: false,
  provenance: prov,
  items: [
    {
      subject: "Application:APP001", predicate: "affectedBy", object: "Incident:INC001", rule: "prp-inv2",
      rule_description: "A relationship implies the property declared inverse of it, in the other direction.",
      premises: [["Incident:INC001", "affects", "Application:APP001"]],
      asserted_basis: [["Incident:INC001", "affects", "Application:APP001"]],
      explanation: {
        fact: ["Application:APP001", "affectedBy", "Incident:INC001"], rule: "prp-inv2",
        premises: [{ fact: ["Incident:INC001", "affects", "Application:APP001"], rule: "asserted", source: "REVORA_DB.CORE.INCIDENTS.APPLICATION_ID" }],
      },
    },
    {
      subject: "Application:APP001", predicate: "rdf:type", object: "TechnologyAsset", rule: "cax-sco",
      rule_description: "Members of a class are members of its superclasses.",
      premises: [], asserted_basis: [],
      explanation: { fact: ["Application:APP001", "rdf:type", "TechnologyAsset"], rule: "cax-sco", premises: [] },
    },
  ],
};

const ai = {
  provider: "none", available: false,
  reason: "No AI provider is configured. Enabling one is an external, possibly paid integration that needs approval.",
  tools: 10, policy: ["No model provider is enabled; nothing is sent to any AI service."],
};
const whoami = { subject: "anonymous", display_name: "Public demo visitor", method: "anonymous", roles: ["viewer"], highest_role: "viewer", auth_mode: "oidc", expires_at: null };
const proposal = {
  id: "prop_0123456789abcdef", author: "editor@example.test", created: true, created_at: "2026-12-14T10:00:00+00:00", generation: 1,
  message: "Count closed incidents as resolved", parent_id: "git:semantic/service_health_v2.ossie.yaml", parent_sha256: "x",
  root_model_id: "git:semantic/service_health_v2.ossie.yaml", sha256: "y", storage: "memory", validation: { status: "pass", error_count: 0, warning_count: 0 },
};
const proposalsFor = (url: string) => (url.includes("service_health_v2") ? [proposal] : []);

function routes(over: Record<string, unknown> = {}) {
  return {
    "incidents/summary": live,
    "incidents/summary/native": native,
    "data/quality": quality,
    "api/v1/ontology": ontology,
    "api/v1/ontology/shacl": shacl,
    "api/v1/ontology/inferences": inferences,
    "semantic/models": models,
    "semantic/roundtrip": roundtrip,
    "semantic/proposals": { root_model_id: null, proposals: [], capacity: 500, used: 0, storage: "In-memory store (development)" },
    "semantic/proposals/prop_0123456789abcdef/reviews": { proposal_id: proposal.id, reviews: [], state: "pending" },
    "ai/status": ai,
    "system/whoami": whoami,
    ...over,
  };
}

describe("governance logic", () => {
  it("turns facts into plain sentences", () => {
    expect(predicatePlain("affectedBy")).toBe("is affected by");
    expect(predicatePlain("dependsOn")).toBe("depends on");
    expect(factSentence(["Application:APP001", "affectedBy", "Incident:INC001"])).toBe("Application APP001 is affected by Incident INC001.");
    expect(factSentence(["Application:APP001", "rdf:type", "TechnologyAsset"])).toBe("Application APP001 is a technology asset.");
    expect(factSentence(["Application", "rdfs:subClassOf", "Asset"])).toBe("Every application is an asset.");
  });

  it("reads a proof tree and drops malformed parts", () => {
    const p = parseProof(inferences.items[0].explanation)!;
    expect(p.rule).toBe("prp-inv2");
    expect(p.premises[0].source).toBe("REVORA_DB.CORE.INCIDENTS.APPLICATION_ID");
    expect(parseProof({ fact: ["a", "b"] })).toBeNull();
    expect(parseProof({ fact: ["a", "b", "c"], premises: [{ nope: 1 }] })!.premises).toEqual([]);
  });

  it("illustrates each rule before repeating one", () => {
    expect(pickExamples(inferences, 2).map((i) => i.rule)).toEqual(["prp-inv2", "cax-sco"]);
  });

  it("states verdicts from the real counts", () => {
    expect(reconciliationVerdict(live as never, native)).toEqual({ tone: "ok", text: "All 8 governed metrics agree" });
    const drift = { ...native, metrics: { ...native.metrics, total_incidents: 99 }, reconciliation: { ...native.reconciliation, equal: false, differences: { total_incidents: [99, 6] } } };
    expect(reconciliationVerdict(live as never, drift)?.text).toBe("1 of 8 governed metrics differ");
    expect(metricRows(drift).find((r) => r.key === "total_incidents")?.agree).toBe(false);
    expect(reconciliationVerdict(summary as never, undefined)?.text).toBe("Not checked: needs Snowflake");
    expect(qualityVerdict(quality)).toEqual({ tone: "warn", text: "2 of 3 checks pass, 1 warning" });
    expect(qualityVerdict({ ...quality, checks: quality.checks.slice(0, 2) }).text).toBe("All 2 data-quality checks pass");
  });

  it("explains a SHACL result without repeating its message", () => {
    const r = shacl.results[0] as ShaclResult;
    const s = shaclPlain(r);
    expect(s).toBe("Application A-FERRO is missing something it must have. This must be fixed for the data to be valid.");
    expect(s).not.toContain(r.message);
  });
});

describe("trust centre", () => {
  beforeEach(() => window.history.replaceState(null, "", window.location.pathname));

  it("leads with verdicts, keeps query ids in the evidence, and passes axe", async () => {
    const { fn } = mockFetch(routes());
    fn.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      const r = routes();
      const key = Object.keys(r).filter((k) => url.includes(k)).sort((a, b) => b.length - a.length)[0];
      let body = (r as Record<string, unknown>)[key];
      if (key === "semantic/proposals") body = { ...(body as object), proposals: proposalsFor(decodeURIComponent(url)) };
      return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    const { container } = renderWithQuery(<Governance />);
    const verdicts = screen.getByRole("navigation", { name: "Verdicts" });
    await waitFor(() => expect(within(verdicts).getByText("All 8 governed metrics agree")).toBeInTheDocument());
    expect(within(verdicts).getByRole("link", { name: /Metrics/ })).toHaveAttribute("href", "#reconciliation");
    await waitFor(() => expect(within(verdicts).getByText(/2 of 3 checks pass, 1 warning/)).toBeInTheDocument());
    // The reasoning verdict comes from a separate query: wait for it rather than assume it landed
    // with the quality one (a race under full-suite load).
    expect(await within(verdicts).findByText("50 facts inferred, no contradictions")).toBeInTheDocument();

    const rec = document.getElementById("reconciliation")!;
    expect(rec).toHaveAttribute("data-tour", "reconciliation");
    expect(await within(rec).findAllByText("agree")).toHaveLength(8);
    expect(within(rec).queryByText("01native-qid")).not.toBeInTheDocument(); // collapsed in Guided mode
    await userEvent.click(within(rec).getByRole("button", { name: /Show the queries and definitions/ }));
    expect(within(rec).getByText("01core-qid")).toBeInTheDocument();
    expect(within(rec).getAllByText("01native-qid").length).toBeGreaterThan(0);

    // One section is shown at a time; the verdict cards select it and keep the hash deep link.
    expect(within(verdicts).getByRole("link", { name: /Metrics/ })).toHaveAttribute("aria-current", "true");
    expect(document.getElementById("quality")!.closest("[hidden]")).not.toBeNull();
    await userEvent.click(within(verdicts).getByRole("link", { name: /Data quality/ }));
    expect(window.location.hash).toBe("#quality");
    expect(document.getElementById("quality")!.closest("[hidden]")).toBeNull();
    expect(rec.closest("[hidden]")).not.toBeNull();

    // the failing warning check is explained with its sample rows
    const failing = await screen.findByRole("list", { name: "Checks that did not pass" });
    expect(within(failing).getByText(/6 of 16 entity relationships rows fail/)).toBeInTheDocument();
    expect(within(failing).getByText("RES001 SUPPORTS APP001")).toBeInTheDocument();

    // reasoning: plain sentence plus its proof
    await userEvent.click(within(verdicts).getByRole("link", { name: /Reasoning/ }));
    expect(await screen.findByText("Application APP001 is affected by Incident INC001.")).toBeInTheDocument();

    // AI status verbatim, never implied to be on
    await userEvent.click(within(verdicts).getByRole("link", { name: /Standards and AI/ }));
    expect(await screen.findByText(ai.reason)).toBeInTheDocument();
    expect(screen.getByText("Not enabled")).toBeInTheDocument();

    // proposals: read-only, linked to Studio, with the review state
    await userEvent.click(within(verdicts).getByRole("link", { name: /Proposals/ }));
    expect(await screen.findByText("Count closed incidents as resolved")).toBeInTheDocument();
    expect(await screen.findByText("Awaiting review")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Open in Studio/ })[0].getAttribute("href")).toMatch(/^\/studio\?model=git%3A/);

    const res = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(res.violations.map((v) => v.id)).toEqual([]);
  }, 20_000); // axe over the whole Trust centre is slow under a loaded CPU

  it("on a phone, choosing a verdict scrolls its section into view", async () => {
    mockFetch(routes());
    const scroll = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scroll;
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("max-width"), media: query, addEventListener: () => {}, removeEventListener: () => {} }));
    try {
      renderWithQuery(<Governance />);
      const verdicts = screen.getByRole("navigation", { name: "Verdicts" });
      await userEvent.click(within(verdicts).getByRole("link", { name: /Lineage/ }));
      await waitFor(() => expect(scroll).toHaveBeenCalledWith({ block: "start" }));
      expect(scroll.mock.contexts[0]).toBe(document.getElementById("lineage"));
    } finally {
      Element.prototype.scrollIntoView = original;
      vi.unstubAllGlobals();
    }
  });

  it("never asks the native semantic view on fixture data, and says so", async () => {
    const { calls } = mockFetch(routes({ "incidents/summary": summary }));
    renderWithQuery(<Governance />);
    const verdicts = screen.getByRole("navigation", { name: "Verdicts" });
    await waitFor(() => expect(within(verdicts).getByText("Not checked: needs Snowflake")).toBeInTheDocument());
    expect(screen.getByText(/deliberately returns no simulated answer/)).toBeInTheDocument();
    expect(screen.queryByText(/metrics agree/)).not.toBeInTheDocument();
    expect(calls.some((u) => u.includes("summary/native"))).toBe(false);
    expect(calls.some((u) => u.includes("semantic/views"))).toBe(false);
  });

  it("shows a live native failure as the real error", async () => {
    mockFetch(routes({ "incidents/summary/native": { status: 503, body: { error: { code: "DATA_SOURCE_UNAVAILABLE", message: "x" } } } }));
    renderWithQuery(<Governance />);
    const rec = document.getElementById("reconciliation")!;
    expect(await within(rec).findByRole("alert")).toHaveTextContent("DATA_SOURCE_UNAVAILABLE");
    expect(within(rec).queryByText(/governed metrics agree/)).not.toBeInTheDocument();
  });
});

describe("system", () => {
  it("explains the data source and keeps every section", async () => {
    mockFetch({
      "system/info": { service: "revora-api", version: "0.1.0", env: "development", data_source: "snowflake", snowflake_configured: true, missing_settings: [], limits: { max_rows: 500 }, capabilities: { sql_execution: "none: there is no arbitrary-SQL endpoint" } },
      "health/ready": { status: "ok", data_source: "snowflake", detail: null, snowflake: { role: "REVORA_API_READER", warehouse: "REVORA_DEV_WH" } },
      "system/contract": { data_source: "snowflake", tables: [{ table: "CORE.INCIDENTS", present: true, columns: ["INCIDENT_ID"], verified_columns: ["INCIDENT_ID"], missing_verified: [], resolved: { id: "INCIDENT_ID" }, errors: [] }], note: "Only CORE.INCIDENTS columns are verified." },
      "ontology/shacl": shacl,
    });
    const { container } = renderWithQuery(<SystemPage />);
    expect(await screen.findByText("Reading live data from Snowflake")).toBeInTheDocument();
    expect(screen.getByText("REVORA_API_READER")).toBeInTheDocument();
    for (const name of ["Backend", "Readiness", "Ontology constraints", "Data contract"]) {
      expect(screen.getByRole("heading", { name, level: 2 })).toBeInTheDocument();
    }
    expect(await screen.findByText("none: there is no arbitrary-SQL endpoint")).toBeInTheDocument();
    expect(await screen.findByText("Only CORE.INCIDENTS columns are verified.")).toBeInTheDocument();
    const res = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(res.violations.map((v) => v.id)).toEqual([]);
  });
});

describe("sign in", () => {
  it("posts the email to this site's server and keeps the return path", () => {
    search = new URLSearchParams("next=/studio");
    const { container } = renderWithQuery(<SignIn configured />);
    const form = container.querySelector("form")!;
    expect(form).toHaveAttribute("method", "post");
    expect(form).toHaveAttribute("action", "/auth/signin");
    expect(container.querySelector('input[type="hidden"][name="next"]')).toHaveValue("/studio");
    const email = screen.getByLabelText("Work email");
    expect(email).toHaveAttribute("name", "email");
    expect(email).toBeRequired();
    expect(screen.getByRole("button", { name: "Email me a sign-in link" })).toHaveAttribute("type", "submit");
    expect(screen.getByText(/Reading is open to everyone\. Sign in to propose or review changes and keep your preferences\./)).toBeInTheDocument();
    expect(screen.getByText(/same browser/)).toBeInTheDocument();
  });

  it("confirms a sent link and shows a sign-in error", () => {
    search = new URLSearchParams("sent=1");
    renderWithQuery(<SignIn configured />);
    expect(screen.getByRole("status")).toHaveTextContent(/a link is on its way/);
    search = new URLSearchParams("error=callback");
    renderWithQuery(<SignIn configured />);
    expect(screen.getByRole("alert")).toHaveTextContent("That sign-in link is invalid or has expired.");
    search = new URLSearchParams();
  });
});
