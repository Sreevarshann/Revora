import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it } from "vitest";

import { EXPERIENCE_KEY } from "@/lib/experience";
import { renderWithQuery } from "@/test/utils";

import { ArchitectureTile } from "../overview/ArchitectureTile";

const ROOT = resolve(__dirname, "../../../..");

afterEach(() => window.localStorage.clear());

describe("ArchitectureTile", () => {
  it("walks a flow and explains the selected component", async () => {
    renderWithQuery(<ArchitectureTile />);
    const steps = () => within(screen.getByRole("region", { name: /flow$/ })).getAllByRole("listitem").map((li) => li.textContent);
    expect(steps().join(" ")).toContain("SEMANTIC_VIEW");
    await userEvent.click(screen.getByRole("radio", { name: "SHACL experiment" }));
    expect(steps().join(" ")).toContain("Snowflake is never changed");
    await userEvent.click(screen.getByRole("button", { name: /Ontology engine/ }));
    const about = screen.getByRole("region", { name: "About Ontology engine" });
    expect(about).toHaveTextContent("Not OWL 2 DL, and not run in Snowflake.");
  });

  it("names only source files that exist, in Expert mode", async () => {
    window.localStorage.setItem(EXPERIENCE_KEY, "expert");
    renderWithQuery(<ArchitectureTile />);
    for (const name of ["Browser · Next.js 16", "FastAPI REST API", "Ontology engine", "Apache Ossie engine", "Snowflake source data", "Snowflake Semantic View", "Supabase", "GitHub and CI"]) {
      await userEvent.click(screen.getByRole("button", { name: new RegExp(`^${name.replace(/[.·]/g, ".")}`) }));
      const files = within(screen.getByRole("list", { name: "Source files" })).getAllByRole("listitem").map((li) => li.textContent!);
      for (const f of files) expect(existsSync(resolve(ROOT, f.replace("/*.ossie.yaml", ""))), f).toBe(true);
    }
  });

  it("has no detectable accessibility violations", async () => {
    const { container } = renderWithQuery(<ArchitectureTile />);
    const r = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });
});
