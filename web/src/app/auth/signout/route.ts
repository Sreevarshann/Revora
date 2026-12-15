import { NextResponse } from "next/server";

import { authConfig, sameOrigin } from "@/lib/auth/config";
import { supabaseServer } from "@/lib/auth/server";

export async function POST(request: Request) {
  const cfg = authConfig();
  if (!cfg) return NextResponse.redirect(new URL("/", request.url), 303);
  if (sameOrigin(request, cfg.siteUrl)) {
    const supabase = await supabaseServer();
    await supabase!.auth.signOut({ scope: "local" });
  }
  return NextResponse.redirect(new URL("/", cfg.siteUrl), 303);
}
