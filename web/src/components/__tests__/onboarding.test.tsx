import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { mockFetch, renderWithQuery } from "@/test/utils";

import { Tour, startTour } from "../onboarding/Tour";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/" }));

const incidents = {
  incidents: [
    { incident_id: "INC005", application_id: "APP002", severity: "MEDIUM", status: "OPEN", opened_at: "2026-12-10 10:30:00", unresolved: true },
    { incident_id: "INC003", application_id: "APP004", severity: "CRITICAL", status: "INVESTIGATING", opened_at: "2026-12-11 09:00:00", unresolved: true },
    { incident_id: "INC002", application_id: "APP005", severity: "CRITICAL", status: "OPEN", opened_at: "2026-12-09 14:00:00", unresolved: true },
    { incident_id: "INC004", application_id: "APP003", severity: "CRITICAL", status: "RESOLVED", opened_at: "2026-12-01 08:00:00", unresolved: false },
  ],
  truncated: false,
  provenance: { source: "fixture", generated_at: "2026-12-15T00:00:00Z", objects: [], truncated: false },
};

describe("guided tour", () => {
  beforeEach(() => {
    push.mockReset();
    localStorage.clear();
    sessionStorage.clear();
  });

  it("invites first-time visitors without blocking the page, and remembers a dismissal", async () => {
    mockFetch({ incidents });
    renderWithQuery(<Tour />);
    const invite = await screen.findByRole("complementary", { name: "Guided tour invitation" });
    expect(invite).toHaveTextContent("New to Revora?");
    await userEvent.click(screen.getByRole("button", { name: "Dismiss tour invitation" }));
    expect(screen.queryByRole("complementary", { name: "Guided tour invitation" })).toBeNull();
    expect(localStorage.getItem("revora.tour")).toBe("skipped");
  });

  it("walks through the stages with progress, previous and next, using the most severe open incident", async () => {
    localStorage.setItem("revora.tour", "done");
    mockFetch({ incidents });
    renderWithQuery(<Tour />);
    startTour();
    const dialog = await screen.findByRole("dialog", { name: /Revora shows how enterprise data gets one shared meaning/ });
    expect(dialog).toHaveAttribute("aria-modal", "false");
    expect(screen.getByRole("list", { name: "Step 1 of 7" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Start/ }));
    // already on the overview: the step changes without navigating
    expect(screen.getByRole("heading", { name: "One live dataset, three technologies" })).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: /Next/ }));
    expect(push).toHaveBeenLastCalledWith("/ontology");
    await userEvent.click(screen.getByRole("button", { name: /Next/ }));
    // INC002 and INC003 are both critical and open; the older one (INC002) is chosen
    await waitFor(() => expect(screen.getByRole("heading", { name: "What does INC002 affect?" })).toBeInTheDocument());
    expect(push).toHaveBeenLastCalledWith(`/intelligence?entity=${encodeURIComponent("Incident:INC002")}`);

    await userEvent.click(screen.getByRole("button", { name: /Previous/ }));
    expect(screen.getByRole("heading", { name: "How is the business modelled?" })).toBeInTheDocument();
  });

  it("can be skipped at any step, and restarted", async () => {
    localStorage.setItem("revora.tour", "done");
    mockFetch({ incidents });
    renderWithQuery(<Tour />);
    startTour();
    await screen.findByRole("dialog");
    await userEvent.click(screen.getByRole("button", { name: "Skip tour" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(localStorage.getItem("revora.tour")).toBe("skipped");
    startTour();
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });
});
