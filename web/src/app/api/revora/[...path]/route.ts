import type { NextRequest } from "next/server";

import { BACKEND_URL, MAX_BODY_BYTES, TIMEOUT_MS, allowedPath, errorResponse, forwardedHeaders } from "@/lib/api/proxy";
import { accessToken } from "@/lib/auth/server";

const tooLarge = () => errorResponse(413, "PAYLOAD_TOO_LARGE", "Request body is too large.");

/**
 * Reads the body while counting bytes, and stops as soon as it passes `limit`. Content-Length is
 * optional (chunked uploads have none), so it can't be the only bound. Returns null when too large.
 */
async function readBounded(request: NextRequest, limit: number): Promise<Uint8Array | null> {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

async function forward(request: NextRequest, segments: string[], method: "GET" | "POST"): Promise<Response> {
  const path = allowedPath(segments);
  if (!path) return errorResponse(404, "NOT_FOUND", "Unknown API path.");
  const url = `${BACKEND_URL}/${path}${request.nextUrl.search}`;
  const headers: Record<string, string> = { Accept: "application/json" };
  const rid = request.headers.get("x-request-id");
  if (rid) headers["X-Request-ID"] = rid;
  // Bearer tokens pass through unchanged; the backend verifies them. Nothing else is forwarded.
  // Without one, the signed-in session's access token (httpOnly cookie, refreshed here) is used;
  // signed-out visitors reach the backend without a token (the public read-only demo).
  const authorization = request.headers.get("authorization");
  if (authorization && /^Bearer [\w.~+/=-]{1,8192}$/.test(authorization)) headers.Authorization = authorization;
  else {
    const token = await accessToken();
    if (token && /^[\w.~+/=-]{1,8192}$/.test(token)) headers.Authorization = `Bearer ${token}`;
  }
  // Names the visitor for the backend's per-client rate limit. Only sent with the shared secret,
  // which the backend requires before it believes the address. On Vercel, x-real-ip and
  // x-forwarded-for are set by the platform, not by the browser.
  const secret = process.env.REVORA_PROXY_SHARED_SECRET;
  if (secret) {
    const ip = (request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0] ?? "").trim();
    if (/^[0-9a-fA-F:.]{2,45}$/.test(ip)) {
      headers["X-Revora-Proxy-Auth"] = secret;
      headers["X-Revora-Client-IP"] = ip;
    }
  }
  let body: Uint8Array | undefined;
  if (method === "POST") {
    // Refuse on the declared size before reading, then count bytes while reading. The bytes are
    // forwarded unchanged: decoding here would silently replace invalid UTF-8.
    const declared = Number(request.headers.get("content-length") ?? "0");
    if (!Number.isFinite(declared) || declared > MAX_BODY_BYTES) return tooLarge();
    const bytes = await readBounded(request, MAX_BODY_BYTES);
    if (bytes === null) return tooLarge();
    body = bytes;
    headers["Content-Type"] = "application/json";
  }
  try {
    // Redirects are not followed: the backend never needs one, and following could carry the
    // bearer token elsewhere. A 3xx reaches the browser without its Location (not allow-listed).
    const res = await fetch(url, {
      method, headers, body: body as BodyInit | undefined, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store", redirect: "manual",
    });
    return new Response(await res.arrayBuffer(), { status: res.status, headers: forwardedHeaders(res.headers) });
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
