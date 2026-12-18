import { expect, test } from "@playwright/test";

import { EDITOR_URL } from "./helpers";

/*
 * Ossie proposal workflow, end to end, on the FIXTURE stacks. The editor stack runs with the
 * development role semantic_model_editor; the analyst stack with the default analyst role.
 * Proposals live in backend process memory, so each test uses a unique marker.
 */
const MODEL = "git:semantic/service_health_v2.ossie.yaml";
const studio = (base: string) => `${base}/studio?model=${encodeURIComponent(MODEL)}`;

test("an editor proposes a version, sees it under Changes with a correct summary, and exports the exact YAML", async ({ page, request }) => {
  const marker = `e2e-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  await page.goto(studio(EDITOR_URL));
  await page.getByRole("tab", { name: "Propose a change" }).click();
  const editor = page.getByLabel("Ossie YAML");
  const original = await editor.inputValue();
  expect(original).toContain("Number of incidents.");
  const edited = original.replace("Number of incidents.", `Number of incidents (${marker}).`);
  await editor.fill(edited);

  // validation first: it saves nothing
  await page.getByRole("button", { name: "Check" }).click();
  await expect(page.getByText(/^valid/).first()).toBeVisible();

  await page.getByLabel("Why this change?").fill(`Clarify total_incidents ${marker}`);
  // The request carries the hash of the text the editor started from (409 BASE_CHANGED otherwise).
  const model = await (await request.get(`${EDITOR_URL}/api/revora/api/v1/semantic/models/${encodeURIComponent(MODEL)}`)).json();
  const posted = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/api/v1/semantic/proposals"));
  await page.getByRole("button", { name: "Propose this version" }).click();
  expect((await posted).postDataJSON()).toMatchObject({ base_id: MODEL, base_sha256: model.sha256 });
  const stored = page.getByText(/Stored as prop_[0-9a-f]{16}/);
  await expect(stored).toBeVisible();
  const id = (await stored.innerText()).match(/prop_[0-9a-f]{16}/)![0];

  // submitting the same text again is idempotent, not a duplicate
  await page.getByRole("button", { name: "Propose this version" }).click();
  await expect(page.getByText(new RegExp(`Already proposed as ${id}`))).toBeVisible();

  // the glance card and the Changes tab both see it
  await page.getByRole("tab", { name: "Changes" }).click();
  const row = page.getByRole("button", { name: new RegExp(`Clarify total_incidents ${marker}`) });
  await expect(row).toBeVisible();
  await row.click();
  const summary = page.getByRole("region", { name: "Change summary" });
  await expect(summary).toContainText("Modified");
  // exactly one object changed (the metric's description); nothing added or removed
  await expect(summary.locator("p.tnum").nth(0)).toHaveText("0");
  await expect(summary.locator("p.tnum").nth(1)).toHaveText("0");
  await expect(summary.locator("p.tnum").nth(2)).toHaveText("1");
  await expect(summary).toContainText("1 metric");
  await expect(page.getByText(/total_incidents: description changed/)).toBeVisible();

  // Follow the link's real href (an earlier version asserted a dead path, then fetched a different
  // URL). The download must be byte-identical YAML with its filename and digest intact.
  const link = page.getByRole("link", { name: "Download this version (YAML)" });
  const href = await link.getAttribute("href");
  expect(href).toBe(`/api/revora/api/v1/semantic/proposals/${id}/export`);
  const res = await request.get(`${EDITOR_URL}${href}`);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("application/yaml");
  expect(res.headers()["content-disposition"]).toMatch(/^attachment; filename=".+\.yaml"$/);
  expect(res.headers()["x-content-sha256"]).toMatch(/^[0-9a-f]{64}$/);
  expect(await res.text()).toBe(edited);
  const download = page.waitForEvent("download");
  await link.click();
  expect((await download).suggestedFilename()).toMatch(/\.yaml$/);
});

test("an invalid edit is refused and nothing is stored", async ({ page, request }) => {
  // Other tests write proposals to the same backend in parallel, so look for this test's own marker.
  const marker = `broken-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  await page.goto(studio(EDITOR_URL));
  await page.getByRole("tab", { name: "Propose a change" }).click();
  await page.getByLabel("Ossie YAML").fill("semantic_model:\n  - name: BROKEN\n    datasets: not-a-list\n");
  await page.getByLabel("Why this change?").fill(marker);
  await page.getByRole("button", { name: "Propose this version" }).click();
  await expect(page.getByRole("tabpanel").getByRole("alert")).toContainText(/does not validate|PROPOSAL_INVALID/i);
  const after = await (await request.get(`${EDITOR_URL}/api/revora/api/v1/semantic/proposals?model=${encodeURIComponent(MODEL)}`)).json();
  expect(after.proposals.some((p: { message: string }) => p.message === marker)).toBe(false);
});

test("an analyst is refused with the required role named, and nothing is stored", async ({ page }) => {
  await page.goto(studio(""));
  await page.getByRole("tab", { name: "Propose a change" }).click();
  const editor = page.getByLabel("Ossie YAML");
  await editor.fill((await editor.inputValue()).replace("Number of incidents.", "Analyst edit."));
  await page.getByRole("button", { name: "Propose this version" }).click();
  const alert = page.getByRole("tabpanel").getByRole("alert");
  await expect(alert).toContainText("Your role doesn't allow this");
  await expect(alert).toContainText("semantic model editor");
  await expect(page.getByText(/Stored as prop_/)).toHaveCount(0);
});
