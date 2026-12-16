import { expect, test, type Page } from "@playwright/test";

/*
 * Performance budgets on the local production build with fixture data. Localhost has no network
 * latency, so these numbers bound rendering and bundle cost only; they are not field data.
 * Each route is loaded cold (new context, empty cache). Results are printed as PERF lines.
 */
const ROUTES = ["/", "/explorer", "/intelligence", "/studio", "/studio/compare", "/system"];
const BUDGET = { lcpMs: 2500, cls: 0.1, jsKb: 900, apiRequests: 25 };

async function measure(page: Page, route: string) {
  await page.addInitScript(() => {
    const w = window as unknown as { __lcp: number; __cls: number };
    w.__lcp = 0; w.__cls = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => {
      for (const e of l.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!e.hadRecentInput) w.__cls += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto(route);
  await page.waitForLoadState("networkidle");
  await expect(page.locator(".rv-skeleton")).toHaveCount(0, { timeout: 15_000 });
  await page.waitForTimeout(300);
  return page.evaluate(() => {
    const w = window as unknown as { __lcp: number; __cls: number };
    const res = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    return {
      lcp: Math.round(w.__lcp),
      cls: Number(w.__cls.toFixed(3)),
      jsKb: Math.round(res.filter((r) => r.name.endsWith(".js")).reduce((a, r) => a + r.transferSize, 0) / 1024),
      api: res.filter((r) => r.name.includes("/api/revora/")).length,
      dcl: Math.round(nav.domContentLoadedEventEnd),
    };
  });
}

for (const route of ROUTES) {
  test(`budget: ${route}`, async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "desktop only");
    const m = await measure(page, route);
    console.log(`PERF ${route} lcp=${m.lcp}ms cls=${m.cls} js=${m.jsKb}KB api=${m.api} dcl=${m.dcl}ms`);
    expect(m.lcp).toBeLessThan(BUDGET.lcpMs);
    expect(m.cls).toBeLessThan(BUDGET.cls);
    expect(m.jsKb).toBeLessThan(BUDGET.jsKb);
    expect(m.api).toBeLessThan(BUDGET.apiRequests);
  });
}

test("switching graph modes and selecting entities stays responsive", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "desktop only");
  await page.goto("/explorer");
  await expect(page.locator(".react-flow__node").first()).toBeVisible();
  const timings: number[] = [];
  for (const mode of ["Explore", "Expert", "Simple", "Explore"]) {
    const t0 = Date.now();
    await page.getByRole("radiogroup", { name: "Graph detail" }).getByRole("radio", { name: mode }).click();
    await expect(page.getByRole("radiogroup", { name: "Graph detail" }).getByRole("radio", { name: mode })).toBeChecked();
    await page.locator(".react-flow__node").first().waitFor();
    timings.push(Date.now() - t0);
  }
  // Let the fit-to-view animation that follows a mode switch finish: Playwright waits for a moving
  // element to settle before clicking, which would time the animation rather than the selection.
  await expect
    .poll(async () => {
      const a = await page.locator(".react-flow__viewport").getAttribute("style");
      await page.waitForTimeout(150);
      return a === (await page.locator(".react-flow__viewport").getAttribute("style"));
    })
    .toBe(true);
  for (const id of ["Application:A-ATLAS", "Department:D-PAY", "CloudResource:R-K8S-01"]) {
    const t0 = Date.now();
    await page.locator(`.react-flow__node[data-id='${id}']`).click();
    await expect(page.locator("#inspector-heading")).toBeVisible();
    timings.push(Date.now() - t0);
  }
  console.log(`PERF interactions ms=${timings.join(",")}`);
  // generous: includes Playwright's own round trips
  expect(Math.max(...timings)).toBeLessThan(1000);
});
