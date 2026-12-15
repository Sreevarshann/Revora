// @vitest-environment node
/**
 * The proxy route handler itself (not just its helpers), with the backend `fetch` replaced.
 * Requests are real `NextRequest` objects, including streamed bodies with no Content-Length.
 */
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MAX_BODY_BYTES } from "@/lib/api/proxy";

import { GET, POST } from "../route";

const ctx = (path: string[]) => ({ params: Promise.resolve({ path }) });

function backend(status = 200, body = "{}", headers: Record<string, string> = { "content-type": "application/json" }) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(body, { status, headers });
  }));
  return calls;
}

/** A body that streams `total` bytes in 64 KiB chunks, counting how many were pulled. */
function streamed(total: number) {
  const state = { pulled: 0, cancelled: false };
  const chunk = new Uint8Array(64 * 1024).fill(0x61);
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (state.pulled >= total) return controller.close();
      state.pulled += chunk.byteLength;
      controller.enqueue(chunk);
    },
    cancel() { state.cancelled = true; },
  });
  return { stream, state };
}

afterEach(() => vi.unstubAllGlobals());

describe("proxy route", () => {
  it("refuses a streamed body with no Content-Length once it passes the cap, without reading it all", async () => {
    const calls = backend();
    const { stream, state } = streamed(50 * MAX_BODY_BYTES);
    const req = new NextRequest("http://localhost/api/revora/api/v1/semantic/validate", {
      method: "POST", body: stream, duplex: "half",
    } as unknown as ConstructorParameters<typeof NextRequest>[1]);
    expect(req.headers.get("content-length")).toBeNull();
    const res = await POST(req, ctx(["api", "v1", "semantic", "validate"]));
    expect(res.status).toBe(413);
    expect(calls).toHaveLength(0);
    expect(state.pulled).toBeLessThanOrEqual(MAX_BODY_BYTES + 128 * 1024);
  });

  it("forwards the request body byte for byte, including bytes that are not valid UTF-8", async () => {
    const calls = backend();
    const bytes = new Uint8Array([0x7b, 0x22, 0x79, 0x22, 0x3a, 0x22, 0xff, 0xfe, 0x22, 0x7d]); // {"y":"\xff\xfe"}
    const req = new NextRequest("http://localhost/api/revora/api/v1/semantic/validate", { method: "POST", body: bytes });
    await POST(req, ctx(["api", "v1", "semantic", "validate"]));
    const sent = new Uint8Array(await new Response(calls[0].init.body as BodyInit).arrayBuffer());
    expect([...sent]).toEqual([...bytes]);
  });

  it("accepts a body at the cap", async () => {
    const calls = backend();
    const req = new NextRequest("http://localhost/api/revora/api/v1/semantic/validate", {
      method: "POST", body: new Uint8Array(MAX_BODY_BYTES).fill(0x20),
    });
    expect((await POST(req, ctx(["api", "v1", "semantic", "validate"]))).status).toBe(200);
    expect(calls).toHaveLength(1);
  });

  it("refuses an over-declared Content-Length before reading", async () => {
    const calls = backend();
    const req = new NextRequest("http://localhost/api/revora/api/v1/semantic/validate", {
      method: "POST", body: "{}", headers: { "content-length": String(MAX_BODY_BYTES + 1) },
    });
    expect((await POST(req, ctx(["api", "v1", "semantic", "validate"]))).status).toBe(413);
    expect(calls).toHaveLength(0);
  });

  it.each([
    [["api", "v1", "..", "..", "etc"]],
    [["admin"]],
    [["api", "v2", "x"]],
    [["api", "v1", ""]],
    [[]],
  ])("does not forward disallowed path %j", async (segments) => {
    const calls = backend();
    const res = await GET(new NextRequest("http://localhost/api/revora/x"), ctx(segments));
    expect(res.status).toBe(404);
    expect(calls).toHaveLength(0);
  });

  it("re-encodes a decoded slash inside a segment, and refuses decoded ? or #", async () => {
    const calls = backend();
    await GET(new NextRequest("http://localhost/api/revora/x"), ctx(["api", "v1", "semantic", "models", "git:a/b"]));
    expect(calls[0].url).toBe("http://127.0.0.1:8000/api/v1/semantic/models/git%3Aa%2Fb");
    for (const bad of ["a?b=1", "a#frag"]) {
      const res = await GET(new NextRequest("http://localhost/api/revora/x"), ctx(["api", "v1", "semantic", "models", bad]));
      expect(res.status).toBe(404);
    }
    expect(calls).toHaveLength(1);
  });

  it("drops cookies and arbitrary headers, and forwards only a well-formed bearer token", async () => {
    const calls = backend();
    await GET(new NextRequest("http://localhost/api/revora/api/v1/graph", {
      headers: { cookie: "session=secret", "x-forwarded-for": "1.2.3.4", authorization: "Bearer abc.def-ghi", host: "evil.test" },
    }), ctx(["api", "v1", "graph"]));
    const sent = calls[0].init.headers as Record<string, string>;
    expect(Object.keys(sent).map((k) => k.toLowerCase()).sort()).toEqual(["accept", "authorization"]);
    expect(sent.Authorization).toBe("Bearer abc.def-ghi");
    calls.length = 0;
    await GET(new NextRequest("http://localhost/api/revora/api/v1/graph", { headers: { authorization: "Basic dXNlcjpwYXNz" } }), ctx(["api", "v1", "graph"]));
    expect(Object.keys(calls[0].init.headers as object)).not.toContain("Authorization");
  });

  it("does not follow backend redirects", async () => {
    const calls = backend();
    await GET(new NextRequest("http://localhost/api/revora/api/v1/graph"), ctx(["api", "v1", "graph"]));
    expect(calls[0].init.redirect).toBe("manual");
  });

  it("passes only allow-listed response headers", async () => {
    backend(200, "{}", { "content-type": "application/json", "set-cookie": "a=b", server: "uvicorn", location: "http://internal/" });
    const res = await GET(new NextRequest("http://localhost/api/revora/api/v1/graph"), ctx(["api", "v1", "graph"]));
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("server")).toBeNull();
    expect(res.headers.get("location")).toBeNull();
  });
});

describe("session token forwarding", () => {
  it("adds the signed-in session's access token when the browser sends none", async () => {
    vi.resetModules();
    vi.doMock("@/lib/auth/server", () => ({ accessToken: async () => "eyJhbGciOiJFUzI1NiJ9.e30.sig" }));
    const { GET: get } = await import("../route");
    const calls = backend();
    await get(new NextRequest("http://localhost/api/revora/api/v1/system/whoami"), ctx(["api", "v1", "system", "whoami"]));
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe("Bearer eyJhbGciOiJFUzI1NiJ9.e30.sig");
    vi.doUnmock("@/lib/auth/server");
  });

  it("sends no Authorization for signed-out visitors and never forwards a malformed token", async () => {
    vi.resetModules();
    vi.doMock("@/lib/auth/server", () => ({ accessToken: async () => "bad token\nX-Injected: 1" }));
    const { GET: get } = await import("../route");
    const calls = backend();
    await get(new NextRequest("http://localhost/api/revora/api/v1/graph"), ctx(["api", "v1", "graph"]));
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBeUndefined();
    vi.doUnmock("@/lib/auth/server");
  });
});

describe("client address for rate limiting", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("passes the platform-set client address only with the shared secret", async () => {
    vi.stubEnv("REVORA_PROXY_SHARED_SECRET", "x".repeat(40));
    const calls = backend();
    await GET(new NextRequest("http://localhost/api/revora/api/v1/graph", { headers: { "x-real-ip": "203.0.113.7" } }), ctx(["api", "v1", "graph"]));
    const h = calls[0].init.headers as Record<string, string>;
    expect(h["X-Revora-Client-IP"]).toBe("203.0.113.7");
    expect(h["X-Revora-Proxy-Auth"]).toBe("x".repeat(40));
  });

  it("sends neither header without a secret, and never a malformed address", async () => {
    let calls = backend();
    await GET(new NextRequest("http://localhost/api/revora/api/v1/graph", { headers: { "x-real-ip": "203.0.113.7" } }), ctx(["api", "v1", "graph"]));
    expect((calls[0].init.headers as Record<string, string>)["X-Revora-Client-IP"]).toBeUndefined();
    vi.stubEnv("REVORA_PROXY_SHARED_SECRET", "x".repeat(40));
    calls = backend();
    await GET(new NextRequest("http://localhost/api/revora/api/v1/graph", { headers: { "x-real-ip": "1.1.1.1;evil=<x>" } }), ctx(["api", "v1", "graph"]));
    expect((calls[0].init.headers as Record<string, string>)["X-Revora-Proxy-Auth"]).toBeUndefined();
  });
});
