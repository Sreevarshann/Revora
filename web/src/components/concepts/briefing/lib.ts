import type { GraphOut, IncidentOut, NodeOut, Provenance } from "./types";

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

/** Spell a count the way a newspaper would: words up to ninety-nine, figures beyond. */
export function words(n: number): string {
  if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) return String(n);
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : "");
  return n.toLocaleString("en-GB");
}

export const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const Words = (n: number) => cap(words(n));
export const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** "a, b and c" */
export function listing(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export const SEVERITY_RANK: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
export const rank = (s: string | null | undefined) => SEVERITY_RANK[(s ?? "").toUpperCase()] ?? 9;

/** Severity is ink on paper: oxblood for critical, fading through gold to muted rule. */
export function severityColor(s: string | null | undefined): string {
  switch ((s ?? "").toUpperCase()) {
    case "CRITICAL":
      return "var(--b-oxblood)";
    case "HIGH":
      return "color-mix(in oklab, var(--b-oxblood) 62%, var(--b-gold))";
    case "MEDIUM":
      return "var(--b-gold)";
    case "LOW":
      return "var(--b-teal)";
    default:
      return "var(--b-muted)";
  }
}

/** Most severe open incident first; ties go to the one open longest. */
export function bySeverity(a: IncidentOut, b: IncidentOut): number {
  return rank(a.severity) - rank(b.severity) || (a.opened_at ?? "").localeCompare(b.opened_at ?? "");
}

export function fmtDate(s: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "long" }): string {
  if (!s) return "an unrecorded date";
  const d = new Date(s.includes("T") ? s : s.replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString("en-GB", opts);
}

export function fmtStamp(s: string | null | undefined): string {
  if (!s) return "";
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });
}

export const sourceLabel = (p?: Provenance | null) => (p ? (p.source === "snowflake" ? "Live · Snowflake" : "Fixture data") : "Awaiting source");

export function nodeIndex(g: GraphOut | undefined): Map<string, NodeOut> {
  return new Map((g?.nodes ?? []).map((n) => [n.id, n]));
}

export const attr = (n: NodeOut | undefined, key: string): string | null => {
  const v = n?.attributes?.[key];
  return v === undefined || v === null || v === "" ? null : String(v);
};

export const humanize = (key: string) => cap(key.replace(/_/g, " "));

export function errorText(e: unknown): string {
  return e instanceof Error ? e.message : "The request could not be completed.";
}
