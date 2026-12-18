"use client";

import { ArrowRight, Check, X } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { useIncidentSummary, useNativeSummary, useOntology } from "@/lib/api/hooks";
import type { OntologyClass } from "@/lib/api/types";

import { cx } from "../ui/cx";
import { Skeleton } from "../ui/primitives";
import { agreement } from "./TrustTile";

const humanize = (k: string) => k.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

function Entry({ href, title, line, preview, className }: { href: string; title: string; line: string; preview: ReactNode; className?: string }) {
  return (
    <li className={cx("min-w-0", className)}>
      <Link
        href={href}
        className="group flex h-full flex-col overflow-hidden rounded-[16px] border border-hairline bg-panel transition-[border-color,box-shadow] duration-200 hover:border-hairline-strong hover:shadow-[var(--shadow-2)]"
      >
        <div aria-hidden className="relative h-[168px] overflow-hidden border-b border-hairline bg-recessed/70 px-5 py-4">
          {preview}
        </div>
        <div className="flex flex-1 items-start justify-between gap-3 p-5">
          <span className="min-w-0">
            <span className="block text-[16px] font-semibold tracking-[-0.015em] text-ink">{title}</span>
            <span className="mt-1 block text-[14px] leading-snug text-muted">{line}</span>
          </span>
          <ArrowRight size={16} aria-hidden className="mt-1 shrink-0 text-faint transition-[transform,color] duration-150 group-hover:translate-x-0.5 group-hover:text-accent" />
        </div>
      </Link>
    </li>
  );
}

/** The class hierarchy as it is: roots, then their children, read from the ontology. */
function ClassPreview({ classes, roots }: { classes: OntologyClass[]; roots: string[] }) {
  const byName = new Map(classes.map((c) => [c.name, c]));
  const top = roots.map((r) => byName.get(r)).filter((c): c is OntologyClass => Boolean(c)).slice(0, 2);
  return (
    <ul className="space-y-1 text-[13px]">
      {top.map((r) => (
        <li key={r.name}>
          <span className="font-medium text-ink">{r.label}</span>
          <ul className="ml-1.5 mt-1 space-y-1 border-l border-hairline-strong pl-3">
            {r.children.slice(0, 4).map((ch) => (
              <li key={ch} className="flex items-center gap-2 text-body">
                <span className="size-1.5 rounded-full bg-accent-fill" />
                {byName.get(ch)?.label ?? ch}
                {byName.get(ch)?.children.length ? <span className="text-muted">+{byName.get(ch)!.children.length}</span> : null}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

/** Four ways in, each previewing the real thing it opens. */
export function EntryPoints({ className }: { className?: string }) {
  const onto = useOntology().data;
  const sum = useIncidentSummary();
  const live = Boolean(sum.data && sum.data.computation !== "fixture" && sum.data.provenance.source === "snowflake");
  const nativeQ = useNativeSummary(live);
  const native = nativeQ.data;
  const agree = native ? agreement(native) : null;
  // A live check that failed is reported as failed, never left looking like it is still loading.
  const failed = live && Boolean(nativeQ.error);
  const metrics = sum.data ? Object.entries(sum.data.metrics).slice(0, 4) : null;
  const objects = sum.data?.provenance.objects ?? [];

  return (
    <ul aria-label="Ways into the workspace" className={cx("grid gap-5 sm:grid-cols-2", className)}>
      <Entry
        href="/ontology"
        title="Ontology Lab"
        line="Classes, inheritance, reasoning and validation, on live records."
        preview={onto ? <ClassPreview classes={onto.classes} roots={onto.roots} /> : <Skeleton className="h-24 w-2/3" />}
      />
      <Entry
        href="/studio"
        title="Semantic models"
        line="Every governed metric, defined once in Apache Ossie."
        preview={
          metrics ? (
            <dl className="divide-y divide-[color:var(--hairline)] text-[13.5px]">
              {metrics.map(([k, v]) => (
                <div key={k} className="flex items-baseline justify-between gap-4 py-1.5 first:pt-0">
                  <dt className="truncate text-body">{humanize(k)}</dt>
                  <dd className="tnum font-semibold text-ink">{v ?? "—"}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <Skeleton className="h-24 w-full" />
          )
        }
      />
      <Entry
        href="/snowflake"
        title="Data journey"
        line="From source tables to a verified answer in Snowflake."
        preview={
          <div className="flex h-full flex-col justify-center gap-2 text-[13px]">
            {(objects.length ? objects.slice(0, 2) : ["Source tables"]).map((o) => (
              <span key={o} className="w-fit truncate rounded-[8px] border border-hairline bg-panel px-2.5 py-1 font-mono text-[12px] text-body">{o}</span>
            ))}
            <span className="ml-4 h-3 w-px bg-hairline-strong" />
            <span className="w-fit rounded-[8px] border border-accent-fill bg-panel px-2.5 py-1 font-medium text-accent">Semantic view</span>
            <span className="ml-4 h-3 w-px bg-hairline-strong" />
            <span className="w-fit rounded-[8px] bg-cta px-2.5 py-1 font-medium text-on-cta">
              {sum.data ? Object.keys(sum.data.metrics).length : "…"} governed metrics
            </span>
          </div>
        }
      />
      <Entry
        href="/governance"
        title="Trust Centre"
        line="Each semantic answer checked against the underlying data."
        preview={
          agree ? (
            <ul className="grid grid-cols-2 gap-x-6 gap-y-2 text-[12.5px]">
              {agree.rows.slice(0, 8).map((r) => (
                <li key={r.key} className="flex items-center gap-2">
                  {r.equal ? <Check size={13} className="shrink-0 text-verified" /> : <X size={13} className="shrink-0 text-danger" />}
                  <span className="truncate text-body">{humanize(r.key)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex h-full items-center text-[14px] text-muted">{failed ? "The live check failed. Open the Trust Centre for the error." : sum.data && !live ? "Reconciliation runs against live Snowflake." : <Skeleton className="h-24 w-full" />}</div>
          )
        }
      />
    </ul>
  );
}
