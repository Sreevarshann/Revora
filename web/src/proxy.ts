import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { authConfig } from "@/lib/auth/config";

/**
 * Refreshes the Supabase session cookies on page navigations, so an expiring access token is
 * renewed before a page or the API proxy needs it. Does nothing when Supabase Auth is not
 * configured (local development with the backend's development authentication).
 */
export async function proxy(request: NextRequest) {
  const cfg = authConfig();
  let response = NextResponse.next({ request });
  if (!cfg) return response;
  const supabase = createServerClient(cfg.url, cfg.key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (items) => {
        for (const { name, value } of items) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of items) response.cookies.set(name, value, options);
      },
    },
  });
  await supabase.auth.getClaims();
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|opengraph-image|api/revora|auth/).*)"],
};
