import { expect, test } from "@playwright/test";

import { SIGNIN_SITE } from "./helpers";

/**
 * The sign-in form's CSRF check compares the request's Origin with REVORA_SITE_URL. Under
 * `Referrer-Policy: no-referrer` browsers send `Origin: null` on same-origin form POSTs, so
 * every genuine sign-in was refused as "submitted from another site". This submits the real
 * form in a real browser: it must get past the origin check. The address is invalid, so the
 * request stops at validation and never reaches Supabase.
 */
test("the sign-in form submitted from this site passes the origin check", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "one browser is enough for a header contract");
  await page.goto(`${SIGNIN_SITE}/signin`);
  const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/auth/signin"));
  await page.getByRole("textbox", { name: "Work email" }).fill("a@b");
  await page.getByRole("button", { name: /send|sign in|email me/i }).click();
  const req = await sent;
  expect(await req.headerValue("origin")).toBe(SIGNIN_SITE);
  await expect(page).toHaveURL(/\/signin\?error=email$/);
  await expect(page).not.toHaveURL(/error=origin/);
});

test("a cross-site form post is still refused", async ({ request }, info) => {
  test.skip(info.project.name !== "desktop", "one browser is enough for a header contract");
  for (const origin of ["https://evil.example", "null"]) {
    const res = await request.post(`${SIGNIN_SITE}/auth/signin`, {
      headers: { origin }, form: { email: "someone@example.com" }, maxRedirects: 0,
    });
    expect(res.status()).toBe(303);
    expect(res.headers()["location"]).toMatch(/\/signin\?error=origin$/);
  }
});
