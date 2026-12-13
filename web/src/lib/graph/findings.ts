import type { GraphOut } from "@/lib/api/types";

export type GraphFinding = GraphOut["findings"][number];

const RANK: Record<string, number> = { error: 0, warning: 1, info: 2 };
const rank = (s: string | null | undefined) => RANK[(s ?? "").toLowerCase()] ?? 3;

/** Errors first, then warnings, then informational notes; stable within a severity. */
export function orderFindings(findings: readonly GraphFinding[]): GraphFinding[] {
  return findings.map((f, i) => [f, i] as const)
    .sort(([a, i], [b, j]) => rank(a.severity) - rank(b.severity) || i - j)
    .map(([f]) => f);
}

/** "1 error · 2 info": counts in severity order, so the summary never hides what kind they are. */
export function findingSummary(findings: readonly GraphFinding[]): string {
  const counts = new Map<string, number>();
  for (const f of orderFindings(findings)) {
    const s = (f.severity ?? "unknown").toLowerCase();
    counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  return [...counts].map(([s, n]) => (s === "info" ? `${n} info` : `${n} ${s}${n === 1 ? "" : "s"}`)).join(" · ");
}

export function severityTone(severity: string | null | undefined): "text-danger" | "text-warning" | "text-muted" {
  const r = rank(severity);
  return r === 0 ? "text-danger" : r === 1 ? "text-warning" : "text-muted";
}
