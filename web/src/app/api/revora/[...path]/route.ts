import type { NextRequest } from "next/server";

import { BACKEND_URL, MAX_BODY_BYTES, TIMEOUT_MS, allowedPath, errorResponse } from "@/lib/api/proxy";

const tooLarge = () => errorResponse(413, "PAYLOAD_TOO_LARGE", "Request body is too large.");

async function forward(request: NextRequest, segments: string[], method: "GET" | "POST"): Promise<Response> {
  const path = allowedPath(segments);
  if (!path) return errorResponse(404, "NOT_FOUND", "Unknown API path.");
  const url = `${BACKEND_URL}/${path}${request.nextUrl.search}`;
  const headers: Record<string, string> = { Accept: "application/json" };
  const rid = request.headers.get("x-request-id");
  if (rid) headers["X-Request-ID"] = rid;
  // Bearer tokens pass through unchanged; the backend verifies them. Nothing else is forwarded.
  const authorization = request.headers.get("authorization");
  if (authorization && /^Bearer [\w.~+/=-]{1,8192}$/.test(authorization)) headers.Authorization = authorization;
  let body: string | undefined;
  if (method === "POST") {
    // Refuse on the declared size before reading; then count real bytes, not UTF-16 units.
    const declared = Number(request.headers.get("content-length") ?? "0");
    if (!Number.isFinite(declared) || declared > MAX_BODY_BYTES) return tooLarge();
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > MAX_BODY_BYTES) return tooLarge();
    body = new TextDecoder().decode(bytes);
    headers["Content-Type"] = "application/json";
  }
  try {
    const res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    const out = new Headers({ "Content-Type": res.headers.get("content-type") ?? "application/json" });
    const backendRid = res.headers.get("x-request-id");
    if (backendRid) out.set("X-Request-ID", backendRid);
    const challenge = res.headers.get("www-authenticate");
    if (challenge) out.set("WWW-Authenticate", challenge);
    return new Response(await res.arrayBuffer(), { status: res.status, headers: out });
  } catch (err) {
    const timedOut = err instanceof DOMException && err.name === "TimeoutError";
    return timedOut
      ? errorResponse(504, "BACKEND_TIMEOUT", "The Revora backend did not respond in time.")
      : errorResponse(502, "BACKEND_UNREACHABLE", "The Revora backend is not reachable. Is it running?");
  }
}

export async function GET(request: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  return forward(request, path, "GET");
}

export async function POST(request: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  return forward(request, path, "POST");
}
