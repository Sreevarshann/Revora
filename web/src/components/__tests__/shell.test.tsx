import { screen, waitFor } from "@testing-library/react";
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
  });

  it("marks the current page and has no axe violations on desktop", async () => {
    setViewport(true);
    mockFetch({ "system/info": system, health: { status: "ok" } });
    const { container } = renderWithQuery(<AppShell><p>content</p></AppShell>);
    expect(screen.getByRole("link", { name: /Ontology Explorer/ })).toHaveAttribute("aria-current", "page");
    const res = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(res.violations.map((v) => v.id)).toEqual([]);
  });

  it("collapses the desktop rail and remembers it", async () => {
    setViewport(true);
    mockFetch({ "system/info": system, health: { status: "ok" } });
    renderWithQuery(<AppShell><p>content</p></AppShell>);
    await userEvent.click(screen.getByRole("button", { name: "Collapse navigation" }));
    expect(await screen.findByRole("button", { name: "Expand navigation" })).toBeInTheDocument();
    expect(localStorage.getItem("revora-nav-collapsed")).toBe("1");
    expect(screen.getByRole("link", { name: "Ontology Explorer" })).toBeInTheDocument();
  });

  it("keeps the closed mobile drawer out of the tab order and closes it with Escape", async () => {
    setViewport(false);
    mockFetch({ "system/info": system, health: { status: "ok" } });
    renderWithQuery(<AppShell><p>content</p></AppShell>);
    const nav = document.getElementById("primary-nav")!;
    expect(nav).toHaveAttribute("inert");
    const menu = screen.getByRole("button", { name: "Open navigation" });
    await userEvent.click(menu);
    expect(nav).not.toHaveAttribute("inert");
    expect(nav).toHaveAttribute("aria-modal", "true");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(nav).toHaveAttribute("inert"));
    expect(menu).toHaveFocus();
  });

  it("opens the command palette with Ctrl+K", async () => {
    setViewport(true);
    mockFetch({ "system/info": system, health: { status: "ok" } });
    renderWithQuery(<AppShell><p>content</p></AppShell>);
    await userEvent.keyboard("{Control>}k{/Control}");
    expect(await screen.findByRole("dialog", { name: "Search and jump to" })).toBeInTheDocument();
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
    expect(screen.getByRole("option", { name: /Model Bridge/ })).toHaveAttribute("aria-selected", "true");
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

  it("closes on Escape", async () => {
    mockFetch({ "graph/entities": [] });
    const onClose = vi.fn();
    renderWithQuery(<CommandPalette open onClose={onClose} />);
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalled();
  });
});
