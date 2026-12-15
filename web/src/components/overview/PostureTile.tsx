"use client";

import { ArrowRight, CircleAlert } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { useGraph, useIncidents, useIncidentSummary } from "@/lib/api/hooks";

import { AnimatedNumber, ByMode, severityFill, severityInk, Tile, useMotionPresets } from "../ui/canvas";
import { cx } from "../ui/cx";
import { LoadingBlock, Skeleton } from "../ui/primitives";
import { ErrorState } from "../ui/states";
import { arcPath, describeImpact, impactSentence, indexGraph, investigateHref, openIncidents, ringArcs, severitySlices, type Severity, type SeveritySlice } from "./derive";

const cap = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

function formatOpened(v: string | null | undefined): string | null {
  if (!v) return null;
  const d = new Date(String(v).replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return String(v);
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(d);
}

/** Severity of every recorded incident as a segmented ring; hovering or focusing a level explains it. */
function SeverityRing({ slices }: { slices: SeveritySlice[] }) {
  const { reduce } = useMotionPresets();
  const [hover, setHover] = useState<Severity | null>(null);
  const [pinned, setPinned] = useState<Severity | null>(null);
  const active = hover ?? pinned;
  const total = slices.reduce((a, s) => a + s.total, 0);
  const arcs = ringArcs(slices);
  const cur = slices.find((s) => s.severity === active);
  const C = 80;
  const R = 62;

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
      <div className="relative size-[156px] shrink-0">
        <svg viewBox="0 0 160 160" className="size-full" role="img"
          aria-label={`Severity of ${total} recorded incidents: ${slices.map((s) => `${s.total} ${s.severity.toLowerCase()}`).join(", ")}`}>
          <circle cx={C} cy={C} r={R} fill="none" stroke="var(--bg-recessed)" strokeWidth={16} />
          {arcs.map((a, i) => {
            const dim = active && active !== a.severity;
            return (
              <motion.path
                key={a.severity}
                d={arcPath(C, R, a.start, a.end)}
                fill="none"
                stroke={severityFill(a.severity)}
                strokeWidth={active === a.severity ? 20 : 16}
                initial={reduce ? false : { pathLength: 0 }}
                animate={{ pathLength: 1, opacity: dim ? 0.28 : 1 }}
                transition={reduce ? { duration: 0 } : { pathLength: { duration: 0.7, delay: 0.1 + i * 0.12, ease: [0.16, 1, 0.3, 1] }, opacity: { duration: 0.18 } }}
                onMouseEnter={() => setHover(a.severity)}
                onMouseLeave={() => setHover(null)}
                onClick={() => setPinned((p) => (p === a.severity ? null : a.severity))}
                className="cursor-pointer transition-[stroke-width] duration-200"
              />
            );
          })}
        </svg>
        <div aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="font-display text-[34px] font-semibold leading-none tracking-[-0.03em]" style={{ color: cur ? severityInk(cur.severity) : "var(--text)" }}>
              <AnimatedNumber value={cur ? cur.total : total} />
            </p>
            <p className="mt-1 text-[11.5px] text-muted">{cur ? `${cur.severity.toLowerCase()}` : "recorded"}</p>
          </div>
        </div>
      </div>
      <div className="w-full min-w-0 flex-1">
        <ul className="grid grid-cols-2 gap-1.5" aria-label="Incidents by severity">
          {slices.map((s) => (
            <li key={s.severity}>
              <button
                type="button"
                aria-pressed={pinned === s.severity}
                onMouseEnter={() => setHover(s.severity)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(s.severity)}
                onBlur={() => setHover(null)}
                onClick={() => setPinned((p) => (p === s.severity ? null : s.severity))}
                className={cx(
                  "flex min-h-11 w-full items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-left text-[12.5px] transition-colors sm:min-h-0",
                  active === s.severity ? "bg-recessed" : "hover:bg-recessed",
                )}
              >
                <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: severityFill(s.severity) }} />
                <span className="flex-1 text-body">{cap(s.severity)}</span>
                <span className="tnum font-semibold text-ink">{s.total}</span>
              </button>
            </li>
          ))}
        </ul>
        <p aria-live="polite" className="mt-2.5 min-h-[40px] text-[12.5px] leading-snug text-body">
          {cur ? (
            <>
              <span className="font-medium" style={{ color: severityInk(cur.severity) }}>{cap(cur.severity)}:</span> {cur.total} of {total} recorded incident{total === 1 ? "" : "s"}
              {cur.open !== null && <>, {cur.open === 0 ? "none" : cur.open} still open</>}.
            </>
          ) : (
            <span className="text-muted">Point at or focus a severity to see how many of each kind are still open.</span>
          )}
        </p>
      </div>
    </div>
  );
}

/** Discover: how severe things are, and the open incidents with what each one affects. */
export function PostureTile() {
  const sum = useIncidentSummary();
  const list = useIncidents();
  const graph = useGraph();
  const ix = useMemo(() => (graph.data ? indexGraph(graph.data) : null), [graph.data]);
  const open = openIncidents(list.data?.incidents);
  const slices = sum.data ? severitySlices(sum.data.metrics, list.data?.incidents) : null;

  return (
    <Tile
      className="h-full"
      eyebrow="Discover"
      icon={<CircleAlert size={15} />}
      title={<ByMode guided="What needs attention" expert="Incident posture" />}
      actions={
        <Link href="/intelligence" className="inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-[12.5px] font-medium text-accent hover:bg-accent-soft sm:min-h-8">
          Investigate <ArrowRight size={13} aria-hidden />
        </Link>
      }
    >
      {sum.isLoading && (
        <div className="flex items-center gap-5" aria-hidden>
          <div className="rv-skeleton size-[156px] shrink-0 !rounded-full" />
          <div className="flex-1 space-y-2"><Skeleton /><Skeleton className="w-2/3" /></div>
        </div>
      )}
      {sum.error && <ErrorState error={sum.error} compact onRetry={() => void sum.refetch()} />}
      {slices && <SeverityRing slices={slices} />}

      <section aria-labelledby="right-now" className="mt-5 border-t border-hairline pt-4">
        <div className="flex items-baseline justify-between gap-3">
          <h3 id="right-now" className="font-display text-[14px] font-semibold tracking-[-0.01em] text-ink">Right now</h3>
          {list.data && <p className="text-[12px] text-muted">{open.length === 0 ? "Nothing open" : `${open.length} open, most severe first`}</p>}
        </div>
        {list.isLoading && <div className="mt-3"><LoadingBlock label="Loading open incidents" rows={3} /></div>}
        {list.error && <div className="mt-3"><ErrorState error={list.error} compact onRetry={() => void list.refetch()} /></div>}
        {list.data && open.length === 0 && <p className="mt-2 text-[13px] text-body">No incidents are open. Resolved incidents stay in the investigation history.</p>}
        {open.length > 0 && (
          <ul className="mt-2 space-y-1">
            {open.map((i) => {
              const impact = describeImpact(i, ix);
              const opened = formatOpened(i.opened_at);
              return (
                <li key={i.incident_id}>
                  <Link
                    href={investigateHref(i.incident_id)}
                    className="group relative flex gap-3 rounded-[12px] px-2.5 py-2.5 transition-colors hover:bg-recessed"
                  >
                    <span aria-hidden className="mt-1 h-[calc(100%-8px)] w-[3px] shrink-0 self-stretch rounded-full" style={{ background: severityFill(i.severity) }} />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px]">
                        <span className="font-semibold" style={{ color: severityInk(i.severity) }}>{cap(String(i.severity ?? "unknown"))}</span>
                        <span className="font-mono text-[11.5px] text-muted">{i.incident_id}</span>
                        <span className="text-muted">· {String(i.status ?? "").toLowerCase()}{opened ? ` since ${opened}` : ""}</span>
                      </span>
                      {impact.title && <span className="mt-0.5 block text-[13.5px] font-medium leading-snug text-ink">{impact.title}</span>}
                      <span className={cx("block text-[12.5px] leading-snug text-body", !impact.title && "mt-0.5")}>{impactSentence(impact)}</span>
                    </span>
                    <ArrowRight size={15} aria-hidden className="mt-1 shrink-0 text-faint transition-[transform,color] duration-200 group-hover:translate-x-0.5 group-hover:text-accent" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </Tile>
  );
}
