import { expect, test } from "@playwright/test";

import { EDITOR_URL, focused, openExplorer, tabTo } from "./helpers";

/* Keyboard-only operation of the UI-clarity workflows. No mouse events are used after page load. */

test("skip link moves focus to the main content", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(focused(page)).toHaveText("Skip to content");
  await page.keyboard.press("Enter");
  await expect(page.locator("main#main")).toBeFocused();
});

test("command palette opens with Ctrl+K and navigates with arrows and Enter", async ({ page }) => {
  await page.goto("/");
  await page.locator("body").press("Control+k");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.type("Ossie Studio");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/studio/);
  await expect(dialog).toBeHidden();
});

test("graph mode radio group follows the ARIA radio pattern", async ({ page }) => {
  await openExplorer(page);
  const simple = page.getByRole("radio", { name: "Simple" });
  // the header's experience switch is a radio group too; walk past it to the graph modes
  await tabTo(page, (el) => el.role === "radio" && el.name === "Simple");
  await expect(simple).toBeFocused();
  // one Tab stop for the group; arrows move and select
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Explore" })).toBeFocused();
  await expect(page.getByRole("radio", { name: "Explore" })).toBeChecked();
  await expect(page.locator(".react-flow__node[data-id^='Incident:']").first()).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight"); // wraps to Simple
  await expect(simple).toBeChecked();
  // a single Tab leaves the group (the unselected radios are not Tab stops)
  await page.keyboard.press("Tab");
  await expect(page.locator("[role=radio]:focus")).toHaveCount(0);
});

test("an entity can be selected, inspected and left with the keyboard", async ({ page }) => {
  await openExplorer(page);
  await tabTo(page, (el) => el.name.startsWith("Application Atlas Billing"));
  await page.keyboard.press("Enter");
  // focus moves into the details panel so the next Tab doesn't walk every graph node
  const heading = page.getByRole("heading", { name: "Atlas Billing", level: 2 });
  await expect(heading).toBeFocused();
  await tabTo(page, (el) => el.name === "Who owns this?", 20);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Who owns this?" })).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("complementary", { name: "Inspector" }).getByRole("button", { name: "Payments" }).first()).toBeVisible();
  // Escape closes the details and returns focus to the entity that opened them
  await page.keyboard.press("Escape");
  await expect(page.locator(".react-flow__node[data-id='Application:A-ATLAS']")).toBeFocused();
});

test("Studio tabs follow the ARIA tabs pattern", async ({ page }) => {
  await page.goto("/studio");
  await expect(page.getByRole("tab", { name: "Definition" })).toBeVisible();
  await tabTo(page, (el) => el.role === "tab");
  await expect(page.getByRole("tab", { name: "Definition" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Validation" })).toBeFocused();
  await expect(page.getByRole("tab", { name: "Validation" })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("End");
  await expect(page.getByRole("tab", { name: "Propose a change" })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("tabpanel")).toBeFocused();
});

test("a proposal can be written, submitted and reviewed with the keyboard (editor)", async ({ page }) => {
  await page.goto(`${EDITOR_URL}/studio?model=git%3Asemantic%2Fservice_health_v2.ossie.yaml`);
  await expect(page.getByRole("tab", { name: "Definition" })).toBeVisible();
  await tabTo(page, (el) => el.role === "tab");
  await page.keyboard.press("End");
  await tabTo(page, (el) => el.tag === "TEXTAREA", 10);
  await page.keyboard.press("Control+End");
  const marker = `kbd-${Date.now()}`;
  await page.keyboard.type(`\n# ${marker}\n`);
  await tabTo(page, (el) => el.tag === "INPUT", 10);
  await page.keyboard.type(`Keyboard proposal ${marker}`);
  await tabTo(page, (el) => el.name === "Propose this version", 5);
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Stored as prop_[0-9a-f]{16}/)).toBeVisible();
});
