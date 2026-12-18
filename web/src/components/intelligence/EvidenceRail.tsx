"use client";

import { AlertTriangle } from "lucide-react";

import type { InsightPath, Provenance } from "@/lib/api/types";

import { Evidence, Term } from "../ui/canvas";
import { Chip, Mono } from "../ui/primitives";
import { ProvenanceBar } from "../ui/states";
import { evidenceSources, type EvidenceItem, type TraceEdge, uniqueSteps } from "./trace";

const short = (s: string) => s.replace(/^REVORA_DB\./, "");

export function EvidenceChips({ evidence }: { evidence: EvidenceItem[] }) {
  if (!evidence.length) return <span className="text-[12.5px] text-muted">No evidence row returned.</span>;
  return (
    <ul className="flex flex-wrap gap-1" aria-label="Evidence sources">
      {evidence.map((e, i) => (
        <li key={`${e.source}-${e.detail ?? ""}-${i}`}>
          <span title={`${e.kind}: ${e.source}${e.detail ? ` (${e.detail})` : ""}`} className="inline-flex max-w-full items-center gap-1 rounded-[6px] bg-recessed px-1.5 py-0.5 font-mono text-[12px] text-body">
            <span className="truncate">{short(e.source)}</span>
            {e.detail && <span className="text-muted">· {e.detail}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The complementary "Evidence" region: the relationship steps behind every arrow, how each
 * number was calculated, the governed metric definition, missing inputs and provenance.
 * The source names and metric definition stay visible as summary lines; the full detail sits
 * in Evidence panels (collapsed in Guided mode, open in Expert mode).
 */
export function EvidenceRail({ paths, mapEdges, calculation, metric, gaps = [], provenance }: {
  paths: InsightPath[];
  mapEdges: TraceEdge[];
  calculation: string[];
  metric: string;
  gaps?: string[];
  provenance: Provenance;
}) {
  const steps = uniqueSteps(paths);
  const sources = evidenceSources([...steps.map((s) => s.step), ...mapEdges]);
  const qids = provenance.query_ids ?? [];
  return (
    <aside aria-label="Evidence" className="min-w-0 space-y-4 rounded-[16px] border border-hairline bg-panel p-5 sm:p-6 xl:sticky xl:top-[76px]">
      <div>
        <h2 className="font-display text-[17px] font-semibold tracking-[-0.015em] text-ink">Why we know</h2>
        <p className="mt-1 text-[14px] leading-relaxed text-muted">Every arrow and number traces to a recorded row.</p>
      </div>

      <dl className="space-y-3 text-[14px]">
        <div>
          <dt className="text-[13px] font-medium text-muted">
            <Term id="governed-metric">Governed definition</Term>
          </dt>
          <dd className="mt-0.5 break-words text-ink">{metric}</dd>
        </div>
        <div>
          <dt className="text-[13px] font-medium text-muted">Read from</dt>
          <dd className="mt-1">
            {sources.length ? (
              <ul className="flex flex-wrap gap-1" aria-label="Source objects">
                {sources.map((s) => <li key={s}><Chip className="max-w-full font-mono !text-[11.5px]"><span className="truncate">{short(s)}</span></Chip></li>)}
              </ul>
            ) : (
              <span className="text-muted">No relationships were traversed.</span>
            )}
          </dd>
        </div>
      </dl>

      {gaps.length > 0 && (
        <div role="note" className="rounded-[12px] bg-warning-soft px-3.5 py-3 text-[14px] text-body">
          <p className="flex items-center gap-1.5 font-medium text-warning"><AlertTriangle size={14} aria-hidden /> Missing inputs ({gaps.length})</p>
          <ul className="mt-1 list-disc space-y-1 pl-4">{gaps.map((g) => <li key={g}>{g}</li>)}</ul>
        </div>
      )}

      <Evidence title="Relationship steps" summary={`${steps.length + mapEdges.length} recorded`}>
        {steps.length === 0 && mapEdges.length === 0 ? (
          <p className="text-[13.5px] text-muted">No relationships were traversed.</p>
        ) : (
          <ol className="space-y-3">
            {steps.map(({ step, purposes }) => (
              <li key={step.edge_id} className="min-w-0">
                <p className="text-[13px] font-medium text-muted">{purposes.join(" · ")}</p>
                <p className="mt-0.5 break-words text-[13.5px] text-ink">{step.statement}</p>
                <div className="mt-1"><EvidenceChips evidence={step.evidence} /></div>
              </li>
            ))}
            {mapEdges.map((e) => (
              <li key={e.id} className="min-w-0">
                <p className="text-[13px] font-medium text-muted">from the relationship map</p>
                <p className="mt-0.5 break-words text-[13.5px] text-ink">{e.statement}</p>
                <div className="mt-1"><EvidenceChips evidence={e.evidence} /></div>
              </li>
            ))}
          </ol>
        )}
      </Evidence>

      <Evidence title="Calculation" summary={`${calculation.length} rules`}>
        <ol className="list-decimal space-y-1.5 pl-4 text-[13.5px]">
          {calculation.map((c) => <li key={c}>{c}</li>)}
        </ol>
        <p className="mt-3 text-[13px] text-muted">Semantic metric: <span className="text-ink">{metric}</span></p>
      </Evidence>

      <Evidence title="Source evidence" summary={provenance.source === "fixture" ? "fixture data" : "Snowflake"}>
        <ProvenanceBar provenance={provenance} />
        <dl className="mt-3 space-y-2 text-[13.5px]">
          <div>
            <dt className="text-muted">Generated</dt>
            <dd className="tnum text-ink">{new Date(provenance.generated_at).toLocaleString()}</dd>
          </div>
          <div>
            <dt className="text-muted">Query IDs</dt>
            <dd>
              {qids.length ? (
                <ul className="space-y-0.5">{qids.map((q) => <li key={q}><Mono className="break-all text-[12.5px]">{q}</Mono></li>)}</ul>
              ) : (
                <span className="text-body">None returned for this answer.</span>
              )}
            </dd>
          </div>
          {(provenance.notes ?? []).length > 0 && (
            <div>
              <dt className="text-muted">Notes</dt>
              <dd><ul className="list-disc pl-4">{provenance.notes!.map((n) => <li key={n}>{n}</li>)}</ul></dd>
            </div>
          )}
        </dl>
      </Evidence>
    </aside>
  );
}
