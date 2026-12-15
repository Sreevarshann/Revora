import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import graph from "@/test/recorded/graph.json";
import summary from "@/test/recorded/incident_summary.json";
import type { GraphOut, NativeMetrics } from "@/lib/api/types";
import { mockFetch, renderWithQuery } from "@/test/utils";

import { arcPath, describeImpact, impactSentence, indexGraph, investigateHref, mostSevere, openIncidents, ringArcs, severitySlices, statusParts, type Incident } from "../overview/derive";
import { Hero } from "../overview/Hero";
import { JourneyStrip } from "../overview/JourneyStrip";
import { PostureTile } from "../overview/PostureTile";
import { RelationshipTile } from "../overview/RelationshipTile";
import { agreement } from "../overview/TrustTile";

const startTour = vi.fn();
vi.mock("../onboarding/Tour", () => ({ startTour: () => startTour() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/" }));

const inc = (id: string, severity: string, opened: string, unresolved = true, app = "A-ATLAS"): Incident =>
  ({ incident_id: id, application_id: app, severity, status: unresolved ? "OPEN" : "RESOLVED", opened_at: opened, unresolved }) as Incident;

const fixtureIncidents = {
  incidents: graph.nodes
    .filter((n) => n.class_name === "Incident")
    .map((n) => {
      const a = n.attributes as unknown as Record<string, string>;
      return inc(a.INCIDENT_ID, a.SEVERITY, a.OPENED_AT, !["RESOLVED", "CLOSED"].includes(a.STATUS), a.APPLICATION_ID);
    }),
  truncated: false,
  provenance: summary.provenance,
};

describe("overview derivations", () => {
  it("picks the most severe open incident, the oldest on a tie, and ignores resolved ones", () => {
    const list = [inc("B", "CRITICAL", "2026-12-10 08:00:00"), inc("A", "CRITICAL", "2026-12-09 14:00:00"), inc("Z", "CRITICAL", "2026-01-01", false), inc("H", "HIGH", "2026-01-01")];
    expect(mostSevere(list)?.incident_id).toBe("A");
    expect(openIncidents(list).map((i) => i.incident_id)).toEqual(["A", "B", "H"]);
    expect(mostSevere([inc("Z", "LOW", "x", false)])).toBeNull();
    expect(mostSevere(undefined)).toBeNull();
  });

  it("links an investigation by encoded incident entity id", () => {
    expect(investigateHref("INC003")).toBe("/intelligence?entity=Incident%3AINC003");
  });

  it("writes the status sentence exactly", () => {
    const m = { ...summary.metrics, unresolved_incidents: 4, unresolved_critical_incidents: 2, resolved_incidents: 1, total_incidents: 5 };
    expect(statusParts(m)).toMatchObject({ lead: "4 incidents are open", critical: 2, tail: "1 resolved of 5 recorded." });
    expect(statusParts({ ...m, unresolved_incidents: 1 }).lead).toBe("1 incident is open");
    expect(statusParts({ ...m, unresolved_incidents: 0 }).lead).toBe("No incidents are open");
  });

  it("splits severities into ring arcs that cover the circle, with open counts from the list", () => {
    const slices = severitySlices(summary.metrics, fixtureIncidents.incidents);
    expect(slices.map((s) => s.total)).toEqual([2, 2, 1, 1]);
    expect(slices.reduce((a, s) => a + (s.open ?? 0), 0)).toBe(summary.metrics.unresolved_incidents);
    const arcs = ringArcs(slices, 0);
    expect(arcs[0].start).toBe(0);
    expect(arcs.at(-1)!.end).toBeCloseTo(360);
    expect(ringArcs([{ severity: "LOW", total: 0 }])).toEqual([]);
    const one = ringArcs([{ severity: "LOW", total: 3 }]);
    expect(one).toEqual([{ severity: "LOW", start: 0, end: 360 }]);
    expect(arcPath(80, 62, 0, 360).match(/A /g)).toHaveLength(2); // a full ring is drawn as two halves
  });

  it("says what an incident affects from the graph, and falls back to the application id", () => {
    const ix = indexGraph(graph as unknown as GraphOut);
    const i = fixtureIncidents.incidents.find((x) => x.incident_id === "INC-1001")!;
    const impact = describeImpact(i, ix);
    expect(impact.application).toBe("Atlas Billing");
    expect(impact.department).toBe("Payments");
    expect(impact.title).toBe("Card authorisations timing out");
    expect(impactSentence(impact)).toMatch(/^Affects Atlas Billing, owned by Payments and running on \d+ cloud resources?\.$/);
    expect(impactSentence(describeImpact(i, null))).toBe("Affects A-ATLAS.");
  });

  it("counts metric agreement per metric, trusting the server's difference list", () => {
    const n = { metrics: { a: 1, b: 2 }, reconciliation: { core_metrics: { a: 1, b: 3 }, equal: false, differences: { b: [2, 3] } } } as unknown as NativeMetrics;
    expect(agreement(n)).toMatchObject({ agree: 1, total: 2, differ: 1 });
  });
});

describe("overview tiles", () => {
  it("hero links to the most severe incident and starts the tour", async () => {
    mockFetch({ "incidents/summary": summary, "api/v1/incidents": fixtureIncidents });
    renderWithQuery(<Hero />);
    const worst = mostSevere(fixtureIncidents.incidents)!;
    expect(await screen.findByRole("link", { name: /Investigate the most severe incident/ })).toHaveAttribute("href", investigateHref(worst.incident_id));
    await userEvent.click(screen.getByRole("button", { name: /Start the guided tour/ }));
    expect(startTour).toHaveBeenCalledTimes(1);
  });

  it("posture lists each open incident with what it affects, and explains a severity on focus", async () => {
    mockFetch({ "incidents/summary": summary, "api/v1/incidents": fixtureIncidents, "api/v1/graph?": graph });
    renderWithQuery(<PostureTile />);
    const region = screen.getByRole("region", { name: "Right now" });
    const items = await within(region).findAllByRole("listitem");
    expect(items).toHaveLength(summary.metrics.unresolved_incidents);
    const link = within(region).getByRole("link", { name: /INC-1001/ });
    expect(link).toHaveAttribute("href", "/intelligence?entity=Incident%3AINC-1001");
    expect(await within(link).findByText(/^Affects Atlas Billing, owned by Payments/)).toBeInTheDocument();

    const critical = screen.getByRole("button", { name: /Critical/ });
    fireEvent.focus(critical);
    expect(screen.getByText((_, el) => el?.getAttribute("aria-live") === "polite" && /Critical: 2 of 6 recorded incidents, 2 still open\./.test(el.textContent ?? ""))).toBeInTheDocument();
    fireEvent.blur(critical);
    expect(screen.getByText(/Point at or focus a severity/)).toBeInTheDocument();
  });

  it("relationship preview names the applications with open incidents and links to the map", async () => {
    mockFetch({ "api/v1/incidents": fixtureIncidents, "api/v1/graph?": graph });
    renderWithQuery(<RelationshipTile />);
    expect(await screen.findByText(/Applications with an open incident: .*Atlas Billing/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open the map/ })).toHaveAttribute("href", "/explorer");
    expect(screen.getByRole("button", { name: "ontology" })).toBeInTheDocument();
  });

  it("journey strip shows all five stages in order and marks the current one", () => {
    renderWithQuery(<JourneyStrip />);
    const steps = within(screen.getByRole("region", { name: "How Revora works" })).getAllByRole("listitem");
    expect(steps.map((s) => s.querySelector("p")?.textContent?.replace("You are here", ""))).toEqual(["Discover", "Explore", "Investigate", "Understand", "Verify"]);
    expect(steps[0]).toHaveAttribute("aria-current", "step");
    expect(within(steps[1]).getByRole("link")).toHaveAttribute("href", "/explorer");
  });
});
