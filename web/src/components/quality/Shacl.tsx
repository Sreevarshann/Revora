"use client";

import { CircleCheck, OctagonAlert, TriangleAlert } from "lucide-react";
import Link from "next/link";

import { useShacl } from "@/lib/api/hooks";
import type { ShaclReport, ShaclResult } from "@/lib/api/types";

import { shaclPlain } from "../governance/logic";
import { Chip, LoadingBlock, Stat } from "../ui/primitives";
import { ErrorState, ProvenanceBar } from "../ui/states";

function SeverityIcon({ severity }: { severity: string }) {
  if (severity === "violation") return <OctagonAlert size={15} className="mt-0.5 shrink-0 text-danger" aria-label="Violation" />;
  return <TriangleAlert size={15} className="mt-0.5 shrink-0 text-warning" aria-label="Warning" />;
}

/** One result: a plain sentence first, then the rule's own message, then the technical identifiers. */
function ResultLine({ r, showNode }: { r: ShaclResult; showNode: boolean }) {
  return (
    <li className="flex gap-2.5 rounded-[14px] border border-hairline bg-panel px-3.5 py-3 text-[12.5px]">
      <SeverityIcon severity={r.severity} />
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px] font-medium text-ink">{shaclPlain(r, showNode ? undefined : "This entity")}</p>
        <p className="mt-1 text-body"><span className="text-muted">Rule: </span>{r.message}</p>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] text-muted">
          {showNode && (r.node_id
            ? <Link className="rounded text-accent hover:underline" href={`/explorer?entity=${encodeURIComponent(r.node_id)}`}>{r.node_id}</Link>
            : <span className="break-all">{r.focus_node}</span>)}
          {r.path && <span>path {r.path}</span>}
          {r.shape && <span>{r.shape}</span>}
          {r.constraint && <span>{r.constraint.replace("sh:", "").replace("ConstraintComponent", "")}</span>}
          {r.value && <span className="break-all">value {r.value}</span>}
        </p>
      </div>
    </li>
  );
}

/** Constraint results for one entity, shown in the Explorer inspector. */
export function NodeConstraints({ nodeId }: { nodeId: string }) {
  const q = useShacl();
  if (q.isLoading) return <LoadingBlock label="Checking constraints" rows={1} />;
  if (q.error) return <ErrorState error={q.error} compact />;
  if (!q.data) return null;
  const mine = q.data.results.filter((r) => r.node_id === nodeId);
  if (mine.length === 0)
    return (
      <p className="flex items-center gap-1.5 text-[12.5px] text-verified">
        <CircleCheck size={14} aria-hidden /> Passes every SHACL shape that targets it.
      </p>
    );
  return <ul className="space-y-2" aria-label="Constraint results">{mine.map((r, i) => <ResultLine key={i} r={r} showNode={false} />)}</ul>;
}

export function ShaclSummary({ report }: { report: ShaclReport }) {
  return (
    <dl className="grid grid-cols-2 gap-4 rounded-[14px] bg-recessed px-4 py-3.5 sm:grid-cols-4">
      <Stat label="Conforms" value={report.conforms ? "Yes" : "No"} tone={report.conforms ? "verified" : "danger"} />
      <Stat label="Violations" value={report.violations} tone={report.violations ? "danger" : undefined} />
      <Stat label="Warnings" value={report.warnings} />
      <Stat label="Entities checked" value={report.focus_nodes} hint={`${report.data_triples} triples · ${report.node_shapes} node shapes`} />
    </dl>
  );
}

/** Full report, for the Trust centre and the System page. */
export function ShaclReportView() {
  const q = useShacl();
  if (q.isLoading) return <LoadingBlock label="Validating the rules" rows={4} />;
  if (q.error) return <ErrorState error={q.error} compact />;
  if (!q.data) return null;
  const r = q.data;
  return (
    <div className="space-y-4" aria-live="polite">
      <ProvenanceBar provenance={r.provenance} compact />
      <ShaclSummary report={r} />
      {r.results.length === 0
        ? <p className="flex items-center gap-1.5 text-[13.5px] text-verified"><CircleCheck size={15} aria-hidden /> No violations or warnings: every entity follows every rule.</p>
        : <ul className="space-y-2" aria-label="SHACL results">{r.results.map((x, i) => <ResultLine key={i} r={x} showNode />)}</ul>}
      {r.truncated && <p className="text-[12px] text-warning">Showing {r.results.length} of {r.total_results} results.</p>}
      <p className="text-[12px] leading-relaxed text-muted">
        <Chip className="mr-1.5">{r.engine}</Chip>{r.method} Shapes: <span className="font-mono">{r.shapes_source}</span>.
      </p>
    </div>
  );
}
