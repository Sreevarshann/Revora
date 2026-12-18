import { expect, test } from "@playwright/test";

import { EDITOR_URL, OFFLINE_URL, openExplorer } from "./helpers";

/*
 * Mission 4 user journeys A–J. FIXTURE data only: these show the product's features work
 * together; they say nothing about a live Snowflake account. Journey G uses a backend set to
 * Snowflake with no credentials, which is the real "not configured" path (nothing is contacted).
 * Keyboard (I) and phone (H) have dedicated specs too: keyboard.spec.ts, phone.spec.ts.
 */
const phone = (name: string) => name === "phone";

test("A. a first-time visitor understands what this is and that the data is synthetic", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Connected data\.\s*Trusted meaning\./);
  await expect(page.getByText("Enterprise Ontology & Semantic Intelligence")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Fixture data" }).first()).toBeVisible();
  await expect(page.getByText("Fixture data · not Snowflake").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Right now" })).toBeVisible();
  await expect(page.getByText(/4 incidents are open, 2 critical\./)).toBeVisible();
  // the hero diagram is the real pipeline; on fixture data the verification stage is labelled live-only
  const flow = page.getByRole("list", { name: "How a metric becomes trusted" });
  await expect(flow.getByRole("link")).toHaveCount(5);
  await expect(flow.getByText("live only")).toBeVisible();
  await expect(page.getByRole("link", { name: /Explore relationships/ })).toHaveAttribute("href", "/explorer");
});

test("B. find an application by name and open it", async ({ page }, info) => {
  await page.goto("/");
  if (phone(info.project.name)) {
    await page.getByRole("button", { name: /search/i }).first().click();
  } else {
    await page.locator("body").press("Control+k");
  }
  await page.keyboard.type("Atlas");
  await expect(page.getByRole("dialog").getByText("Atlas Billing").first()).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/explorer\?entity=Application%3AA-ATLAS/);
  await expect(page.getByRole("heading", { name: "Atlas Billing", level: 2 })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Inspector" }).getByText(/is an application owned by Payments/)).toBeVisible();
});

test("C. investigate an incident from the overview to its evidence", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /INC-1001/ }).first().click();
  await expect(page).toHaveURL(/\/intelligence\?entity=Incident%3AINC-1001/);
  await expect(page.getByRole("heading", { name: /INC-1001|Card authorisations timing out/, level: 2 })).toBeVisible();
  // the impact diagram reaches the affected application, and the evidence names its sources
  await expect(page.locator("[data-tour=impact]")).toContainText("Atlas Billing");
  const incidentEvidence = page.getByRole("complementary", { name: "Evidence" });
  await expect(incidentEvidence).toContainText("SERVICE_HEALTH_V2");
  await expect(incidentEvidence).toContainText(/ENTITY_RELATIONSHIPS|INCIDENTS/);

  // the same answer is reachable from the relationship map's inspector
  await page.goto("/explorer?entity=Application%3AA-ATLAS");
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.getByRole("button", { name: "Is anything wrong right now?" }).click();
  await expect(inspector.getByText(/^Yes: Card authorisations timing out \(critical, investigating\)\.$/)).toBeVisible();
  await inspector.getByRole("link", { name: /Full explanation with evidence/ }).click();
  await expect(page).toHaveURL(/\/intelligence\?entity=Application%3AA-ATLAS/);
  await expect(page.getByRole("heading", { name: "Atlas Billing", level: 2 })).toBeVisible();
  const evidence = page.getByRole("complementary", { name: "Evidence" });
  await expect(evidence).toContainText("SERVICE_HEALTH_V2");
  await expect(evidence).toContainText(/ENTITY_RELATIONSHIPS|INCIDENTS/);
});

test("D. explore the ontology: modes, class filter and a dependency path", async ({ page }, info) => {
  test.skip(phone(info.project.name), "diagram path-finding is a desktop journey; phones use the outline (phone.spec.ts)");
  await openExplorer(page);
  await page.getByRole("radio", { name: "Explore" }).click();
  await expect(page.locator(".react-flow__node[data-id^='Incident:']")).toHaveCount(6);
  await page.getByRole("radio", { name: "Simple" }).click();
  await expect(page.locator(".react-flow__node[data-id^='Incident:']")).toHaveCount(0);
  await expect(page.getByText("Organisation", { exact: true })).toBeVisible();
  await page.locator(".react-flow__node[data-id='Application:A-BEACON']").click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.getByLabel(/Find a path from Beacon Portal to/).fill("Payments");
  await page.getByRole("option", { name: /Payments/ }).first().click();
  const path = page.getByRole("heading", { name: "Dependency path" }).locator("..").locator("..");
  await expect(path.getByRole("listitem").first()).toBeVisible();
  await expect(path).toContainText("Payments");
  await expect(page.locator(".react-flow__edge.rv-edge-path").first()).toBeAttached();
});

test("E. inspect an Ossie model: contains, valid, YAML", async ({ page }) => {
  await page.goto("/studio");
  await expect(page.getByText(/describes 2 datasets with 9 fields, joined by 1 relationship, and defines 4 metrics/)).toBeVisible();
  // The library also lists Snowflake's export of the promoted view; open the Git model.
  await page.locator("button[title*='semantic/service_health_v2.ossie.yaml']").click();
  await expect(page.getByLabel("Model at a glance")).toContainText("8 metrics");
  await expect(page.getByLabel("Model at a glance")).toContainText("Valid");
  await page.getByRole("tab", { name: "Validation" }).click();
  await expect(page.getByText(/passes the pinned 0\.1\.1 schema/)).toBeVisible();
  await page.getByRole("tab", { name: "YAML" }).click();
  await expect(page.getByRole("region", { name: "Model YAML" })).toContainText("SERVICE_HEALTH_V2");
});

test("F. compare two models and read the summary", async ({ page }) => {
  await page.goto("/studio/compare");
  await page.getByLabel("B (candidate)").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  const s = page.getByRole("region", { name: "Change summary" });
  await expect(s).toContainText("5 metrics");
  await expect(s.locator("p.tnum")).toHaveText(["5", "4", "10", "0"]);
  await expect(page.getByText("Not metric-equivalent (validator)")).toBeVisible();
  // the same model on both sides is a no-op
  await page.getByLabel("B (candidate)").selectOption({ index: 0 });
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(page.getByText("Byte-identical")).toBeVisible();
});

test("G. unavailable data is reported, never replaced with fixture data", async ({ page }) => {
  await page.goto(`${OFFLINE_URL}/`);
  await expect(page.getByRole("status").filter({ hasText: /Data source unavailable/ }).first()).toBeVisible();
  await expect(page.getByText("Fixture data")).toHaveCount(0);
  await expect(page.getByText("Snowflake isn't configured for this backend").first()).toBeVisible();
  // the ontology and semantic models come from Git and keep working
  await expect(page.getByText("Business Entity").first()).toBeVisible();
  await page.goto(`${OFFLINE_URL}/explorer`);
  await expect(page.getByText("Snowflake isn't configured for this backend")).toBeVisible();
  await expect(page.locator(".react-flow__node")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Retry|Try again/ })).toBeVisible();
  await page.goto(`${OFFLINE_URL}/studio`);
  await expect(page.getByRole("tab", { name: "Definition" })).toBeVisible();
});

test("G. a failed request can be retried in place", async ({ page }) => {
  let fail = true;
  await page.route("**/api/revora/api/v1/graph?**", (route) =>
    fail ? route.fulfill({ status: 502, json: { error: { code: "BACKEND_UNREACHABLE", message: "simulated" } } }) : route.continue());
  await page.goto("/explorer");
  await expect(page.getByText("The Revora backend isn't running")).toBeVisible();
  fail = false;
  await page.getByRole("button", { name: /Retry|Try again/ }).first().click();
  await expect(page.locator(".react-flow__node, nav[aria-label='Organisation hierarchy']").first()).toBeVisible();
});

test("H. a phone user reaches an application's details through the menu", async ({ page }, info) => {
  test.skip(!phone(info.project.name), "phone project only");
  await page.goto("/");
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("dialog", { name: "Navigation" }).getByRole("link", { name: "Relationships" }).click();
  const outline = page.getByRole("navigation", { name: "Organisation hierarchy" });
  await outline.getByRole("button", { name: /^Application Atlas Billing/ }).click();
  await expect(page.getByRole("heading", { name: "Atlas Billing", level: 2 })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Inspector" }).getByText(/is an application owned by Payments/)).toBeVisible();
});

test("J. security boundaries hold from the browser's side", async ({ page, request }) => {
  const res = await page.goto("/");
  const h = res!.headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["content-security-policy"]).not.toContain("unsafe-eval");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-content-type-options"]).toBe("nosniff");
  // same-origin: no referrer leaves the site, and same-site form POSTs keep a real Origin
  expect(h["referrer-policy"]).toBe("same-origin");
  expect(h["x-powered-by"]).toBeUndefined();
  // the proxy forwards only known backend prefixes
  for (const bad of ["/api/revora/docs", "/api/revora/openapi.json", "/api/revora/api/v1/..%2F..%2Fdocs", "/api/revora/api/v1/%2e%2e/health"]) {
    const r = await request.get(bad);
    expect(r.status(), bad).toBeGreaterThanOrEqual(400);
    expect(r.status(), bad).toBeLessThan(500);
  }
  // role checks are the server's: an analyst cannot write proposals or read admin metrics
  const write = await request.post("/api/revora/api/v1/semantic/proposals", { data: { base_id: "git:semantic/service_health_v2.ossie.yaml", yaml: "x: 1", message: "" } });
  expect(write.status()).toBe(403);
  expect((await request.get("/api/revora/api/v1/system/metrics")).status()).toBe(403);
  // an editor still cannot reach administrator endpoints
  expect((await request.get(`${EDITOR_URL}/api/revora/api/v1/system/metrics`)).status()).toBe(403);
  // untrusted YAML with aliases (a billion-laughs shape) is refused before parsing
  const bomb = "a: &a [1,1,1,1,1,1,1,1,1]\nb: &b [*a,*a,*a,*a,*a,*a,*a,*a,*a]\nc: [*b,*b,*b,*b,*b,*b,*b,*b,*b]\n";
  const v = await request.post("/api/revora/api/v1/semantic/validate", { data: { yaml: bomb } });
  expect(v.status()).toBe(400);
  expect((await v.json()).error.message).toContain("anchors and aliases are not accepted");
});

test("consistency: overview, explorer alerts, intelligence and the API agree on open incidents", async ({ page, request }, info) => {
  test.skip(phone(info.project.name), "desktop only");
  const summary = await (await request.get("/api/revora/api/v1/incidents/summary")).json();
  const list = await (await request.get("/api/revora/api/v1/incidents")).json();
  const open = list.incidents.filter((i: { unresolved: boolean }) => i.unresolved);
  expect(open.length).toBe(summary.metrics.unresolved_incidents);

  await page.goto("/");
  await expect(page.getByText(new RegExp(`${summary.metrics.unresolved_incidents} incidents are open, ${summary.metrics.unresolved_critical_incidents} critical`))).toBeVisible();
  await expect(page.locator("section[aria-labelledby=right-now] li")).toHaveCount(open.length);

  await openExplorer(page);
  await page.getByRole("button", { name: "Show as list" }).click();
  const cells = await page.locator("tbody tr td:nth-child(4)").allInnerTexts();
  const total = cells.reduce((a, t) => a + (Number(t.match(/^(\d+) open/)?.[1]) || 0), 0);
  const crit = cells.reduce((a, t) => a + (Number(t.match(/(\d+) critical/)?.[1]) || 0), 0);
  expect(total).toBe(summary.metrics.unresolved_incidents);
  expect(crit).toBe(summary.metrics.unresolved_critical_incidents);

  // per application, the alert equals the intelligence page's unresolved count
  const byApp = new Map<string, number>();
  for (const i of open) byApp.set(i.application_id, (byApp.get(i.application_id) ?? 0) + 1);
  for (const [app, n] of byApp) {
    const h = await (await request.get(`/api/revora/api/v1/intelligence/applications/Application%3A${app}/health`)).json();
    expect(h.metrics.unresolved_incidents, app).toBe(n);
  }
});
