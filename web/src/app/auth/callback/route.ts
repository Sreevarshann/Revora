import { NextResponse } from "next/server";

import { authConfig, safeNext } from "@/lib/auth/config";
import { supabaseServer } from "@/lib/auth/server";

/** Exchanges the one-time code (PKCE) for a session stored in httpOnly cookies. */
export async function GET(request: Request) {
  const cfg = authConfig();
  const url = new URL(request.url);
  const base = cfg?.siteUrl ?? url.origin;
  const code = url.searchParams.get("code");
  if (!cfg || !code) return NextResponse.redirect(new URL("/signin?error=callback", base), 303);
  const supabase = await supabaseServer();
  const { error } = await supabase!.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(new URL("/signin?error=callback", base), 303);
  return NextResponse.redirect(new URL(safeNext(url.searchParams.get("next")), base), 303);
}
