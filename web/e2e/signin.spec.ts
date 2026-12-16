import { expect, test } from "@playwright/test";

import { FAKE_GOTRUE_PORT, SIGNIN_SITE } from "./helpers";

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

/** A session cookie in the format @supabase/ssr writes ("base64-" + base64url JSON). */
function sessionCookie(email: string) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const sub = "00000000-0000-4000-8000-00000000e2e0";
  const access = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, email, aud: "authenticated", role: "authenticated", exp, iat: exp - 3600, session_id: `s-${Date.now()}` })}.e2e`;
  const session = {
    access_token: access, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "e2e-refresh",
    user: { id: sub, aud: "authenticated", role: "authenticated", email, app_metadata: {}, user_metadata: {} },
  };
  // The storage key is sb-<first label of the Supabase host>-auth-token: 127.0.0.1 -> "127".
  return { name: "sb-127-auth-token", value: `base64-${b64(session)}`, url: SIGNIN_SITE, httpOnly: true, sameSite: "Lax" as const };
}

const authCookies = async (page: import("@playwright/test").Page) =>
  (await page.context().cookies(SIGNIN_SITE)).filter((c) => c.name.startsWith("sb-"));

test("signing out clears the session, revokes it and protects the account page again", async ({ page, request }, info) => {
  test.skip(info.project.name !== "desktop", "one browser is enough for the auth lifecycle");
  const before = await (await request.get(`http://127.0.0.1:${FAKE_GOTRUE_PORT}/__state`)).json();
  await page.context().addCookies([sessionCookie("e2e-admin@example.com")]);

  // Signed in: the protected account page renders for the session's user.
  await page.goto(`${SIGNIN_SITE}/account`);
  await expect(page.getByText("Signed in as e2e-admin@example.com", { exact: true })).toBeVisible();

  // Sign out with the real button.
  const res = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/auth/signout"));
  await page.getByRole("button", { name: "Sign out" }).click();
  const signout = await res;
  expect(signout.status()).toBe(303);
  expect(signout.headers()["location"]).toBe(`${SIGNIN_SITE}/`);
  await expect(page).toHaveURL(`${SIGNIN_SITE}/`);

  // The cookies are gone from the browser, and the server asked Auth to revoke the session.
  expect(await authCookies(page)).toEqual([]);
  const after = await (await request.get(`http://127.0.0.1:${FAKE_GOTRUE_PORT}/__state`)).json();
  expect(after.logouts).toBe(before.logouts + 1);

  // The protected page is protected again, including after a reload.
  await page.goto(`${SIGNIN_SITE}/account`);
  await expect(page).toHaveURL(/\/signin\?next=\/account$/);
  await page.reload();
  await expect(page).toHaveURL(/\/signin\?next=\/account$/);
});

test("a cross-site sign-out is refused visibly and leaves the session in place", async ({ page, request }, info) => {
  test.skip(info.project.name !== "desktop", "one browser is enough for the auth lifecycle");
  const cookie = sessionCookie("e2e-admin@example.com");
  const before = await (await request.get(`http://127.0.0.1:${FAKE_GOTRUE_PORT}/__state`)).json();
  const res = await request.post(`${SIGNIN_SITE}/auth/signout`, {
    headers: { origin: "https://evil.example", cookie: `${cookie.name}=${cookie.value}` }, maxRedirects: 0,
  });
  expect(res.status()).toBe(303);
  expect(res.headers()["location"]).toBe(`${SIGNIN_SITE}/account?error=signout_origin`);
  expect(res.headers()["set-cookie"] ?? "").not.toContain("sb-127-auth-token");
  const after = await (await request.get(`http://127.0.0.1:${FAKE_GOTRUE_PORT}/__state`)).json();
  expect(after.logouts).toBe(before.logouts);

  // The account page says so instead of pretending the sign-out worked.
  await page.context().addCookies([cookie]);
  await page.goto(`${SIGNIN_SITE}/account?error=signout_origin`);
  await expect(page.getByRole("alert").filter({ hasText: "Sign-out was refused" })).toBeVisible();
  await expect(page.getByText("Signed in as e2e-admin@example.com", { exact: true })).toBeVisible();
});
