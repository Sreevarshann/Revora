import { expect, test, type Page } from "@playwright/test";

/*
 * Live acceptance: every page on real Snowflake data, as an anonymous visitor. Values are the
 * verified synthetic dataset (docs/SNOWFLAKE_RECONCILIATION.md): 5 incidents, 4 unresolved,
 * 1 resolved, 2 critical, 1 high, 1 medium, 1 low, 2 unresolved critical.
 */
const EXPECTED = {
  total_incidents: 5, unresolved_incidents: 4, resolved_incidents: 1, critical_incidents: 2,
  high_incidents: 1, medium_incidents: 1, low_incidents: 1, unresolved_critical_incidents: 2,
};
const ROUTES = ["/", "/ontology", "/explorer", "/intelligence", "/bridge", "/semantic-views", "/studio", "/studio/compare", "/studio/roundtrip", "/studio/interop", "/snowflake", "/governance", "/system", "/signin"];
const LIVE_PANEL_ROUTES = ["/", "/ontology", "/explorer", "/intelligence", "/semantic-views", "/snowflake", "/governance", "/system"];

function watch(page: Page) {
  const problems: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") problems.push(`console: ${m.text()}`); });
  page.on("pageerror", (e) => problems.push(`exception: ${e.message}`));
  page.on("response", (r) => {
    const u = new URL(r.url());
    if (u.origin === new URL(page.url() || "http://x").origin && r.status() >= 500) problems.push(`http ${r.status()} ${u.pathname}`);
  });
  return problems;
}

/**
 * Load a route, backing off when the API's per-client rate limit answers 429. Sweeps reload many
 * pages back to back, faster than a person, and the limiter is a security control the tests must
 * not weaken. A page that is still rate-limited after the retries keeps its problems and fails.
 */
async function gotoWithinRateLimit(page: Page, route: string, problems: string[]) {
  for (let attempt = 1; ; attempt++) {
    const before = problems.length;
    let retryAfter = 0;
    const on429 = (r: { status(): number; headers(): Record<string, string> }) => {
      if (r.status() === 429) retryAfter = Math.max(retryAfter, Number(r.headers()["retry-after"] ?? 5));
    };
    page.on("response", on429);
    await page.goto(route);
    await expect(page.locator("h1")).toBeVisible();
    await page.waitForLoadState("networkidle");
    page.off("response", on429);
    if (!retryAfter || attempt === 4) return;
    problems.splice(before);
    await page.waitForTimeout(Math.min(retryAfter, 30) * 1000);
  }
}

const firstVisit = async (page: Page) => page.addInitScript(() => localStorage.setItem("revora.tour", "done"));

test.describe("API on live Snowflake", () => {
  test("health, readiness and the identity of an anonymous visitor", async ({ request }) => {
    const ready = await (await request.get("/api/revora/health/ready")).json();
    expect(ready.status).toBe("ok");
    expect(ready.data_source).toBe("snowflake");
    // Readiness is unauthenticated, so production hides the account details; elsewhere it names the role.
    if (ready.snowflake === null) expect((await (await request.get("/api/revora/health")).json()).status).toBe("ok");
    else expect(ready.snowflake.role).toBe("REVORA_API_READER");
    const who = await (await request.get("/api/revora/api/v1/system/whoami")).json();
    expect(who).toMatchObject({ method: "anonymous", roles: ["viewer"], auth_mode: "oidc" });
  });

  test("governed metrics: CORE SQL and the native Semantic View agree on the verified values", async ({ request }) => {
    const core = await (await request.get("/api/revora/api/v1/incidents/summary")).json();
    expect(core.metrics).toEqual(EXPECTED);
    expect(core.provenance.source).toBe("snowflake");
    const native = await (await request.get("/api/revora/api/v1/incidents/summary/native")).json();
    expect(native.metrics).toEqual(EXPECTED);
    expect(native.semantic_view).toContain("SERVICE_HEALTH_V2");
    expect(native.query_id).toMatch(/^[0-9a-f-]{20,}$/);
  });

  test("semantic views in Snowflake include SERVICE_HEALTH_V2", async ({ request }) => {
    const res = await request.get("/api/revora/api/v1/semantic/views");
    expect(res.status()).toBe(200);
    expect(JSON.stringify(await res.json())).toContain("SERVICE_HEALTH_V2");
  });

  test("ontology reasoning returns asserted and inferred facts with explanations", async ({ request }) => {
    const inf = await (await request.get("/api/revora/api/v1/ontology/inferences?limit=200")).json();
    expect(JSON.stringify(inf).length).toBeGreaterThan(500);
    expect(JSON.stringify(inf)).toMatch(/cax-sco|prp-inv/);
  });

  test("live incident labels come from INCIDENT_TITLE, not the id", async ({ request }) => {
    const g = await (await request.get("/api/revora/api/v1/graph")).json();
    const incidents = g.nodes.filter((n: { class_name: string }) => n.class_name === "Incident");
    expect(incidents.length).toBeGreaterThan(0);
    for (const n of incidents) expect(n.label, n.id).not.toBe(n.entity_id);
  });

  test("the live R2RML mapping names only verified Snowflake columns and conforms", async ({ request }) => {
    const b = await (await request.get("/api/revora/api/v1/ontology/bridge")).json();
    expect(b.mapping_source).toBe("ontology/mappings.r2rml.ttl");
    expect(b.conforms).toBe(true);
    expect(b.columns.candidate + b.columns.unknown).toBe(0);
    expect(b.columns.verified).toBeGreaterThan(0);
  });

  test("the ontology declares object and datatype properties; the live graph passes SHACL", async ({ request }) => {
    const o = await (await request.get("/api/revora/api/v1/ontology")).json();
    expect(o.properties.length).toBeGreaterThan(0);
    expect(o.datatype_properties.map((a: { name: string }) => a.name).sort()).toEqual(["entityId", "openedAt", "severity", "status"]);
    const shacl = await (await request.get("/api/revora/api/v1/ontology/shacl")).json();
    expect(shacl.conforms).toBe(true);
  });

  test("security: headers, a closed proxy, no API docs, a bad token is refused", async ({ request }) => {
    const page = await request.get("/");
    const h = page.headers();
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBe("same-origin");
    expect(h["x-powered-by"]).toBeUndefined();
    for (const bad of ["/api/revora/docs", "/api/revora/openapi.json", "/api/revora/api/v1/..%2F..%2Fdocs"]) {
      expect((await request.get(bad)).status(), bad).toBe(404);
    }
    // An expensive, analyst-only call is refused for an anonymous visitor.
    const cmp = await request.post("/api/revora/api/v1/semantic/compare", { data: {} });
    expect([401, 403, 422]).toContain(cmp.status());
  });
});

test.describe("every page, as a first-time and a returning visitor", () => {
  for (const route of ROUTES) {
    test(`${route} renders live content without errors`, async ({ page }) => {
      await firstVisit(page);
      const problems = watch(page);
      await page.goto(route);
      await expect(page.locator("h1")).toBeVisible();
      // The header reports the backend's live Snowflake connection on every page. Pages that read
      // governed data also label each panel "Live · Snowflake"; the Studio and Bridge pages show
      // model files and captured evidence, so they carry only the header status.
      await expect(page.getByRole("status", { name: /^Live · Snowflake/ })).toBeVisible();
      if (LIVE_PANEL_ROUTES.includes(route)) await expect(page.getByText("Live · Snowflake").first()).toBeVisible();
      await page.waitForLoadState("networkidle");
      expect(problems).toEqual([]);
    });
  }
});

test("Overview: live posture in plain language", async ({ page }) => {
  await firstVisit(page);
  await page.goto("/");
  await expect(page.getByText(/4 incidents are open/)).toBeVisible();
  await expect(page.getByText(/2 critical/).first()).toBeVisible();
});

test("Explore: the relationship map, a selection, inferred links and the legend", async ({ page }) => {
  await firstVisit(page);
  const problems = watch(page);
  await page.goto("/explorer");
  const nodes = page.locator(".react-flow__node-entity");
  await expect(nodes.first()).toBeVisible();
  expect(await nodes.count()).toBeGreaterThanOrEqual(15);
  await nodes.filter({ hasText: "Helio Support" }).first().click();
  await expect(page.locator("#inspector-heading")).toHaveText(/Helio Support/);
  await page.keyboard.press("Escape");
  await page.getByRole("switch", { name: /Show inferred/ }).or(page.getByRole("button", { name: /Show inferred/ })).first().click();
  await expect(page.locator(".rv-edge-inferred").first()).toBeAttached({ timeout: 90_000 });
  await expect(page.getByText(/inferred/).first()).toBeVisible();
  expect(problems).toEqual([]);
});

test("Investigate: the most severe open incident's impact, with a reason and evidence", async ({ page }) => {
  await firstVisit(page);
  const problems = watch(page);
  await page.goto("/intelligence?entity=Incident%3AINC002");
  const impact = page.locator("[data-tour=impact]");
  await expect(impact).toContainText("Orion Identity");
  await impact.getByRole("button", { name: /^Platform Engineering/ }).first().click();
  await expect(impact).toContainText(/Platform Engineering is affected because/);
  await expect(impact).toContainText("ENTITY_RELATIONSHIPS");
  expect(problems).toEqual([]);
});

test("Semantic Studio: models, round-trip evidence and native views", async ({ page }) => {
  await firstVisit(page);
  await page.goto("/studio/roundtrip");
  await expect(page.getByText("11/11")).toBeVisible();
  await expect(page.getByText(/Nothing was lost/)).toBeVisible();
  await page.goto("/semantic-views");
  await expect(page.getByText("SERVICE_HEALTH_V2", { exact: true })).toBeVisible();
  await page.goto("/studio");
  await expect(page.getByRole("tab", { name: "Definition" })).toBeVisible({ timeout: 60_000 });
});

test("Governance: all eight governed metrics reconcile", async ({ page }) => {
  await firstVisit(page);
  await page.goto("/governance");
  await expect(page.getByRole("navigation", { name: "Verdicts" }).getByText("All 8 governed metrics agree")).toBeVisible();
});

test("an anonymous visitor asked to compare models is invited to sign in", async ({ page }) => {
  await firstVisit(page);
  await page.goto("/studio/compare");
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("Sign in to do this");
});

test("guided tour: a first-time visitor can walk all seven steps", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start tour" }).click();
  const coach = page.getByRole("dialog", { name: /./ }).filter({ hasText: "Guided tour" });
  for (const stage of ["Discover", "Model", "Investigate", "Define", "Govern", "Done"]) {
    await coach.getByRole("button", { name: /^(Start|Next)/ }).click();
    await expect(coach).toContainText(stage === "Done" ? "You’re ready to explore" : stage, { timeout: 60_000 });
  }
  await coach.getByRole("button", { name: /^Finish/ }).click();
  await expect(coach).toBeHidden();
});

for (const [name, viewport] of [["phone", { width: 390, height: 844 }], ["tablet", { width: 768, height: 1024 }]] as const) {
  test(`${name}: every page fits without horizontal overflow, light and dark`, async ({ page }) => {
    test.setTimeout(600_000); // room for rate-limit back-off across 2 themes × every route
    await firstVisit(page);
    await page.setViewportSize(viewport);
    const problems = watch(page);
    for (const theme of ["light", "dark"]) {
      await page.addInitScript((t) => localStorage.setItem("revora-theme", t), theme);
      for (const route of ROUTES) {
        await gotoWithinRateLimit(page, route, problems);
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `${route} ${theme}`).toBeLessThanOrEqual(0);
      }
    }
    expect(problems).toEqual([]);
  });
}
