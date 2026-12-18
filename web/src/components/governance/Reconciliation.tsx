"use client";

import { Check, CircleAlert, Scale } from "lucide-react";

import { useIncidentSummary, useNativeSummary } from "@/lib/api/hooks";

import { AnimatedNumber, Evidence, GuidedNote, Term, Tile } from "../ui/canvas";
import { Clamp, LoadingBlock, Mono } from "../ui/primitives";
import { ErrorState, ProvenanceBar } from "../ui/states";

import { humanizeKey, isLiveSummary, metricRows, reconciliationVerdict } from "./logic";
import { CodeBlock, EvidenceRow, GrowBar, SubHeading, VerdictLine } from "./ui";

/**
 * The native semantic view is queried only when the summary itself comes from Snowflake: on
 * fixture data the backend deliberately has no simulated semantic-view answer (it would 503).
 */
export function useReconciliation() {
  const summary = useIncidentSummary();
  const live = isLiveSummary(summary.data);
  const native = useNativeSummary(live);
  return { summary, native, live, verdict: reconciliationVerdict(summary.data, native.data) };
}

export function ReconciliationSection() {
  const { summary, native, live, verdict } = useReconciliation();
  const rows = native.data ? metricRows(native.data) : [];
  const max = Math.max(1, ...rows.flatMap((r) => [r.native ?? 0, r.core ?? 0]));
  const agree = rows.filter((r) => r.agree).length;
  return (
    <div data-tour="reconciliation" className="scroll-mt-24" id="reconciliation">
      <Tile title="Do the governed numbers agree?" eyebrow="Metric reconciliation" icon={<Scale size={15} />}>
        <div className="space-y-4">
          <Clamp className="max-w-3xl text-[15px] leading-relaxed text-body">
            Revora answers each incident metric twice: once through Snowflake&rsquo;s <Term id="semantic-view">semantic view</Term>, and once
            with plain SQL on the source table. <Term id="reconciliation">Reconciliation</Term> compares the two. If a definition drifted in
            either place, the numbers would differ here.
          </Clamp>

          <div aria-live="polite" className="space-y-4">
            {summary.isLoading && <LoadingBlock label="Loading the metric summary" rows={3} />}
            {summary.error && <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />}

            {summary.data && !live && (
              <div className="space-y-3">
                {verdict && <VerdictLine verdict={verdict} large />}
                <p className="max-w-3xl text-[14.5px] leading-relaxed text-body">
                  This copy of Revora is running on labelled fixture data, so there is no Snowflake semantic view to ask. The backend
                  deliberately returns no simulated answer, so nothing is compared and no agreement is claimed. The fixture calculation is shown
                  below for reference only.
                </p>
                <ProvenanceBar provenance={summary.data.provenance} compact />
                <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4" aria-label="Fixture metric values">
                  {Object.entries(summary.data.metrics).map(([k, v]) => (
                    <li key={k} className="flex items-baseline justify-between gap-3 rounded-[12px] bg-recessed px-3 py-2 text-[14px]">
                      <span className="text-body">{humanizeKey(k)}</span>
                      <span className="tnum font-display font-semibold text-ink">{v}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {live && native.isLoading && <LoadingBlock label="Asking the Snowflake semantic view" rows={4} />}
            {native.error && <ErrorState error={native.error} onRetry={() => void native.refetch()} />}

            {native.data && verdict && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <VerdictLine verdict={verdict} large />
                  <p className="tnum font-display text-[34px] font-semibold leading-none tracking-[-0.03em] text-ink" aria-label={`${agree} of ${rows.length} metrics agree`}>
                    <AnimatedNumber value={agree} />
                    <span className="text-faint">/{rows.length}</span>
                  </p>
                </div>
                <ProvenanceBar provenance={native.data.provenance} compact />
                <GuidedNote>
                  Each row shows one number computed two independent ways. The two bars should be the same length; the mark on the right says
                  whether they are.
                </GuidedNote>
                <ul className="grid gap-x-6 gap-y-3 md:grid-cols-2" aria-label="Metric comparison">
                  {rows.map((r, i) => (
                    <li key={r.key} className="min-w-0 rounded-[14px] border border-hairline px-3.5 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="min-w-0 truncate text-[14.5px] font-medium text-ink" title={r.key}>{humanizeKey(r.key)}</span>
                        {r.agree ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-verified-soft px-2 py-0.5 text-[12.5px] font-semibold text-verified">
                            <Check size={12} aria-hidden /> agree
                          </span>
                        ) : (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-[12.5px] font-semibold text-danger">
                            <CircleAlert size={12} aria-hidden /> differ
                          </span>
                        )}
                      </div>
                      <dl className="mt-2 grid grid-cols-[5.5rem_minmax(0,1fr)_2.5rem] items-center gap-x-2 gap-y-1.5 text-[13px]">
                        <dt className="text-muted">Semantic view</dt>
                        <dd className="contents">
                          <GrowBar value={r.native ?? 0} max={max} fill="var(--accent-fill)" delay={0.04 * i} />
                          <span className="tnum text-right font-semibold text-ink">{r.native ?? "–"}</span>
                        </dd>
                        <dt className="text-muted">CORE SQL</dt>
                        <dd className="contents">
                          <GrowBar value={r.core ?? 0} max={max} fill="var(--text-faint)" delay={0.04 * i + 0.12} />
                          <span className="tnum text-right font-semibold text-ink">{r.core ?? "–"}</span>
                        </dd>
                      </dl>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {(native.data || summary.data) && (
            <Evidence title="Show the queries and definitions" summary={native.data ? "query IDs, SQL and metric expressions" : "metric expressions"}>
              <div className="space-y-4">
                {native.data && (
                  <>
                    <dl className="grid gap-3 sm:grid-cols-2">
                      <EvidenceRow label="Semantic view">{native.data.semantic_view}</EvidenceRow>
                      <EvidenceRow label="Computation">{native.data.computation}</EvidenceRow>
                      <EvidenceRow label="Semantic view query ID">{native.data.query_id ?? "none returned"}</EvidenceRow>
                      <EvidenceRow label="CORE SQL query ID">{native.data.reconciliation.core_query_id ?? "none returned"}</EvidenceRow>
                    </dl>
                    <div>
                      <SubHeading className="mb-1.5">Semantic view statement</SubHeading>
                      <CodeBlock label="Semantic view statement">{native.data.statement}</CodeBlock>
                    </div>
                    {Object.keys(native.data.reconciliation.differences).length > 0 && (
                      <div>
                        <SubHeading className="mb-1.5">Differences (semantic view, CORE)</SubHeading>
                        <CodeBlock>{JSON.stringify(native.data.reconciliation.differences, null, 2)}</CodeBlock>
                      </div>
                    )}
                  </>
                )}
                {summary.data && (
                  <div className="space-y-2">
                    <SubHeading>CORE metric expressions</SubHeading>
                    <p className="text-[13.5px] text-muted">
                      From <Mono>{summary.data.semantic_model}</Mono>. {summary.data.computed_by}
                    </p>
                    <dl className="space-y-2">
                      {Object.entries(summary.data.definitions).map(([k, expr]) => (
                        <div key={k} className="min-w-0">
                          <dt className="font-mono text-[12.5px] font-semibold text-ink">{k}</dt>
                          <dd className="mt-0.5 break-words font-mono text-[12.5px] text-body">{expr}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}
              </div>
            </Evidence>
          )}
        </div>
      </Tile>
    </div>
  );
}
