"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";

import { useGraph, useIncidents, useIncidentSummary } from "@/lib/api/hooks";

import { severityFill, severityInk } from "../ui/canvas";
import { LoadingBlock, Skeleton } from "../ui/primitives";
import { ErrorState } from "../ui/states";
import { describeImpact, impactSentence, indexGraph, investigateHref, openIncidents, statusParts } from "./derive";

const cap = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

function formatOpened(v: string | null | undefined): string | null {
  if (!v) return null;
  const d = new Date(String(v).replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return String(v);
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(d);
}

/** What needs attention: one live sentence and the open incidents, most severe first. */
export function RightNow() {
  const sum = useIncidentSummary();
  const list = useIncidents();
  const graph = useGraph();
  const ix = useMemo(() => (graph.data ? indexGraph(graph.data) : null), [graph.data]);
  const open = openIncidents(list.data?.incidents);
  const s = sum.data ? statusParts(sum.data.metrics) : null;

  return (
    <section aria-labelledby="right-now" className="flex h-full flex-col rounded-[16px] border border-hairline bg-panel p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="right-now" className="font-display text-[17px] font-semibold tracking-[-0.015em] text-ink">Right now</h2>
        <Link href="/intelligence" className="inline-flex items-center gap-1 rounded-[6px] text-[14px] font-medium text-accent hover:underline">
          Impact analysis <ArrowRight size={14} aria-hidden />
        </Link>
      </div>
      <div role="status" aria-live="polite" className="mt-3">
        {sum.isLoading && <Skeleton className="h-7 w-64" />}
        {sum.error && <ErrorState error={sum.error} compact onRetry={() => void sum.refetch()} />}
        {s && (
          <p className="text-[22px] font-semibold leading-snug tracking-[-0.025em] text-ink">
            {s.lead}
            {s.critical ? (
              <>
                {", "}
                <span className="text-danger">{s.critical} critical</span>
              </>
            ) : null}
            .{" "}<span className="block text-[15px] font-normal tracking-normal text-muted">{s.tail}</span>
          </p>
        )}
      </div>
      {list.isLoading && <div className="mt-4"><LoadingBlock label="Loading open incidents" rows={3} /></div>}
      {list.error && <div className="mt-4"><ErrorState error={list.error} compact onRetry={() => void list.refetch()} /></div>}
      {open.length > 0 && (
        <ul className="-mx-2.5 mt-4 divide-y divide-[color:var(--hairline)]">
          {open.map((i) => {
            const impact = describeImpact(i, ix);
            const opened = formatOpened(i.opened_at);
            return (
              <li key={i.incident_id}>
                <Link href={investigateHref(i.incident_id)} className="group flex gap-3 rounded-[10px] px-2.5 py-3 transition-colors duration-150 hover:bg-hover">
                  <span aria-hidden className="mt-[7px] size-2 shrink-0 rounded-full" style={{ background: severityFill(i.severity) }} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium leading-snug text-ink">{impact.title ?? i.incident_id}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px] text-muted">
                      <span className="font-medium" style={{ color: severityInk(i.severity) }}>{cap(String(i.severity ?? "unknown"))}</span>
                      <span aria-hidden>·</span>
                      <span className="font-mono text-[12.5px]">{i.incident_id}</span>
                      <span aria-hidden>·</span>
                      <span>{String(i.status ?? "").toLowerCase()}{opened ? ` since ${opened}` : ""}</span>
                    </span>
                    <span className="mt-1 block text-[13.5px] leading-snug text-body">{impactSentence(impact)}</span>
                  </span>
                  <ArrowRight size={15} aria-hidden className="mt-1 shrink-0 text-faint transition-[transform,color] duration-150 group-hover:translate-x-0.5 group-hover:text-accent" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {list.data && open.length === 0 && <p className="mt-3 text-[15px] text-body">Nothing is open. Resolved incidents stay in the investigation history.</p>}
    </section>
  );
}
