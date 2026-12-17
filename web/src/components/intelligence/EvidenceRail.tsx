"use client";

import { AlertTriangle, Database, Microscope } from "lucide-react";

import type { InsightPath, Provenance } from "@/lib/api/types";

import { Evidence, Term } from "../ui/canvas";
import { Chip, Mono } from "../ui/primitives";
import { ProvenanceBar } from "../ui/states";
import { evidenceSources, type EvidenceItem, type TraceEdge, uniqueSteps } from "./trace";

const short = (s: string) => s.replace(/^REVORA_DB\./, "");

export function EvidenceChips({ evidence }: { evidence: EvidenceItem[] }) {
  if (!evidence.length) return <span className="text-[11.5px] text-muted">No evidence row returned.</span>;
  return (
    <ul className="flex flex-wrap gap-1" aria-label="Evidence sources">
      {evidence.map((e, i) => (
        <li key={`${e.source}-${e.detail ?? ""}-${i}`}>
          <span title={`${e.kind}: ${e.source}${e.detail ? ` (${e.detail})` : ""}`} className="inline-flex max-w-full items-center gap-1 rounded-full border border-hairline bg-panel px-2 py-0.5 font-mono text-[10.5px] text-body">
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
    <aside aria-label="Evidence" className="min-w-0 space-y-3 rounded-[14px] border border-hairline bg-panel p-4 shadow-[var(--shadow-2)] sm:p-5">
      <div className="flex items-center gap-2">
        <span aria-hidden className="grid size-7 place-items-center rounded-[9px] bg-recessed text-ink"><Microscope size={15} /></span>
        <h2 className="font-display text-[15px] font-semibold tracking-[-0.01em] text-ink">Evidence</h2>
      </div>
      <p className="text-[13px] leading-relaxed text-body">
        Every arrow and number on this page traces back to a recorded row. Nothing here is written by AI.
      </p>

      <dl className="space-y-2.5 rounded-[14px] bg-recessed px-3.5 py-3 text-[12.5px]">
        <div>
          <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
            <Term id="governed-metric">Governed definition</Term>
          </dt>
          <dd className="mt-0.5 break-words text-ink">{metric}</dd>
        </div>
        <div>
          <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Read from</dt>
          <dd className="mt-1">
            {sources.length ? (
              <ul className="flex flex-wrap gap-1" aria-label="Source objects">
                {sources.map((s) => <li key={s}><Chip className="max-w-full font-mono !text-[10.5px]"><span className="truncate">{short(s)}</span></Chip></li>)}
              </ul>
            ) : (
              <span className="text-muted">No relationships were traversed.</span>
            )}
          </dd>
        </div>
      </dl>

      {gaps.length > 0 && (
        <div role="note" className="rounded-[14px] border border-transparent bg-warning-soft px-3.5 py-3 text-[12.5px] text-body">
          <p className="flex items-center gap-1.5 font-medium text-warning"><AlertTriangle size={14} aria-hidden /> Missing inputs ({gaps.length})</p>
          <ul className="mt-1 list-disc space-y-1 pl-4">{gaps.map((g) => <li key={g}>{g}</li>)}</ul>
        </div>
      )}

      <Evidence title="Relationship steps" summary={`${steps.length + mapEdges.length} recorded`}>
        {steps.length === 0 && mapEdges.length === 0 ? (
          <p className="text-[12.5px] text-muted">No relationships were traversed.</p>
        ) : (
          <ol className="space-y-3">
            {steps.map(({ step, purposes }) => (
              <li key={step.edge_id} className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">{purposes.join(" · ")}</p>
                <p className="mt-0.5 break-words text-[12.5px] text-ink">{step.statement}</p>
                <div className="mt-1"><EvidenceChips evidence={step.evidence} /></div>
              </li>
            ))}
            {mapEdges.map((e) => (
              <li key={e.id} className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-muted">from the relationship map</p>
                <p className="mt-0.5 break-words text-[12.5px] text-ink">{e.statement}</p>
                <div className="mt-1"><EvidenceChips evidence={e.evidence} /></div>
              </li>
            ))}
          </ol>
        )}
      </Evidence>

      <Evidence title="How it was calculated" summary={`${calculation.length} rules`}>
        <ol className="list-decimal space-y-1.5 pl-4 text-[12.5px]">
          {calculation.map((c) => <li key={c}>{c}</li>)}
        </ol>
        <p className="mt-3 text-[12px] text-muted">Semantic metric: <span className="text-ink">{metric}</span></p>
      </Evidence>

      <Evidence title={<span className="inline-flex items-center gap-1.5"><Database size={13} aria-hidden className="text-muted" /> Provenance: where this came from</span>} summary={provenance.source === "fixture" ? "fixture data" : "Snowflake"}>
        <ProvenanceBar provenance={provenance} />
        <dl className="mt-3 space-y-2 text-[12.5px]">
          <div>
            <dt className="text-muted">Generated</dt>
            <dd className="tnum text-ink">{new Date(provenance.generated_at).toLocaleString()}</dd>
          </div>
          <div>
            <dt className="text-muted">Query IDs</dt>
            <dd>
              {qids.length ? (
                <ul className="space-y-0.5">{qids.map((q) => <li key={q}><Mono className="break-all text-[11.5px]">{q}</Mono></li>)}</ul>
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
