/**
 * Captures the README and demo-guide screenshots from the running local stack (live Snowflake).
 * Skipped unless REVORA_SCREENSHOTS=1, so `make acceptance` never rewrites them:
 *   REVORA_SCREENSHOTS=1 npx playwright test -c playwright.acceptance.config.ts screenshots
 */
import { expect, test, type Page } from "@playwright/test";

const OUT = "../docs/screenshots/app";

test.skip(process.env.REVORA_SCREENSHOTS !== "1", "set REVORA_SCREENSHOTS=1 to capture screenshots");

async function prepare(page: Page, theme: "light" | "dark", mode: "guided" | "expert" = "guided") {
  await page.addInitScript(
    ([t, m]) => {
      localStorage.setItem("revora.tour", "done");
      localStorage.setItem("revora-theme", t);
      localStorage.setItem("revora.experience", m);
    },
    [theme, mode],
  );
}

async function shot(page: Page, name: string, opts: { scrollTo?: string; click?: string; wait?: string } = {}) {
  // The local stack runs `next dev`; hide its dev-tools badge, which is not part of the product.
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  if (opts.click) await page.locator(opts.click).first().click();
  if (opts.wait) await expect(page.getByText(opts.wait).first()).toBeVisible({ timeout: 60_000 });
  // Wait for live data to arrive: no pending requests and no loading placeholders left.
  await page.waitForLoadState("networkidle");
  await expect(page.locator("main .rv-skeleton")).toHaveCount(0, { timeout: 30_000 }).catch(() => undefined);
  if (opts.scrollTo) await page.locator(opts.scrollTo).first().evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.waitForTimeout(1500); // let entrance animations settle
  await page.screenshot({ path: `${OUT}/${name}.jpg`, type: "jpeg", quality: 82 });
}

const PAGES: { name: string; path: string; wait: string; scrollTo?: string; click?: string; theme?: "light" | "dark"; mode?: "guided" | "expert" }[] = [
  { name: "01-overview", path: "/", wait: "Trusted meaning." },
  { name: "02-ontology-lab-taxonomy", path: "/ontology", wait: "Including every subclass", scrollTo: "#taxonomy" },
  { name: "03-ontology-lab-reasoning", path: "/ontology", wait: "Inferred · derived by the rules", scrollTo: "#reasoning" },
  { name: "04-ontology-lab-shacl", path: "/ontology", wait: "Does not conform", scrollTo: "#shacl", click: "button:has-text('An application loses its owner')" },
  { name: "05-explorer", path: "/explorer", wait: "Helio Support" },
  { name: "06-impact", path: "/intelligence?entity=Incident%3AINC002", wait: "Orion Identity" },
  { name: "07-ossie-studio", path: "/studio", wait: "SERVICE_HEALTH_V2" },
  { name: "08-ossie-interop", path: "/studio/interop", wait: "5 / 4 / 2 / 3", click: "[role=radio]:has-text('Model-level')" },
  { name: "09-snowflake-journey", path: "/snowflake", wait: "identical to the Ossie definition", click: "button:has-text('Native Snowflake Semantic View')" },
  { name: "10-trust-centre", path: "/governance", wait: "All 8 governed metrics agree" },
  { name: "11-ontology-lab-dark-expert", path: "/ontology", wait: "Including every subclass", scrollTo: "#triples", theme: "dark", mode: "expert" },
];

for (const p of PAGES) {
  test(`screenshot ${p.name}`, async ({ page }) => {
    await prepare(page, p.theme ?? "light", p.mode);
    await page.goto(p.path);
    await shot(page, p.name, { wait: p.wait, scrollTo: p.scrollTo, click: p.click });
  });
}

test("screenshot 12-phone-overview", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await prepare(page, "light");
  await page.goto("/");
  await shot(page, "12-phone-overview", { wait: "Trusted meaning." });
});
