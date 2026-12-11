import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import entity from "@/test/recorded/entity_atlas.json";
import graph from "@/test/recorded/graph.json";
import insight from "@/test/recorded/insight_atlas.json";
import ontology from "@/test/recorded/ontology.json";
import shacl from "@/test/recorded/shacl.json";
import { mockFetch, renderWithQuery } from "@/test/utils";

import { Explorer } from "../explorer/Explorer";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/explorer" }));

const routes = {
  "api/v1/graph?": graph,
  "api/v1/ontology": ontology,
  "graph/entities/Application%3AA-ATLAS": entity,
  "applications/Application%3AA-ATLAS/health": insight,
  "api/v1/ontology/shacl": shacl,
};

function phone() {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
}

afterEach(() => vi.unstubAllGlobals());

describe("explorer layout", () => {
  it("on phones shows the inspector only as a bottom sheet once something is selected", async () => {
    phone();
    mockFetch(routes);
    const user = userEvent.setup();
    renderWithQuery(<Explorer />);
    await user.click(await screen.findByRole("button", { name: "Show as list" }));
    expect(screen.queryByRole("complementary", { name: "Inspector" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Atlas Billing" }));
    const sheet = screen.getByRole("complementary", { name: "Inspector" });
    expect(sheet.className).toContain("fixed");
    const toggle = within(sheet).getByRole("button", { name: "Minimise details" });
    await user.click(toggle);
    expect(within(sheet).getByRole("button", { name: "Expand details" })).toHaveAttribute("aria-expanded", "false");
    await user.click(within(sheet).getByRole("button", { name: "Close details" }));
    expect(screen.queryByRole("complementary", { name: "Inspector" })).toBeNull();
  });

  it("toggles a full-screen graph and leaves it with Escape", async () => {
    mockFetch(routes);
    const user = userEvent.setup();
    renderWithQuery(<Explorer />);
    const btn = await screen.findByRole("button", { name: "Full-screen graph" });
    await user.click(btn);
    expect(screen.getByRole("button", { name: "Exit full screen" })).toHaveAttribute("aria-pressed", "true");
    await user.keyboard("{Escape}");
    expect(await screen.findByRole("button", { name: "Full-screen graph" })).toHaveAttribute("aria-pressed", "false");
  });
});
