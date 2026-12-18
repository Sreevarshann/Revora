"use client";

import { Check, ListChecks, X } from "lucide-react";

import { useDataQuality } from "@/lib/api/hooks";
import type { DataQuality } from "@/lib/api/types";

import { ShaclReportView } from "../quality/Shacl";
import { AnimatedNumber, Evidence, GuidedNote, Reveal, Term, Tile } from "../ui/canvas";
import { Clamp, Chip, LoadingBlock, Mono } from "../ui/primitives";
import { ErrorState, ProvenanceBar } from "../ui/states";

import { humanizeName, qualityCounts, qualityVerdict } from "./logic";
import { SubHeading, ToneIcon, VerdictLine } from "./ui";

function TableCounts({ q }: { q: DataQuality }) {
  const tables = Object.entries(q.rows);
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" aria-label="Rows checked per table">
      {tables.map(([t, n], i) => {
        const checks = q.checks.filter((c) => c.table === t);
        const ok = checks.filter((c) => c.passed).length;
        return (
          <Reveal as="li" index={i} key={t} className="min-w-0 rounded-[14px] bg-recessed px-3 py-2.5">
            <p className="truncate text-[13px] capitalize text-muted" title={t}>{humanizeName(t)}</p>
            <p className="mt-0.5 font-display text-[22px] font-semibold leading-none tracking-[-0.02em] text-ink">
              <AnimatedNumber value={n} /> <span className="font-sans text-[13px] font-normal text-muted">rows</span>
            </p>
            <p className="mt-1 flex items-center gap-1 text-[13px] text-body">
              <ToneIcon tone={ok === checks.length ? "ok" : "warn"} size={12} />
              <span className="tnum">{ok}/{checks.length}</span> checks pass
            </p>
          </Reveal>
        );
      })}
    </ul>
  );
}

function FailingChecks({ q }: { q: DataQuality }) {
  const failing = q.checks.filter((c) => !c.passed);
  if (failing.length === 0) return null;
  return (
    <div className="space-y-2">
      <SubHeading>What needs attention</SubHeading>
      <ul className="space-y-2" aria-label="Checks that did not pass">
        {failing.map((c) => (
          <li key={`${c.table}-${c.code}`} className="rounded-[14px] border border-hairline px-3.5 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <ToneIcon tone={c.severity === "error" ? "bad" : "warn"} size={15} />
              <p className="min-w-0 flex-1 text-[14.5px] font-medium text-ink">
                {c.failed} of {c.checked} {humanizeName(c.table)} rows fail: {c.description.charAt(0).toLowerCase() + c.description.slice(1)}.
              </p>
              <Chip tone={c.severity === "error" ? "danger" : "warning"}>{c.severity === "error" ? "blocking" : "warning"}</Chip>
            </div>
            <p className="mt-1 text-[13.5px] text-muted">
              {c.severity === "error"
                ? "A blocking check guards the data contract: a new batch containing rows like these would be refused."
                : "A warning does not make the data invalid. It flags these rows for a person to look at."}
            </p>
            {c.samples.length > 0 && (
              <p className="mt-1.5 flex flex-wrap gap-1.5 text-[13px] text-body">
                <span className="text-muted">Examples:</span>
                {c.samples.map((s) => <Mono key={s} className="rounded-[6px] bg-recessed px-1.5 py-0.5 text-[12.5px]">{s}</Mono>)}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ChecksTable({ q }: { q: DataQuality }) {
  return (
    <div className="-mx-1 overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-[13.5px]">
        <caption className="sr-only">Every data-quality check and its result</caption>
        <thead className="text-[13px] font-medium text-muted">
          <tr>
            <th scope="col" className="px-1 py-1.5 font-semibold">Code</th>
            <th scope="col" className="px-1 py-1.5 font-semibold">Table</th>
            <th scope="col" className="px-1 py-1.5 font-semibold">Check</th>
            <th scope="col" className="px-1 py-1.5 font-semibold">Result</th>
            <th scope="col" className="px-1 py-1.5 text-right font-semibold">Checked</th>
            <th scope="col" className="px-1 py-1.5 text-right font-semibold">Failed</th>
            <th scope="col" className="px-1 py-1.5 font-semibold">Samples</th>
          </tr>
        </thead>
        <tbody>
          {q.checks.map((c) => (
            <tr key={`${c.table}-${c.code}`} className="border-t border-hairline align-top">
              <td className="px-1 py-1.5 font-mono text-ink">{c.code}</td>
              <td className="px-1 py-1.5 font-mono text-[12.5px] text-body">{c.table}</td>
              <td className="px-1 py-1.5 text-body">
                {c.description}
                <span className="ml-1 text-[12px] text-muted">({c.severity})</span>
              </td>
              <td className="px-1 py-1.5">
                {c.passed ? (
                  <span className="inline-flex items-center gap-1 text-verified"><Check size={13} aria-hidden /> pass</span>
                ) : (
                  <span className={`inline-flex items-center gap-1 ${c.severity === "error" ? "text-danger" : "text-warning"}`}><X size={13} aria-hidden /> fail</span>
                )}
              </td>
              <td className="tnum px-1 py-1.5 text-right text-ink">{c.checked}</td>
              <td className="tnum px-1 py-1.5 text-right text-ink">{c.failed}</td>
              <td className="px-1 py-1.5 font-mono text-[12px] text-muted">{c.samples.join(" · ") || "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function QualitySection() {
  const q = useDataQuality();
  const counts = q.data ? qualityCounts(q.data) : null;
  return (
    <Tile id="quality" className="scroll-mt-24" title="Is the data itself sound?" eyebrow="Data quality and rule validation" icon={<ListChecks size={15} />}>
      <div className="space-y-6">
        <section aria-labelledby="dq-h" className="space-y-4">
          <SubHeading id="dq-h">Data-quality checks</SubHeading>
          <Clamp className="max-w-3xl text-[15px] leading-relaxed text-body">
            Before anything is drawn, every row from <Term id="snowflake">Snowflake</Term> is checked against Revora&rsquo;s{" "}
            <Term id="data-contract">data contract</Term>: ids present and unique, severities from the allowed list, links that point at
            real records.
          </Clamp>
          <div aria-live="polite" className="space-y-4">
            {q.isLoading && <LoadingBlock label="Running the data-quality checks" rows={3} />}
            {q.error && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
            {q.data && counts && (
              <>
                <VerdictLine verdict={qualityVerdict(q.data)} large />
                <p className="text-[14px] text-muted">
                  <span className="tnum">{counts.failedErrors}</span> blocking failures (<span className="tnum">{counts.rejectedRows}</span> rows) ·{" "}
                  <span className="tnum">{counts.failedWarnings}</span> warning checks flag <span className="tnum">{counts.flaggedRows}</span> rows
                </p>
                <ProvenanceBar provenance={q.data.provenance} compact />
                <TableCounts q={q.data} />
                <FailingChecks q={q.data} />
                <Evidence title={`All ${counts.total} checks`} summary={`${counts.passed} pass`}>
                  <ChecksTable q={q.data} />
                </Evidence>
              </>
            )}
          </div>
        </section>

        <section aria-labelledby="shacl-h" className="space-y-3 border-t border-hairline pt-5">
          <SubHeading id="shacl-h">Rule validation</SubHeading>
          <Clamp className="max-w-3xl text-[15px] leading-relaxed text-body">
            The checks above look at single rows. <Term id="shacl">SHACL</Term> rules look at the whole picture, for example that every
            application has an owner. Each problem is explained in a sentence, with the exact rule beneath it.
          </Clamp>
          <GuidedNote>A violation means the data breaks a rule and must be fixed. A warning is worth a look but does not make the data invalid.</GuidedNote>
          <ShaclReportView />
        </section>
      </div>
    </Tile>
  );
}
