"use client";

import { ArrowRight, Boxes, Compass, Network, Radar } from "lucide-react";
import Link from "next/link";

import { useIncidents, useIncidentSummary } from "@/lib/api/hooks";

import { startTour } from "../onboarding/Tour";
import { Term } from "../ui/canvas";
import { cx } from "../ui/cx";
import { Skeleton } from "../ui/primitives";
import { ErrorState, ProvenanceBar } from "../ui/states";
import { investigateHref, mostSevere, statusParts } from "./derive";

export const QUESTIONS = [
  { href: "/explorer", title: "How is everything connected?", hint: "The ontology as a live map, open incidents flagged", icon: Network },
  { href: "/intelligence", title: "What does an incident affect?", hint: "Follow one to its owners and resources", icon: Radar },
  { href: "/studio/compare", title: "Has a metric definition changed?", hint: "Compare two Ossie model versions", icon: Boxes },
] as const;

const ctaBase =
  "inline-flex h-11 items-center justify-center gap-1.5 rounded-full px-4 text-[13.5px] font-medium transition-[background,box-shadow,filter,transform] duration-150 active:scale-[0.98] sm:h-[38px]";

/**
 * The first thing a visitor reads under the page title: one live sentence about incidents,
 * where it came from, and the two ways in (a guided tour, or straight to the worst incident).
 */
export function Hero() {
  const sum = useIncidentSummary();
  const list = useIncidents();
  const worst = mostSevere(list.data?.incidents);
  const m = sum.data?.metrics;
  const s = m ? statusParts(m) : null;

  return (
    <div className="relative overflow-hidden rounded-[20px] border border-hairline bg-panel shadow-[var(--shadow-2)]">
      <span aria-hidden className="rv-grad-bg absolute inset-x-0 top-0 h-[3px]" />
      <div className="relative grid gap-6 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
            <span aria-hidden className="relative flex size-2">
              {s && s.open > 0 && <span className="absolute inline-flex size-full animate-ping rounded-full bg-danger-fill opacity-50 motion-reduce:hidden" />}
              <span className={cx("relative inline-flex size-2 rounded-full", s && s.open > 0 ? "bg-danger-fill" : "bg-verified-fill")} />
            </span>
            Demonstration scenario · IT operations, live
          </p>
          {sum.isLoading && (
            <div className="mt-3 space-y-2.5" role="status" aria-live="polite">
              <span className="sr-only">Loading the incident summary…</span>
              <Skeleton className="h-7 w-[min(520px,100%)]" />
              <Skeleton className="h-4 w-60" />
            </div>
          )}
          {sum.error && (
            <div className="mt-3">
              <ErrorState error={sum.error} onRetry={() => void sum.refetch()} />
            </div>
          )}
          {s && sum.data && (
            <div role="status" aria-live="polite">
              <p className="mt-2 font-display text-[22px] font-semibold leading-snug tracking-[-0.02em] text-ink sm:text-[27px]">
                {s.lead}
                {s.critical ? (
                  <>
                    {", "}
                    <span className="text-danger">{s.critical} critical</span>
                  </>
                ) : null}
                .<span className="font-normal text-muted"> {s.tail}</span>
              </p>
              <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-body">
                Counted straight from the incident records with one shared, governed definition of each number, so every page
                and system gives the same answer. Each figure carries its{" "}
                <Term id="provenance">source</Term>.
              </p>
              <ProvenanceBar provenance={sum.data.provenance} compact className="mt-3" />
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2 lg:flex-col lg:items-stretch">
          {worst ? (
            <Link href={investigateHref(worst.incident_id)} className={cx(ctaBase, "bg-ink text-bg shadow-[var(--shadow-1)] hover:brightness-125")}>
              Investigate the most severe incident <ArrowRight size={15} aria-hidden />
            </Link>
          ) : (
            <Link href="/intelligence" className={cx(ctaBase, "bg-ink text-bg shadow-[var(--shadow-1)] hover:brightness-125")}>
              Open the investigation <ArrowRight size={15} aria-hidden />
            </Link>
          )}
          <button type="button" onClick={startTour} className={cx(ctaBase, "border border-hairline bg-panel text-ink shadow-[var(--shadow-1)] hover:border-hairline-strong hover:bg-recessed")}>
            <Compass size={15} aria-hidden /> Start the guided tour
          </button>
        </div>
      </div>
      <nav aria-label="Start with a question" className="relative border-t border-hairline bg-recessed/50 px-5 py-4 sm:px-7">
        <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Start with a question</p>
        <ul className="grid gap-2 md:grid-cols-3">
          {QUESTIONS.map(({ href, title, hint, icon: Icon }) => (
            <li key={href} className="min-w-0">
              <Link
                href={href}
                className="group flex h-full min-h-11 items-center gap-3 rounded-[12px] border border-hairline bg-panel px-3 py-2.5 shadow-[var(--shadow-1)] transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-px hover:border-hairline-strong hover:shadow-[var(--shadow-2)]"
              >
                <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-accent-soft text-accent">
                  <Icon size={16} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-medium leading-snug text-ink">{title}</span>
                  <span className="block text-[12px] leading-snug text-muted">{hint}</span>
                </span>
                <ArrowRight size={15} aria-hidden className="shrink-0 text-muted transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-accent" />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
