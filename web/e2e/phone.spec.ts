import { expect, test } from "@playwright/test";

/* Phone readability of the ontology (runs in the "phone" project and at 360px). */
for (const width of [360, 390, 430]) {
  test(`Simple mode is a readable outline at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.addInitScript(() => window.localStorage.setItem("revora.explorer.mode", "simple"));
    await page.goto("/explorer");
    const outline = page.getByRole("navigation", { name: "Organisation hierarchy" });
    await expect(outline).toBeVisible();
    await expect(page.locator(".react-flow")).toHaveCount(0);

    // every entity name is drawn at 14px or more, every row is a 44px touch target
    const rows = outline.getByRole("button");
    const n = await rows.count();
    expect(n).toBeGreaterThanOrEqual(10);
    const sizes = await rows.evaluateAll((els) => els.map((el) => ({
      h: el.getBoundingClientRect().height,
      font: parseFloat(getComputedStyle(el.querySelector("span span")!).fontSize),
      right: el.getBoundingClientRect().right,
    })));
    for (const s of sizes) {
      expect(s.h).toBeGreaterThanOrEqual(44);
      expect(s.font).toBeGreaterThanOrEqual(14);
      expect(s.right).toBeLessThanOrEqual(width);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    // the hierarchy is right: Payments owns Atlas Billing, which runs on pg-ledger-primary
    const atlas = outline.getByRole("button", { name: /^Application Atlas Billing, 1 open incident, 1 critical$/ });
    await expect(atlas).toBeVisible();
    await expect(atlas).toContainText("1 critical");
    // the unowned application (A-FERRO in the fixture) is listed, not guessed into a department
    await expect(outline.getByText("No recorded owner")).toBeVisible();

    // tapping opens the inspector sheet
    await atlas.click();
    await expect(page.getByRole("heading", { name: "Atlas Billing", level: 2 })).toBeVisible();
  });
}

test("the diagram is still one tap away, and Explore keeps the canvas", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => window.localStorage.setItem("revora.explorer.mode", "simple"));
  await page.goto("/explorer");
  await page.getByRole("button", { name: "Diagram" }).click();
  await expect(page.getByRole("button", { name: "Diagram" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".react-flow__node").first()).toBeVisible();
  await page.getByRole("button", { name: "Diagram" }).click();
  await page.getByRole("radio", { name: "Explore" }).click();
  await expect(page.locator(".react-flow__node[data-id^='Incident:']").first()).toBeVisible();
});

test("tablet and desktop keep the Simple diagram", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.addInitScript(() => window.localStorage.setItem("revora.explorer.mode", "simple"));
  await page.goto("/explorer");
  await expect(page.locator(".react-flow__node").first()).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Organisation hierarchy" })).toHaveCount(0);
});
