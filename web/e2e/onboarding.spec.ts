import { expect, test } from "@playwright/test";

/*
 * First-visit experience and the Guided/Expert switch, on FIXTURE data. A fresh browser
 * context (no stored state) is a first-time visitor.
 */
test.describe("first-time visitor", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("is invited to an optional tour that walks through the stages on a real incident", async ({ page }) => {
    await page.goto("/");
    const invite = page.getByRole("complementary", { name: "Guided tour invitation" });
    await expect(invite).toBeVisible();
    // the invitation never blocks the page
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await invite.getByRole("button", { name: "Start tour" }).click();

    const tour = page.getByRole("dialog", { name: /Revora shows how enterprise data gets one shared meaning/ });
    await expect(tour).toBeVisible();
    await expect(tour.getByRole("list", { name: "Step 1 of 7" })).toBeAttached();
    await tour.getByRole("button", { name: /Start/ }).click();
    await expect(page.getByRole("dialog", { name: "One live dataset, three technologies" })).toBeVisible();
    await page.getByRole("button", { name: /^Next\b/ }).click();
    await expect(page).toHaveURL(/\/ontology$/);
    await page.getByRole("button", { name: /^Next\b/ }).click();
    await expect(page).toHaveURL(/\/intelligence\?entity=Incident%3A/);
    await expect(page.getByRole("dialog", { name: /What does .+ affect\?/ })).toBeVisible();
    await page.getByRole("button", { name: /Previous/ }).click();
    await expect(page.getByRole("dialog", { name: "How is the business modelled?" })).toBeVisible();

    await page.getByRole("button", { name: "Skip tour" }).click();
    await expect(page.getByRole("dialog", { name: "How is the business modelled?" })).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("complementary", { name: "Guided tour invitation" })).toHaveCount(0);
  });
});

test("the experience level switches every page between plain and technical wording, and persists", async ({ page }, info) => {
  test.skip(info.project.name === "phone", "the switch lives in the navigation drawer on phones");
  await page.goto("/explorer");
  await expect(page.getByRole("heading", { level: 1, name: "Relationships" })).toBeVisible();
  // the "why" is one click away rather than always on screen
  await page.getByRole("button", { name: "About this view" }).click();
  await expect(page.getByRole("note")).toBeVisible();
  await page.getByRole("radiogroup", { name: "Experience level" }).getByRole("radio", { name: /Expert/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ontology explorer" })).toBeVisible();
  await page.goto("/studio");
  await expect(page.getByRole("heading", { level: 1, name: "Apache Ossie models" })).toBeVisible();
  await page.getByRole("radiogroup", { name: "Experience level" }).getByRole("radio", { name: /Guided/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Models" })).toBeVisible();
});
