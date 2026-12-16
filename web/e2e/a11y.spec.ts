import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { openExplorer } from "./helpers";

/*
 * Automated accessibility checks in a real browser (contrast included, unlike jsdom), plus
 * accessibility-tree assertions standing in for what a screen reader announces. Passing these
 * does not establish WCAG conformance; see docs/END_TO_END_QUALITY_REPORT.md.
 */
const ROUTES = ["/", "/ontology", "/explorer", "/intelligence", "/bridge", "/semantic-views", "/studio", "/studio/compare", "/studio/roundtrip", "/studio/interop", "/snowflake", "/governance", "/system", "/signin"];
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await expect(page.locator(".rv-skeleton")).toHaveCount(0, { timeout: 15_000 });
}

async function axe(page: Page) {
  // Scan the resting state: entrance animations and colour transitions would be sampled mid-flight.
  // Ambient loops (the live-status ping, the critical-incident pulse) never settle, so they are skipped.
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Infinity));
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return r.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 4).map((n) => n.target.join(" ")).join(" | ")}`);
}

for (const theme of ["light", "dark"] as const) {
  for (const route of ROUTES) {
    test(`axe ${theme}: ${route}`, async ({ page }) => {
      await page.addInitScript((t) => window.localStorage.setItem("revora-theme", t), theme);
      await page.goto(route);
      await settle(page);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      expect(await axe(page)).toEqual([]);
    });
  }
}

test("axe: explorer with the inspector open and a guided answer shown, every mode", async ({ page }) => {
  await openExplorer(page);
  for (const mode of ["Simple", "Explore", "Expert"]) {
    await page.getByRole("radiogroup", { name: "Graph detail" }).getByRole("radio", { name: mode }).click();
    await page.locator(".react-flow__node[data-id='Application:A-ATLAS']").click();
    await page.getByRole("button", { name: "Is anything wrong right now?" }).click();
    await settle(page);
    expect(await axe(page), mode).toEqual([]);
  }
});

test("axe: compare results", async ({ page }) => {
  await page.goto("/studio/compare");
  await settle(page);
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(page.getByRole("region", { name: "Change summary" })).toBeVisible();
  expect(await axe(page)).toEqual([]);
});

test("landmarks and headings give each page a navigable outline", async ({ page }) => {
  for (const route of ROUTES) {
    await page.goto(route);
    await settle(page);
    await expect(page.getByRole("main"), route).toHaveCount(1);
    await expect(page.getByRole("navigation").first(), route).toBeAttached();
    await expect(page.getByRole("heading", { level: 1 }), route).toHaveCount(1);
  }
});

test("graph entities announce their class, name and open incidents", async ({ page }) => {
  await openExplorer(page);
  const atlas = page.locator(".react-flow__node[data-id='Application:A-ATLAS']");
  await expect(atlas).toHaveAttribute("aria-label", "Application Atlas Billing, 1 open incident, 1 critical");
  await expect(page.getByRole("radiogroup", { name: "Graph detail" })).toBeVisible();
  // the mode hint is a polite live region, so switching modes is announced
  const hint = page.locator("p[aria-live=polite]").filter({ hasText: "Simple:" });
  await expect(hint).toBeAttached();
  await page.getByRole("radiogroup", { name: "Graph detail" }).getByRole("radio", { name: "Expert" }).click();
  await expect(page.locator("p[aria-live=polite]").filter({ hasText: "Expert:" })).toBeAttached();
});

test("the inspector's accessibility tree reads as sections with named controls", async ({ page }) => {
  await openExplorer(page);
  await page.locator(".react-flow__node[data-id='Application:A-ATLAS']").click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  for (const name of ["Overview", "Relationships", "Operational status", "Evidence"]) {
    await expect(inspector.getByRole("region", { name }), name).toBeVisible();
  }
  await expect(inspector.getByRole("list", { name: "Questions you can ask about this entity" })).toBeVisible();
  await expect(inspector.getByRole("button", { name: "Close details" })).toBeVisible();
  await expect(inspector.getByRole("button", { name: /^Relationship details: owned by Payments/ })).toBeVisible();
  // technical details are collapsed but reachable as a disclosure
  await expect(inspector.getByText("Technical details")).toBeVisible();
  await expect(inspector.getByText("REVORA_DB.CORE.APPLICATIONS")).toBeHidden();
});
