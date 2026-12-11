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

export function errorResponse(status: number, code: string, message: string): Response {
  return Response.json({ error: { code, message, request_id: null, details: {} } }, { status });
}
