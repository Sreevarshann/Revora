import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";

import roundtrip from "@/test/recorded/roundtrip.json";
import summary from "@/test/recorded/incident_summary.json";
import { mockFetch, renderWithQuery } from "@/test/utils";

import { Interop, metricBlock } from "../studio/Interop";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/studio/interop" }));

const ROOT = resolve(__dirname, "../../../..");
const GIT = readFileSync(resolve(ROOT, "semantic/service_health_v2.ossie.yaml"), "utf8");
const CAPTURE = readFileSync(resolve(ROOT, "snowflake/captures/003/service_health_v2_export.yaml"), "utf8");

describe("metricBlock", () => {
  it("extracts one metric from the Git model and from Snowflake's export, dedented", () => {
    const git = metricBlock(GIT, "critical_incidents")!;
    expect(git.startsWith("- name: critical_incidents")).toBe(true);
    expect(git).toContain("dialect: SNOWFLAKE");
    expect(git).not.toContain("high_incidents");
    const cap = metricBlock(CAPTURE, "CRITICAL_INCIDENTS")!;
    expect(cap.startsWith("- name: CRITICAL_INCIDENTS")).toBe(true);
    expect(cap).toContain("vendor_name: SNOWFLAKE");
    expect(cap).not.toContain("HIGH_INCIDENTS");
    expect(metricBlock(GIT, "nope")).toBeNull();
  });
});

describe("Interoperability page", () => {
  function mock() {
    return mockFetch({
      "semantic/roundtrip": roundtrip,
      "semantic/models/git": { yaml: GIT, models: [{ name: "SERVICE_HEALTH_V2", metrics: 8 }] },
      "semantic/models/capture": { yaml: CAPTURE, models: [{ name: "SERVICE_HEALTH_V2", metrics: 8 }] },
      "incidents/summary": summary,
    });
  }

  it("walks a table-scoped and a model-level metric through the journey, with evidence and scope", async () => {
    mock();
    const user = userEvent.setup();
    renderWithQuery(<Interop />);
    const journey = screen.getByRole("list", { name: "The metric's journey" });
    // Step through the table-scoped path by hand.
    await user.click(screen.getByRole("radio", { name: /Table-scoped/ }));
    await user.click(screen.getByRole("button", { name: /Pause/ }));
    for (let i = 0; i < 3; i++) await user.click(screen.getByRole("button", { name: /Next step/ }));
    expect(await within(journey).findByText("datasets[].custom_extensions")).toBeInTheDocument();
    expect(screen.getByText(/This was the SERVICE_HEALTH_OSSIE_TEST defect/)).toBeInTheDocument();
    // Then the model-level path.
    await user.click(screen.getByRole("radio", { name: /Model-level/ }));
    await user.click(screen.getByRole("button", { name: /Pause/ }));
    for (let i = 0; i < 3; i++) await user.click(screen.getByRole("button", { name: /Next step/ }));
    expect(await within(journey).findByText("DERIVED_METRIC")).toBeInTheDocument();
    expect(await within(journey).findByText("5 / 4 / 2 / 3")).toBeInTheDocument();

    // Execution evidence from the recorded test log and the real model files.
    expect(await screen.findByText("ROUND-TRIP VERIFIED")).toBeInTheDocument();
    expect(screen.getByLabelText("Metric as written in Git")).toHaveTextContent("- name: critical_incidents");
    expect(screen.getByLabelText("Metric as exported by Snowflake")).toHaveTextContent("- name: CRITICAL_INCIDENTS");

    // Scope is explicit, and nothing claims universal losslessness.
    expect(screen.getByRole("heading", { name: "Not proven, not claimed" })).toBeInTheDocument();
    expect(screen.getByText(roundtrip.known_incompatibilities[0])).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/universally lossless|fully lossless|always lossless/i);
  });

  it("has no detectable accessibility violations", async () => {
    mock();
    const { container } = renderWithQuery(<Interop />);
    await screen.findByText("ROUND-TRIP VERIFIED");
    const r = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });
});
