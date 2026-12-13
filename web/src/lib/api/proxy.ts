/**
 * Server-only helpers for the backend proxy. The browser talks to this Next.js origin;
 * only the server knows where the FastAPI backend lives. No credentials pass through here:
 * the backend holds Snowflake access, and the browser never receives it.
 */
export const BACKEND_URL = (process.env.REVORA_API_URL ?? "http://127.0.0.1:8000").replace(/\/+$/, "");
export const MAX_BODY_BYTES = 1_100_000; // matches the backend cap (two 256 KiB YAML documents + JSON escaping)
export const TIMEOUT_MS = 35_000;

const ALLOWED = [/^health(\/ready)?$/, /^api\/v1\/[^?#]+$/];

/**
 * Only known backend prefixes are forwarded. Dot segments are rejected, and each segment
 * is re-encoded, so a decoded "/" or "?" can't change the backend URL.
 */
export function allowedPath(segments: string[]): string | null {
  if (segments.length === 0 || segments.some((s) => s === ".." || s === "." || s === "")) return null;
  const path = segments.join("/");
  if (!ALLOWED.some((re) => re.test(path))) return null;
  return segments.map(encodeURIComponent).join("/");
}

/**
 * Backend response headers the browser needs, copied through by name. Everything else is
 * dropped (Next.js applies its own security headers to every response on this origin).
 */
export const FORWARDED_RESPONSE_HEADERS = [
  "content-type",
  "content-disposition", // proposal export filename
  "x-content-sha256", // proposal export digest
  "retry-after", // 429 rate limiting
  "cache-control",
  "x-request-id",
  "www-authenticate",
] as const;

export function forwardedHeaders(backend: Headers): Headers {
  const out = new Headers({ "Content-Type": backend.get("content-type") ?? "application/json" });
  for (const name of FORWARDED_RESPONSE_HEADERS) {
    const value = backend.get(name);
    if (value !== null) out.set(name, value);
  }
  return out;
}

export function errorResponse(status: number, code: string, message: string): Response {
  return Response.json({ error: { code, message, request_id: null, details: {} } }, { status });
}
