import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { vi } from "vitest";

export function renderWithQuery(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

/** A plain-text response (for example a Turtle file) for `mockFetch`. */
export const textBody = (text: string) => ({ __text: text });

/** Route fetch calls to recorded responses by URL substring (longest match wins). Unmatched calls fail loudly. */
export function mockFetch(routes: Record<string, unknown | { status: number; body: unknown }>) {
  const calls: string[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    const key = Object.keys(routes).filter((k) => url.includes(k)).sort((a, b) => b.length - a.length)[0];
    if (!key) throw new Error(`unmocked fetch: ${url}`);
    const v = routes[key] as { status?: number; body?: unknown; __text?: string };
    if (typeof v === "object" && v !== null && typeof v.__text === "string") return new Response(v.__text, { status: 200, headers: { "Content-Type": "text/turtle" } });
    const status = typeof v === "object" && v !== null && "status" in v && typeof v.status === "number" ? v.status : 200;
    const body = status === 200 && !(typeof v === "object" && v !== null && "body" in v) ? routes[key] : v.body;
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", fn);
  return { fn, calls };
}
