import { expect, test } from "@playwright/test";

/*
 * Responsive and runtime-health sweep: every route at every width the design brief names.
 * Fails on horizontal overflow, console errors, failed same-origin requests and uncaught
 * exceptions. Desktop project only (it sets its own viewport).
 */
const WIDTHS = [360, 390, 430, 768, 1024, 1280, 1440, 1920];
const ROUTES = ["/", "/ontology", "/explorer", "/intelligence", "/bridge", "/semantic-views", "/studio", "/studio/compare", "/studio/roundtrip", "/studio/interop", "/snowflake", "/governance", "/system", "/signin"];

for (const width of WIDTHS) {
  test(`no overflow or runtime errors at ${width}px`, async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "sets its own viewports");
    const problems: string[] = [];
    page.on("console", (m) => { if (m.type() === "error") problems.push(`console: ${m.text()} @ ${m.location().url}`); });
    page.on("pageerror", (e) => problems.push(`exception: ${e.message}`));
    page.on("response", (r) => {
      // 503 DATA_SOURCE_NOT_CONFIGURED is designed behaviour for Semantic Views on fixture data
      if (r.url().startsWith("http://127.0.0.1:3100/") && r.status() >= 400 && !(r.status() === 503 && r.url().includes("/semantic/views"))) {
        problems.push(`http ${r.status()}: ${r.url()}`);
      }
    });
    await page.setViewportSize({ width, height: width < 768 ? 800 : 900 });
    for (const route of ROUTES) {
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      await expect(page.locator(".rv-skeleton")).toHaveCount(0, { timeout: 15_000 });
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(sw, `${route} at ${width}px`).toBeLessThanOrEqual(width);
    }
    // Semantic Views needs Snowflake; its 503 DATA_SOURCE_NOT_CONFIGURED is shown to the user as such.
    expect(problems.filter((p) => !(p.includes("/semantic/views") && p.includes("503")))).toEqual([]);
  });
}
