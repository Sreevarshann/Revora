import { NextResponse } from "next/server";

import { authConfig, sameOrigin } from "@/lib/auth/config";
import { supabaseServer } from "@/lib/auth/server";

/**
 * Signs this browser out. `scope: "local"` removes the session cookies before Supabase is asked
 * to revoke the refresh token, so signing out never depends on the network.
 */
export async function POST(request: Request) {
  const cfg = authConfig();
  if (!cfg) return NextResponse.redirect(new URL("/", request.url), 303);
  // A refused request must say so: a silent redirect home looked like a successful sign-out
  // while the session stayed. The session is left untouched (this is the CSRF check).
  if (!sameOrigin(request, cfg.siteUrl)) return NextResponse.redirect(new URL("/account?error=signout_origin", cfg.siteUrl), 303);
  const supabase = await supabaseServer();
  await supabase!.auth.signOut({ scope: "local" });
  return NextResponse.redirect(new URL("/", cfg.siteUrl), 303);
}
