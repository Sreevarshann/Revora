/** Typed browser client for the Revora API (through the same-origin proxy). */

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details: Record<string, unknown> = {},
    public readonly requestId: string | null = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const API_BASE = "/api/revora";

type Query = Record<string, string | number | boolean | undefined | null>;

export function buildUrl(path: string, query?: Query): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  }
  const clean = path.replace(/^\/+/, "");
  const encoded = clean.split("/").map((s) => encodeURIComponent(decodeURIComponent(s))).join("/");
  const q = qs.toString();
  return `${API_BASE}/${encoded}${q ? `?${q}` : ""}`;
}

async function parse<T>(res: Response): Promise<T> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    const err = (body as { error?: { code?: string; message?: string; details?: Record<string, unknown>; request_id?: string } } | null)?.error;
    throw new ApiError(
      res.status,
      err?.code ?? `HTTP_${res.status}`,
      err?.message ?? `Request failed with status ${res.status}.`,
      err?.details ?? {},
      err?.request_id ?? res.headers.get("x-request-id"),
    );
  }
  return body as T;
}

export async function apiGet<T>(path: string, opts: { query?: Query; signal?: AbortSignal } = {}): Promise<T> {
  const res = await fetch(buildUrl(path, opts.query), { signal: opts.signal, headers: { Accept: "application/json" } });
  return parse<T>(res);
}

/** A plain-text resource such as a Turtle source file. */
export async function apiGetText(path: string, opts: { signal?: AbortSignal } = {}): Promise<string> {
  const res = await fetch(buildUrl(path), { signal: opts.signal, headers: { Accept: "text/turtle, text/plain" } });
  if (!res.ok) return parse<string>(res);
  return res.text();
}

export async function apiPost<T>(path: string, body: unknown, opts: { signal?: AbortSignal } = {}): Promise<T> {
  const res = await fetch(buildUrl(path), {
    method: "POST",
    signal: opts.signal,
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  return parse<T>(res);
}
