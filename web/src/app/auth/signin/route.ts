import { NextResponse } from "next/server";

import { EMAIL, authConfig, safeNext, sameOrigin } from "@/lib/auth/config";
import { supabaseServer } from "@/lib/auth/server";

/** Sends a one-time sign-in link. The browser never contacts Supabase directly. */
export async function POST(request: Request) {
  const cfg = authConfig();
  if (!cfg) return NextResponse.redirect(new URL("/signin?error=not_configured", request.url), 303);
  const back = (q: string) => NextResponse.redirect(new URL(`/signin?${q}`, cfg.siteUrl), 303);
  if (!sameOrigin(request, cfg.siteUrl)) return back("error=origin");
  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim();
  const next = safeNext(String(form.get("next") ?? ""));
  if (!EMAIL.test(email)) return back("error=email");
  const supabase = await supabaseServer();
  const redirect = `${cfg.siteUrl}/auth/callback?next=${encodeURIComponent(next)}`;
  const { error } = await supabase!.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect, shouldCreateUser: true } });
  // The same answer whether or not the address has an account, so the form doesn't reveal users.
  return back(error && error.status === 429 ? "error=rate_limited" : "sent=1");
}
