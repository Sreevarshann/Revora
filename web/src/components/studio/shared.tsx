"use client";

import { Check, Copy, Database, FileCode2, GitBranch, Maximize2, Minimize2, Network, Radar, ShieldCheck, Snowflake } from "lucide-react";
import { useState, type ReactNode } from "react";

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
    return <p className="text-[14px] text-verified">No findings. The document passes the pinned 0.1.1 schema and Revora&apos;s lint.</p>;
  return (
    <ul className="space-y-1.5">
      {report.findings.map((f, i) => {
        const finding = f as { code?: string; message?: string; severity?: string; path?: string };
        return (
          <li key={i} className="flex gap-2 rounded-[12px] border border-hairline bg-panel p-2.5 text-[13.5px]">
            <Chip tone={finding.severity === "error" ? "danger" : "warning"}>{finding.code}</Chip>
            <div className="min-w-0">
              <p className="text-ink">{finding.message}</p>
              {finding.path ? <p className="break-all font-mono text-[12.5px] text-muted">{finding.path}</p> : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** One YAML line split into styled spans: comment, key, string and scalar. No dependency, no eval. */
function yamlSpans(line: string): ReactNode {
  if (line.trimStart().startsWith("#")) return <span className="text-muted">{line}</span>;
  const m = /^(\s*-?\s*)([A-Za-z0-9_.-]+)(:)(\s*)(.*)$/.exec(line);
  if (!m) return <span className="text-ink">{line || " "}</span>;
  const [, lead, key, colon, gap, rest] = m;
  const val = rest.trim();
  const tone = /^["'].*["']$/.test(val) ? "text-verified" : /^(true|false|null|-?\d+(\.\d+)?)$/.test(val) ? "text-warning" : "text-ink";
  return (
    <>
      <span className="text-muted">{lead}</span>
      <span className="text-accent">{key}</span>
      <span className="text-muted">{colon}</span>
      {gap}
      <span className={tone}>{rest}</span>
    </>
  );
}

/** A read-only code viewer: file identity, line numbers, YAML highlighting, copy and expand. */
export function CodeView({ text, label, file }: { text: string; label: string; file?: string }) {
  const lines = text.replace(/\n$/, "").split("\n");
  const [copied, setCopied] = useState(false);
  const [tall, setTall] = useState(false);
  const yaml = /\.ya?ml\b/i.test(file ?? label) || /yaml/i.test(label);
  return (
    <div className="overflow-hidden rounded-[12px] border border-hairline bg-recessed/60">
      <div className="flex items-center gap-2 border-b border-hairline bg-panel px-3 py-1.5">
        <FileCode2 size={14} aria-hidden className="shrink-0 text-muted" />
        <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-body">{file ?? label}</span>
        <span className="tnum hidden text-[12px] text-muted sm:inline">{lines.length} lines</span>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(text).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            });
          }}
          className="inline-flex h-7 items-center gap-1 rounded-[6px] px-2 text-[12.5px] font-medium text-muted hover:bg-hover hover:text-ink"
        >
          {copied ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
          <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
        </button>
        <button
          type="button"
          onClick={() => setTall((t) => !t)}
          aria-pressed={tall}
          aria-label={tall ? "Collapse code" : "Expand code"}
          className="inline-flex size-7 items-center justify-center rounded-[6px] text-muted hover:bg-hover hover:text-ink"
        >
          {tall ? <Minimize2 size={13} aria-hidden /> : <Maximize2 size={13} aria-hidden />}
        </button>
      </div>
      <div className={cx("overflow-auto", tall ? "max-h-none" : "max-h-[520px]")} role="region" aria-label={label} tabIndex={0}>
        <pre className="py-2.5 font-mono text-[13px] leading-[1.65]">
          {lines.map((l, i) => (
            <div key={i} className="flex">
              <span aria-hidden className="tnum w-11 shrink-0 select-none pr-3 text-right text-faint">{i + 1}</span>
              <code className="whitespace-pre pr-4">{yaml ? yamlSpans(l) : <span className={l.trimStart().startsWith("#") ? "text-muted" : "text-ink"}>{l || " "}</span>}</code>
            </div>
          ))}
        </pre>
      </div>
    </div>
  );
}

/** Each dialect's expression, labelled. */
export function Dialects({ expr }: { expr: Expr }) {
  const ds = expr?.dialects ?? [];
  if (!ds.length) return <p className="text-[13px] text-muted">No expression declared.</p>;
  return (
    <ul className="space-y-1.5">
      {ds.map((d, i) => (
        <li key={i} className="min-w-0">
          <span className="block text-[13px] font-medium text-muted">{d.dialect}</span>
          <code className="block break-all font-mono text-[13px] leading-relaxed text-ink">{d.expression}</code>
        </li>
      ))}
    </ul>
  );
}

/** An eyebrow-sized section label inside a tile. */
export function SectionLabel({ children, className, as: Tag = "h3" }: { children: ReactNode; className?: string; as?: "h2" | "h3" | "h4" | "p" }) {
  return <Tag className={cx("text-[13px] font-medium text-muted", className)}>{children}</Tag>;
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
