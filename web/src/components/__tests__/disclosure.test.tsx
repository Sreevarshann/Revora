import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { renderWithQuery } from "@/test/utils";

import { GuidedNote } from "../ui/canvas";
import { AboutView, Clamp } from "../ui/primitives";

/* The redesign moves explanatory prose behind progressive disclosure. These tests pin that the
   prose is still reachable, starts collapsed, and stays out of Expert mode where intended. */

describe("guided note", () => {
  beforeEach(() => localStorage.clear());

  it("starts collapsed in Guided mode and expands on request", async () => {
    renderWithQuery(<GuidedNote title="How to read this">Each row reads left to right.</GuidedNote>);
    const toggle = screen.getByRole("button", { name: /How to read this/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Each row reads left to right.")).toBeNull();
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Each row reads left to right.")).toBeInTheDocument();
  });

  it("is not shown in Expert mode", () => {
    localStorage.setItem("revora.experience", "expert");
    renderWithQuery(<GuidedNote>Hidden for experts.</GuidedNote>);
    expect(screen.queryByRole("button", { name: /How to read this/ })).toBeNull();
    localStorage.clear();
  });
});

describe("about this view", () => {
  it("opens a note and closes it with Escape", async () => {
    renderWithQuery(<AboutView>Why the page exists.</AboutView>);
    const button = screen.getByRole("button", { name: "About this view" });
    expect(screen.queryByText("Why the page exists.")).toBeNull();
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("note")).toHaveTextContent("Why the page exists.");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("note")).toBeNull();
  });
});

describe("clamp", () => {
  const proto = HTMLElement.prototype;
  const original = {
    scrollHeight: Object.getOwnPropertyDescriptor(proto, "scrollHeight"),
    clientHeight: Object.getOwnPropertyDescriptor(proto, "clientHeight"),
  };
  const size = (scroll: number, client: number) => {
    Object.defineProperty(proto, "scrollHeight", { configurable: true, get: () => scroll });
    Object.defineProperty(proto, "clientHeight", { configurable: true, get: () => client });
  };
  afterEach(() => {
    if (original.scrollHeight) Object.defineProperty(proto, "scrollHeight", original.scrollHeight);
    if (original.clientHeight) Object.defineProperty(proto, "clientHeight", original.clientHeight);
  });

  it("offers More only when the text is clipped, and keeps the full text in the DOM", async () => {
    size(120, 48);
    renderWithQuery(<Clamp>A long paragraph that does not fit in two lines.</Clamp>);
    expect(screen.getByText("A long paragraph that does not fit in two lines.")).toBeInTheDocument();
    const more = await screen.findByRole("button", { name: "More" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(more);
    expect(screen.getByRole("button", { name: "Less" })).toHaveAttribute("aria-expanded", "true");
  });

  it("shows no toggle when the text fits", () => {
    size(40, 48);
    renderWithQuery(<Clamp>Short.</Clamp>);
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
  });
});
