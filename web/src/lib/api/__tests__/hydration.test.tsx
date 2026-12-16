import { QueryClient, QueryClientProvider, useQuery as useRawQuery } from "@tanstack/react-query";
import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useWhoAmI } from "../hooks";

/**
 * The Account page hydration bug: the server has no query data and renders "loading"; on the
 * client, the shell has already filled the shared cache (who am I) before the streamed page body
 * hydrates. Hydrating with data then mismatches the server HTML. These tests server-render with
 * an empty cache and hydrate with a filled one, as the browser does.
 */
const who = { subject: "u1", display_name: null, method: "oidc", roles: ["administrator"], highest_role: "administrator", auth_mode: "oidc", expires_at: null };

function View({ useData }: { useData: () => { isLoading: boolean; data?: { roles: string[] } } }) {
  const q = useData();
  if (q.isLoading) return <div role="status">Loading</div>;
  return <dl><dt>Roles</dt><dd>{q.data?.roles.join(", ")}</dd></dl>;
}

async function serverThenHydrate(useData: () => { isLoading: boolean; data?: { roles: string[] } }) {
  const tree = (client: QueryClient) => (
    <QueryClientProvider client={client}>
      <View useData={useData} />
    </QueryClientProvider>
  );
  // The server: an empty cache, so the query is pending.
  const html = renderToString(tree(new QueryClient()));
  // The browser: the same cache already holds the answer the shell fetched.
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(["system", "whoami"], who);
  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.appendChild(container);
  const recoverable = vi.fn();
  await act(async () => {
    hydrateRoot(container, tree(client), { onRecoverableError: recoverable });
  });
  return { html, recoverable, container };
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("query hooks and hydration", () => {
  it("control: a plain useQuery with a filled cache mismatches the server HTML", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    const useRaw = () => useRawQuery({ queryKey: ["system", "whoami"], queryFn: () => new Promise<typeof who>(() => {}) });
    const { recoverable } = await serverThenHydrate(useRaw);
    expect(recoverable).toHaveBeenCalled();
  });

  it("Revora's hooks render the server's loading state first, then the cached data, without a mismatch", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    const { html, recoverable, container } = await serverThenHydrate(useWhoAmI);
    expect(html).toContain('role="status"');
    expect(recoverable).not.toHaveBeenCalled();
    // Straight after hydration the cached identity is shown.
    expect(container.querySelector("dd")?.textContent).toBe("administrator");
  });
});
