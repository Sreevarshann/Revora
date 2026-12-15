"use client";

import { Database, GitBranch, Network, Radar, ShieldCheck, Snowflake } from "lucide-react";
import type { ReactNode } from "react";

import type { ModelEntry, Validation } from "@/lib/api/types";

import { NextSteps } from "../ui/canvas";
import { cx } from "../ui/cx";
import { Chip } from "../ui/primitives";
import type { Expr } from "./model";

export const ORIGIN_LABEL: Record<string, string> = { git: "Git", capture: "Snowflake export (captured)", snowflake_registry: "Snowflake registry" };

/** Plain explanation of where a model entry comes from. */
export const ORIGIN_PLAIN: Record<string, string> = {
  git: "The source of truth, kept in version control",
  capture: "What Snowflake exported from its semantic view",
  snowflake_registry: "A revision registered inside Snowflake",
};

export function OriginIcon({ origin, size = 14 }: { origin: string; size?: number }) {
  if (origin === "git") return <GitBranch size={size} aria-hidden />;
  if (origin === "capture") return <Snowflake size={size} aria-hidden />;
  return <Database size={size} aria-hidden />;
}

export function OriginChip({ origin }: { origin: string }) {
  return (
    <Chip tone={origin === "git" ? "accent" : "neutral"}>
      <OriginIcon origin={origin} size={11} />
      {ORIGIN_LABEL[origin] ?? origin}
    </Chip>
  );
}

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
          <li key={i} className="flex gap-2 rounded-[12px] border border-hairline bg-panel p-2.5 text-[12.5px]">
            <Chip tone={finding.severity === "error" ? "danger" : "warning"}>{finding.code}</Chip>
            <div className="min-w-0">
              <p className="text-ink">{finding.message}</p>
              {finding.path ? <p className="break-all font-mono text-[11.5px] text-muted">{finding.path}</p> : null}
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
    <div className="max-h-[560px] overflow-auto rounded-[14px] border border-hairline bg-recessed" role="region" aria-label={label} tabIndex={0}>
      <pre className="py-2 font-mono text-[12px] leading-[1.6]">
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

/** Each dialect's expression, labelled. */
export function Dialects({ expr }: { expr: Expr }) {
  const ds = expr?.dialects ?? [];
  if (!ds.length) return <p className="text-[12px] text-muted">No expression declared.</p>;
  return (
    <ul className="space-y-1.5">
      {ds.map((d, i) => (
        <li key={i} className="min-w-0">
          <span className="block text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted">{d.dialect}</span>
          <code className="block break-all font-mono text-[12px] leading-relaxed text-ink">{d.expression}</code>
        </li>
      ))}
    </ul>
  );
}

/** An eyebrow-sized section label inside a tile. */
export function SectionLabel({ children, className, as: Tag = "h3" }: { children: ReactNode; className?: string; as?: "h2" | "h3" | "h4" | "p" }) {
  return <Tag className={cx("text-[11px] font-semibold uppercase tracking-[0.12em] text-muted", className)}>{children}</Tag>;
}

/** The Studio area's onward journey: Verify, Investigate, Explore. */
export function StudioNextSteps({ className }: { className?: string }) {
  return (
    <NextSteps
      className={className}
      steps={[
        { href: "/governance", label: "Verify the numbers", description: "See each governed metric computed twice and reconciled.", icon: <ShieldCheck size={15} /> },
        { href: "/intelligence", label: "Investigate an incident", description: "Follow what an incident affects, with evidence for each step.", icon: <Radar size={15} /> },
        { href: "/explorer", label: "Explore the relationship map", description: "Departments, applications, resources and incidents, connected.", icon: <Network size={15} /> },
      ]}
    />
  );
}
