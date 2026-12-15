import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { authConfig } from "./config";

/** A per-request Supabase client bound to this request's cookies (route handlers and pages). */
export async function supabaseServer() {
  const cfg = authConfig();
  if (!cfg) return null;
  const store = await cookies();
  return createServerClient(cfg.url, cfg.key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (items) => {
        try {
          for (const { name, value, options } of items) store.set(name, value, options);
        } catch {
          // Server components cannot set cookies; src/proxy.ts refreshes the session instead.
        }
      },
    },
  });
}

/** The current access token for the backend, refreshed when needed, or null when signed out. */
export async function accessToken(): Promise<string | null> {
  const supabase = await supabaseServer();
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}
