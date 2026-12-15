/**
 * Server-only Supabase Auth settings. Revora's browser code never talks to Supabase: sign-in,
 * the callback, sign-out and session refresh all run on this Next.js server, and the session
 * lives in httpOnly cookies. Only the publishable key is used; a secret or service-role key
 * has no place in this app.
 */
export function authConfig(): { url: string; key: string; siteUrl: string } | null {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  const siteUrl = process.env.REVORA_SITE_URL;
  if (!url || !key || !siteUrl) return null;
  if (key.startsWith("sb_secret_")) throw new Error("SUPABASE_PUBLISHABLE_KEY holds a secret key; use the publishable key");
  return { url: url.replace(/\/+$/, ""), key, siteUrl: siteUrl.replace(/\/+$/, "") };
}

/** A same-site relative path to return to after sign-in, or "/account". Never an absolute URL. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return "/account";
  return next.length > 200 ? "/account" : next;
}

/** Form POSTs must come from this site (a light CSRF check on top of SameSite=Lax cookies). */
export function sameOrigin(request: Request, siteUrl: string): boolean {
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(siteUrl).origin;
}

export const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,63}$/;
