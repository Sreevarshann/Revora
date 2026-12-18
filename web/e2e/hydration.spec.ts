import { expect, test, type Page } from "@playwright/test";

import { SIGNIN_SITE, sessionCookie } from "./helpers";

/*
 * Hydration audit. Server HTML and the client's first render must match on every page, for a
 * signed-out visitor and for a signed-in one, including when client-only state differs from the
 * server's defaults: a saved graph mode, the Expert level and a Mac (whose shortcut label the
 * server cannot know). Any React hydration error, other console error or uncaught exception fails.
 */
const ROUTES = ["/", "/ontology", "/explorer", "/intelligence", "/bridge", "/semantic-views", "/studio", "/studio/compare", "/studio/roundtrip", "/studio/interop", "/snowflake", "/governance", "/system", "/signin"];

function watch(page: Page) {
  const problems: string[] = [];
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    // Designed behaviour on fixture data: Semantic Views answer 503 DATA_SOURCE_NOT_CONFIGURED.
    if (/status of 503/.test(t) && m.location().url.includes("/semantic/views")) return;
    problems.push(`console: ${t}`);
  });
  page.on("pageerror", (e) => problems.push(`exception: ${e.message}`));
  return problems;
}

async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
}

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "hydration does not depend on the viewport");
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "platform", { get: () => "MacIntel" });
    localStorage.setItem("revora.experience", "expert");
    localStorage.setItem("revora.explorer.mode", "explore");
  });
});

for (const route of ROUTES) {
  test(`hard load ${route} hydrates without errors (Mac, Expert, saved graph mode)`, async ({ page }) => {
    const problems = watch(page);
    await page.goto(route);
    await settle(page);
    await page.reload();
    await settle(page);
    expect(problems).toEqual([]);
  });
}

test("the signed-in account page hydrates without errors, on hard loads and client navigation", async ({ page }) => {
  await page.context().addCookies([sessionCookie("e2e-admin@example.com")]);
  const problems = watch(page);
  for (let i = 0; i < 3; i++) {
    await page.goto(`${SIGNIN_SITE}/account`);
    await expect(page.getByText("Signed in as e2e-admin@example.com", { exact: true })).toBeVisible();
    await settle(page);
  }
  // Client-side navigation away and back: the cached identity shows at once, still no errors.
  await page.goto(`${SIGNIN_SITE}/`);
  await settle(page);
  // (This stack's backend uses development auth, which hides the header's Account link.)
  await page.evaluate(() => (window as unknown as { next: { router: { push: (href: string) => void } } }).next.router.push("/account"));
  await expect(page).toHaveURL(`${SIGNIN_SITE}/account`);
  await settle(page);
  expect(problems).toEqual([]);
});

test("the shortcut hint shows the visitor's platform after hydration", async ({ page }) => {
  await page.goto("/");
  await settle(page);
  await expect(page.getByRole("complementary", { name: "Workspace" }).locator("kbd").first()).toHaveText("⌘K");
});
