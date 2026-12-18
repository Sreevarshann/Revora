"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { useGraph, useIncidentSummary, useNativeSummary } from "@/lib/api/hooks";
import { classCounts } from "@/lib/graph/legend";

import { ClassBadge } from "../explorer/ClassBadge";
import { AnimatedNumber } from "../ui/canvas";
import { cx } from "../ui/cx";
import { Skeleton } from "../ui/primitives";
import { ErrorState, ProvenanceBar } from "../ui/states";
import { statusParts } from "./derive";
import { agreement } from "./TrustTile";

function Item({ label, value, note, icon, href, tone }: { label: string; value?: number; note?: ReactNode; icon?: ReactNode; href: string; tone?: "danger" }) {
  return (
    // dt/dd must be direct children of the div, so the link lives in the label and stretches over the card.
    <div className="group relative min-w-0 py-1">
      <dt className="flex items-center gap-1.5 text-[13.5px] text-muted group-hover:text-ink">
        {icon}
        <Link href={href} className="rounded-[6px] outline-offset-4 after:absolute after:inset-0 after:content-['']">{label}</Link>
      </dt>
      <dd className="mt-2 text-[34px] font-semibold leading-none tracking-[-0.04em] text-ink">
        {value === undefined ? <Skeleton className="h-8 w-10" /> : <AnimatedNumber value={value} />}
      </dd>
      <dd className={cx("mt-2 min-h-[20px] text-[13.5px]", tone === "danger" ? "text-danger" : "text-muted")}>{note}</dd>
    </div>
  );
}

/** The live estate at a glance: one strip, one source line, no floating cards. */
export function Snapshot() {
  const graph = useGraph();
  const sum = useIncidentSummary();
  const live = Boolean(sum.data && sum.data.computation !== "fixture" && sum.data.provenance.source === "snowflake");
  const nativeQ = useNativeSummary(live);
  const native = nativeQ.data;
  const agree = native ? agreement(native) : null;
  // A live check that failed is reported as failed, never left looking like it is still loading.
  const failed = live && Boolean(nativeQ.error);
  const counts = new Map((graph.data ? classCounts(graph.data.nodes) : []).map((c) => [c.className, c.count]));
  const s = sum.data ? statusParts(sum.data.metrics) : null;
  const n = (cls: string) => (graph.data ? counts.get(cls) ?? 0 : undefined);

  return (
    <section aria-label="The estate right now" className="border-y border-hairline py-7">
      {graph.error ? (
        <ErrorState error={graph.error} compact onRetry={() => void graph.refetch()} />
      ) : (
        <dl className="grid grid-cols-2 gap-x-8 gap-y-7 sm:grid-cols-3 lg:grid-cols-5 lg:divide-x lg:divide-[color:var(--hairline)] lg:[&>div:not(:first-child)]:pl-8">
          <Item label="Departments" value={n("Department")} icon={<ClassBadge cls="Department" size={16} />} href="/explorer" note="Own applications" />
          <Item label="Applications" value={n("Application")} icon={<ClassBadge cls="Application" size={16} />} href="/explorer" note="Run on cloud resources" />
          <Item label="Cloud resources" value={n("CloudResource")} icon={<ClassBadge cls="CloudResource" size={16} />} href="/explorer" note="Compute, data, queues" />
          <Item
            label="Incidents"
            value={n("Incident")}
            icon={<ClassBadge cls="Incident" size={16} />}
            href="/intelligence"
            tone={s && s.critical > 0 ? "danger" : undefined}
            note={s ? (s.open === 0 ? "None open" : `${s.open} open${s.critical ? ` · ${s.critical} critical` : ""}`) : null}
          />
          <Item
            label="Governed metrics"
            value={sum.data ? Object.keys(sum.data.metrics).length : undefined}
            href="/governance#reconciliation"
            note={agree ? `${agree.agree} of ${agree.total} match CORE` : failed ? "Check failed: see Trust Centre" : sum.data && !live ? "Reconciled when live" : null}
          />
        </dl>
      )}
      {graph.data && <ProvenanceBar provenance={graph.data.provenance} compact className="mt-6" />}
    </section>
  );
}
