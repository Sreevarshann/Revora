"use client";

import type { ModelEntry, Validation } from "@/lib/api/types";

import { Chip } from "../ui/primitives";

export const ORIGIN_LABEL: Record<string, string> = { git: "Git", capture: "Snowflake export (captured)", snowflake_registry: "Snowflake registry" };

export function ValidationChip({ v }: { v?: { status: string; error_count: number; warning_count: number } | null }) {
  if (!v) return <Chip>not validated</Chip>;
  if (v.status === "pass")
    return <Chip tone="verified" title="Pinned Ossie 0.1.1 JSON Schema + Revora lint">valid{v.warning_count ? ` · ${v.warning_count} warnings` : ""}</Chip>;
  return <Chip tone="danger">{v.error_count} errors{v.warning_count ? ` · ${v.warning_count} warnings` : ""}</Chip>;
}

export function modelTitle(m: ModelEntry): string {
  return m.models.map((x) => x.name).filter(Boolean).join(", ") || m.location;
}

export function Findings({ report }: { report: Validation }) {
  if (report.findings.length === 0)
    return <p className="text-[13px] text-verified">No findings. The document passes the pinned 0.1.1 schema and Revora&apos;s lint.</p>;
  return (
    <ul className="space-y-1.5">
      {report.findings.map((f, i) => {
        const finding = f as { code?: string; message?: string; severity?: string; path?: string };
        return (
          <li key={i} className="flex gap-2 rounded-[6px] border border-hairline p-2 text-[12.5px]">
            <Chip tone={finding.severity === "error" ? "danger" : "warning"}>{finding.code}</Chip>
            <div className="min-w-0">
              <p className="text-ink">{finding.message}</p>
              {finding.path ? <p className="font-mono text-[11.5px] text-muted">{finding.path}</p> : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function CodeView({ text, label }: { text: string; label: string }) {
  const lines = text.replace(/\n$/, "").split("\n");
  return (
    <div className="max-h-[560px] overflow-auto rounded-[8px] border border-hairline bg-recessed" role="region" aria-label={label} tabIndex={0}>
      <pre className="font-mono text-[12px] leading-[1.6]">
        {lines.map((l, i) => (
          <div key={i} className="flex">
            <span aria-hidden className="tnum w-10 shrink-0 select-none pr-3 text-right text-faint">{i + 1}</span>
            <code className={l.trimStart().startsWith("#") ? "text-muted" : "text-ink"}>{l || " "}</code>
          </div>
        ))}
      </pre>
    </div>
  );
}
