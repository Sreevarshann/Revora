import { expect, type Page } from "@playwright/test";

export const EDITOR_URL = "http://127.0.0.1:3101";
/** Backend configured for Snowflake without credentials: every data call is DATA_SOURCE_NOT_CONFIGURED. */
export const OFFLINE_URL = "http://127.0.0.1:3102";

/** Wait until the Explorer has drawn the fixture graph. */
export async function openExplorer(page: Page, path = "/explorer") {
  await page.goto(path);
  await expect(page.locator(".react-flow__node").first()).toBeVisible();
}

/** Press Tab until the focused element matches, failing after `max` presses. */
export async function tabTo(page: Page, matches: (el: { name: string; role: string | null; tag: string }) => boolean, max = 80) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Tab");
    const el = await page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      return { name: (a?.getAttribute("aria-label") || a?.textContent || "").trim(), role: a?.getAttribute("role") ?? null, tag: a?.tagName ?? "" };
    });
    if (matches(el)) return el;
  }
  throw new Error("Focus never reached the expected element");
}

export const focused = (page: Page) => page.locator("*:focus");

/** The web stack with sign-in enabled (placeholder Supabase settings); see playwright.config.ts. */
export const SIGNIN_SITE = "http://127.0.0.1:3103";
/** The local stand-in for Supabase Auth behind SIGNIN_SITE (e2e/fake-gotrue.mjs). */
export const FAKE_GOTRUE_PORT = 8199;

/** A session cookie in the format @supabase/ssr writes ("base64-" + base64url JSON). */
export function sessionCookie(email: string) {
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

