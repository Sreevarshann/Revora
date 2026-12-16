"use client";

import { ArrowRight, Check, CircleAlert, ShieldCheck } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";

import { useIncidentSummary, useNativeSummary } from "@/lib/api/hooks";
import type { NativeMetrics } from "@/lib/api/types";

import { AnimatedNumber, ByMode, Evidence, Term, Tile, useMotionPresets } from "../ui/canvas";
import { cx } from "../ui/cx";
import { Chip, Mono, Skeleton } from "../ui/primitives";
import { ErrorState, ProvenanceBar } from "../ui/states";

const humanize = (k: string) => k.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

/** Per-metric agreement between the native semantic view and the CORE SQL calculation. */
export function agreement(n: NativeMetrics) {
  const keys = [...new Set([...Object.keys(n.metrics), ...Object.keys(n.reconciliation.core_metrics)])].sort();
  const rows = keys.map((k) => {
    const native = n.metrics[k];
    const core = n.reconciliation.core_metrics[k];
    return { key: k, native, core, equal: native !== undefined && native === core };
  });
  const agree = rows.filter((r) => r.equal).length;
  // The server's own difference list wins if it reports more than the values show.
  const differ = Math.max(Object.keys(n.reconciliation.differences ?? {}).length, rows.length - agree);
  return { rows, agree, total: rows.length, differ };
}

/** Verify: does Snowflake's governed semantic view give the same numbers as direct SQL? */
export function TrustTile() {
  const sum = useIncidentSummary();
  // Ask Snowflake's semantic view only when the summary itself came from Snowflake: the fixture
  // backend has no semantic view and answers 503 by design, so the request would only fail.
  const live = Boolean(sum.data && sum.data.computation !== "fixture" && sum.data.provenance.source === "snowflake");
  const native = useNativeSummary(live);
  const { reduce } = useMotionPresets();
  const onFixture = sum.data?.provenance.source === "fixture";
  const a = native.data ? agreement(native.data) : null;
  const waiting = sum.isLoading || (live && native.isLoading);
  const err = waiting || !live ? null : native.error;

  return (
    <Tile
      className="h-full"
      eyebrow="Verify"
      icon={<ShieldCheck size={15} />}
      title={<ByMode guided="Can these numbers be trusted?" expert="Governed metric reconciliation" />}
      actions={
        <Link href="/governance#reconciliation" className="inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-[12.5px] font-medium text-accent hover:bg-accent-soft sm:min-h-8">
          Full check <ArrowRight size={13} aria-hidden />
        </Link>
      }
    >
      <div aria-live="polite">
        {waiting && (
          <div className="space-y-2.5" role="status">
            <span className="sr-only">Asking Snowflake through the semantic view…</span>
            <Skeleton className="h-8 w-56" />
            <Skeleton className="w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        )}

        {!waiting && onFixture && (
          <div className="rounded-[14px] border border-hairline bg-recessed p-4" data-testid="native-check">
            <p className="text-[14px] font-medium text-ink">No agreement check on this backend</p>
            <p className="mt-1 text-[13px] leading-relaxed text-body">
              This backend serves the labelled local data set, which has no Snowflake <Term id="semantic-view">semantic view</Term> to compare
              against. Revora does not simulate the check; it runs when the backend reads from Snowflake.
            </p>
          </div>
        )}
        {err && <ErrorState error={err} compact onRetry={() => void native.refetch()} />}

        {native.data && a && (
          <div data-testid="native-check">
            <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
              <p className="font-display text-[30px] font-semibold leading-none tracking-[-0.03em] text-ink">
                <AnimatedNumber value={a.agree} /> of <span className="tnum">{a.total}</span> metrics agree
              </p>
              <Chip tone={native.data.reconciliation.equal ? "verified" : "warning"}>
                {native.data.reconciliation.equal ? <Check size={12} aria-hidden /> : <CircleAlert size={12} aria-hidden />}
                {native.data.reconciliation.equal ? "Native semantic view agrees with CORE" : `${a.differ} metric${a.differ === 1 ? " differs" : "s differ"} from CORE`}
              </Chip>
            </div>
            <p className="mt-2.5 text-[13.5px] leading-relaxed text-body">
              Snowflake answered the incident metrics twice: once through the governed <Term id="semantic-view">semantic view</Term>, once with
              direct SQL on the CORE tables. <Term id="reconciliation">Reconciliation</Term> compares the two answers metric by metric
              {native.data.reconciliation.equal ? ", and every one matched." : ". The ones that differ are flagged below."}
            </p>

            <ul className="mt-4 grid grid-cols-2 gap-1.5 sm:grid-cols-4" aria-label="Metric agreement">
              {a.rows.map((r, i) => (
                <motion.li
                  key={r.key}
                  initial={reduce ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={reduce ? { duration: 0 } : { duration: 0.3, delay: 0.05 * i, ease: [0.16, 1, 0.3, 1] }}
                  className={cx("min-w-0 rounded-[12px] border px-2.5 py-2", r.equal ? "border-hairline bg-recessed/60" : "border-transparent bg-warning-soft")}
                >
                  <span className="flex items-center justify-between gap-1">
                    <span className="tnum font-display text-[17px] font-semibold leading-none text-ink">{r.native ?? "–"}</span>
                    {r.equal ? (
                      <Check size={14} className="text-verified" role="img" aria-label="matches" />
                    ) : (
                      <CircleAlert size={14} className="text-warning" role="img" aria-label={`differs: CORE says ${r.core ?? "nothing"}`} />
                    )}
                  </span>
                  <span className="mt-1 block text-[11.5px] leading-snug text-muted" title={humanize(r.key)}>{humanize(r.key)}</span>
                </motion.li>
              ))}
            </ul>

            <Evidence className="mt-4" summary={native.data.query_id ? `query ${native.data.query_id.slice(0, 13)}…` : undefined}>
              <dl className="grid gap-2.5 text-[12.5px]">
                <div>
                  <dt className="text-muted">Semantic view</dt>
                  <dd><Mono className="break-all">{native.data.semantic_view}</Mono></dd>
                </div>
                <div>
                  <dt className="text-muted">Native query ID</dt>
                  <dd><Mono className="break-all">{native.data.query_id ? `Snowflake query ${native.data.query_id}` : "none returned"}</Mono></dd>
                </div>
                <div>
                  <dt className="text-muted">CORE SQL query ID</dt>
                  <dd><Mono className="break-all">{native.data.reconciliation.core_query_id ?? "none returned"}</Mono></dd>
                </div>
                <div>
                  <dt className="text-muted">Statement</dt>
                  <dd>
                    <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-words rounded-[10px] bg-panel p-2.5 font-mono text-[11.5px] leading-relaxed text-ink">{native.data.statement}</pre>
                  </dd>
                </div>
              </dl>
              <ProvenanceBar provenance={native.data.provenance} compact className="mt-3" />
            </Evidence>
          </div>
        )}
      </div>
    </Tile>
  );
}
