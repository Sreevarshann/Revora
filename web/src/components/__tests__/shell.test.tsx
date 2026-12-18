import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import graph from "@/test/recorded/graph.json";
import { mockFetch, renderWithQuery } from "@/test/utils";

import { AppShell } from "../shell/AppShell";
import { CommandPalette } from "../shell/CommandPalette";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/explorer" }));

function setViewport(desktop: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: desktop,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

const system = { data_source: "fixture", ossie_version: "0.1.1", fixture_note: "synthetic" };

describe("app shell", () => {
  beforeEach(() => {
    push.mockReset();
    localStorage.clear();
    sessionStorage.clear();
    // the first-visit tour invitation is covered in onboarding tests
    localStorage.setItem("revora.tour", "done");
  });

  it("marks the current area and page, and has no axe violations on desktop", async () => {
    setViewport(true);
    mockFetch({ "system/info": system, health: { status: "ok" }, incidents: { incidents: [] } });
    const { container } = renderWithQuery(<AppShell><p>content</p></AppShell>);
    const primary = screen.getByRole("navigation", { name: "Primary" });
    expect(within(primary).getByRole("link", { name: "Relationships" })).toHaveAttribute("aria-current", "page");
    expect(within(primary).getByRole("link", { name: "Overview" })).not.toHaveAttribute("aria-current");
    expect(within(primary).getByRole("link", { name: "Ontology Lab" })).toHaveAttribute("href", "/ontology");
    // every page is one click away, grouped by area
    for (const name of ["Impact Analysis", "Models", "Compare", "Round-trip", "Interoperability", "Data Journey", "Semantic Views", "Data Bridge", "Trust Centre", "System"]) {
      expect(within(primary).getByRole("link", { name })).toBeInTheDocument();
    }
    const crumbs = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(crumbs).getByRole("link", { name: "Ontology" })).toHaveAttribute("href", "/ontology");
    expect(within(crumbs).getByText("Relationships")).toHaveAttribute("aria-current", "page");
    const res = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(res.violations.map((v) => v.id)).toEqual([]);
  });

  it("collapses the sidebar to an icon rail and remembers the choice", async () => {
    setViewport(true);
    mockFetch({ "system/info": system, health: { status: "ok" }, incidents: { incidents: [] } });
    const first = renderWithQuery(<AppShell><p>content</p></AppShell>);
    const sidebar = screen.getByRole("complementary", { name: "Workspace" });
    await userEvent.click(within(sidebar).getByRole("button", { name: "Collapse sidebar" }));
    expect(localStorage.getItem("revora.sidebar")).toBe("collapsed");
    // labels stay available to assistive technology in the rail
    expect(within(screen.getByRole("navigation", { name: "Primary" })).getByRole("link", { name: "Relationships" })).toHaveAttribute("aria-current", "page");
    first.unmount();
    renderWithQuery(<AppShell><p>content</p></AppShell>);
    const again = screen.getByRole("complementary", { name: "Workspace" });
    await userEvent.click(within(again).getByRole("button", { name: "Expand sidebar" }));
    expect(localStorage.getItem("revora.sidebar")).toBe("expanded");
  });

  it("switches between Guided and Expert and remembers the choice", async () => {
    setViewport(true);
    mockFetch({ "system/info": system, health: { status: "ok" }, incidents: { incidents: [] } });
    renderWithQuery(<AppShell><p>content</p></AppShell>);
    const group = screen.getByRole("radiogroup", { name: "Experience level" });
    expect(within(group).getByRole("radio", { name: /Guided/ })).toHaveAttribute("aria-checked", "true");
    await userEvent.click(within(group).getByRole("radio", { name: /Expert/ }));
    expect(within(group).getByRole("radio", { name: /Expert/ })).toHaveAttribute("aria-checked", "true");
    expect(localStorage.getItem("revora.experience")).toBe("expert");
  });

  it("opens the mobile drawer as a modal dialog and closes it with Escape", async () => {
    setViewport(false);
    mockFetch({ "system/info": system, health: { status: "ok" }, incidents: { incidents: [] } });
    renderWithQuery(<AppShell><p>content</p></AppShell>);
    expect(document.getElementById("primary-nav")).toBeNull();
    const menu = screen.getByRole("button", { name: "Open navigation" });
    await userEvent.click(menu);
    const drawer = await screen.findByRole("dialog", { name: "Navigation" });
    expect(drawer).toHaveAttribute("aria-modal", "true");
    expect(within(drawer).getByRole("link", { name: "Relationships" })).toHaveAttribute("aria-current", "page");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Navigation" })).toBeNull());
    expect(menu).toHaveFocus();
  });

  it("opens the command palette with Ctrl+K", async () => {
    setViewport(true);
    mockFetch({ "system/info": system, health: { status: "ok" }, incidents: { incidents: [] } });
    renderWithQuery(<AppShell><p>content</p></AppShell>);
    await userEvent.keyboard("{Control>}k{/Control}");
    expect(await screen.findByRole("dialog", { name: "Search or jump to" })).toBeInTheDocument();
  });
});

describe("command palette", () => {
  beforeEach(() => push.mockReset());

  it("filters pages locally and navigates on Enter", async () => {
    mockFetch({ "graph/entities": [] });
    const onClose = vi.fn();
    renderWithQuery(<CommandPalette open onClose={onClose} />);
    const input = screen.getByRole("combobox", { name: "Search entities or pages" });
    expect(input).toHaveFocus();
    await userEvent.type(input, "bridge");
    expect(screen.getByRole("option", { name: /Data Bridge/ })).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{Enter}");
    expect(push).toHaveBeenCalledWith("/bridge");
    expect(onClose).toHaveBeenCalled();
  });

  it("lists matching entities from the search API and links to the explorer", async () => {
    const node = graph.nodes[0];
    const { calls } = mockFetch({ "graph/entities": [node] });
    renderWithQuery(<CommandPalette open onClose={() => {}} />);
    await userEvent.type(screen.getByRole("combobox"), node.label.slice(0, 4));
    const option = await screen.findByRole("option", { name: new RegExp(node.label) });
    await userEvent.click(option);
    expect(push).toHaveBeenCalledWith(`/explorer?entity=${encodeURIComponent(node.id)}`);
    expect(calls.some((c) => c.includes("graph/entities"))).toBe(true);
  });

  it("offers actions such as the guided tour and the experience level", async () => {
    mockFetch({ "graph/entities": [] });
    const onClose = vi.fn();
    renderWithQuery(<CommandPalette open onClose={onClose} />);
    await userEvent.type(screen.getByRole("combobox"), "expert");
    await userEvent.click(screen.getByRole("option", { name: /Switch to Expert mode/ }));
    expect(localStorage.getItem("revora.experience")).toBe("expert");
    expect(onClose).toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("closes on Escape", async () => {
    mockFetch({ "graph/entities": [] });
    const onClose = vi.fn();
    renderWithQuery(<CommandPalette open onClose={onClose} />);
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });
});
