"use client";

import { ArrowRight, GitCompareArrows, Minus, Pencil, Plus } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { useCompare, useModel, useModelLibrary } from "@/lib/api/hooks";
import type { Change, CompareOut } from "@/lib/api/types";
import { describeRefs, inventory, summarise, type ObjectRef, type ObjectStatus } from "@/lib/ossie/summary";

import { AnimatedNumber, Evidence, GuidedNote, Reveal, Term, Tile } from "../ui/canvas";
import { cx } from "../ui/cx";
import { Button, Chip, EmptyState, PageContainer, PageHeader } from "../ui/primitives";
import { ErrorState } from "../ui/states";
import { groupChanges } from "./model";
import { Findings, SectionLabel, StudioNextSteps, modelTitle } from "./shared";

const KINDS: { kind: string; label: string; tone: "danger" | "warning" | "accent" | "neutral" | "verified"; help: string }[] = [
  { kind: "metric_loss", label: "Metric loss", tone: "danger", help: "A metric is gone, or survives only inside custom_extensions where it can't be queried." },
  { kind: "semantic", label: "Semantic", tone: "warning", help: "The meaning changed: an expression, key, field role or relationship endpoint." },
  { kind: "portability", label: "Portability", tone: "accent", help: "A dialect was added or dropped. The Snowflake meaning is unchanged." },
  { kind: "vendor", label: "Vendor extensions", tone: "neutral", help: "custom_extensions differ." },
  { kind: "unknown", label: "Unknown", tone: "neutral", help: "Keys this tool doesn't interpret." },
  { kind: "documentation", label: "Documentation", tone: "neutral", help: "A description or ai_context text changed. What can be queried is unchanged." },
  { kind: "formatting", label: "Formatting", tone: "verified", help: "The text differs, but it's equal after whitespace, case and quote normalisation." },
];
const KIND = Object.fromEntries(KINDS.map((k) => [k.kind, k]));

function Value({ v }: { v: unknown }) {
  if (v === null || v === undefined) return <span className="text-muted">–</span>;
  return <code className="break-all font-mono text-[11.5px] text-ink">{typeof v === "string" ? v : JSON.stringify(v)}</code>;
}

/** "Breaks a, b" for a change that removes or alters something the named metrics read. */
export function Breaks({ c }: { c: Change }) {
  if (c.compatibility !== "breaking") return null;
  return (
    <span className="ml-1.5 inline-flex flex-wrap items-center gap-1">
      <Chip tone="danger">Breaking</Chip>
      {c.affects_metrics && c.affects_metrics.length > 0 && (
        <span className="text-[11.5px] text-danger">affects {c.affects_metrics.join(", ")}</span>
      )}
    </span>
  );
}

const STATUS: Record<ObjectStatus, { label: string; icon: ReactNode; className: string }> = {
  added: { label: "Added", icon: <Plus size={12} aria-hidden />, className: "bg-verified-soft text-verified" },
  removed: { label: "Removed", icon: <Minus size={12} aria-hidden />, className: "bg-danger-soft text-danger" },
  modified: { label: "Changed", icon: <Pencil size={11} aria-hidden />, className: "bg-warning-soft text-warning" },
};

/**
 * Every change as a plain sentence ("total_incidents: description changed"), grouped by
 * metric, field, relationship, dataset and model, revealed with a short stagger.
 */
export function ChangeList({ changes }: { changes: Change[] }) {
  const groups = groupChanges(changes);
  let n = 0;
  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <div key={g.type} className="min-w-0">
          <SectionLabel className="mb-1.5 flex items-center gap-2">
            {g.label} <span className="tnum font-medium normal-case tracking-normal text-body">{g.changes.length}</span>
          </SectionLabel>
          <ul className="divide-y divide-hairline overflow-hidden rounded-[14px] border border-hairline bg-panel">
            {g.changes.map((c, i) => {
              const s = STATUS[c.status];
              const k = KIND[c.kind];
              return (
                <Reveal as="li" key={`${c.path}-${i}`} index={Math.min(n++, 12)} className="flex min-w-0 flex-wrap items-start gap-x-2.5 gap-y-1 px-3 py-2.5">
                  <span className={cx("mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", s.className)}>
                    {s.icon}
                    {s.label}
                  </span>
                  <p className="min-w-0 flex-1 basis-[220px] break-words text-[13px] text-body">
                    <span className="font-mono text-[12.5px] text-ink">{c.path}</span>: {c.message}
                    <Breaks c={c} />
                  </p>
                  {k && <Chip tone={k.tone} title={k.help}>{k.label}</Chip>}
                </Reveal>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function ChangeTable({ changes }: { changes: Change[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-[12.5px]">
        <thead className="text-left text-[11px] uppercase tracking-[0.06em] text-muted">
          <tr><th className="pb-1 pr-3">Change</th><th className="pr-3">Kind</th><th className="pr-3">A</th><th>B</th></tr>
        </thead>
        <tbody>
          {changes.map((c, i) => (
            <tr key={i} className="border-t border-hairline align-top">
              <td className="py-1.5 pr-3 text-body"><span className="text-muted">{c.object_type}</span> <span className="font-mono text-ink">{c.path}</span> · {c.message}</td>
              <td className="py-1.5 pr-3 text-muted">{c.kind} · {c.compatibility}</td>
              <td className="py-1.5 pr-3"><Value v={c.a} /></td>
              <td className="py-1.5"><Value v={c.b} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Added, removed, modified and unchanged objects. The four figures are `p.tnum` elements in
 * that order (end-to-end tests read them); each counts up from zero when it appears.
 */
export function ChangeSummary({ changes, baseline }: { changes: Change[]; baseline?: ObjectRef[] }) {
  const s = summarise(changes, baseline);
  const cells: { label: string; refs: ObjectRef[] | null; n: number | null; tone: string; help: string }[] = [
    { label: "Added", refs: s.added, n: s.added.length, tone: "bg-verified-fill", help: "New in B" },
    { label: "Removed", refs: s.removed, n: s.removed.length, tone: "bg-danger-fill", help: "In A, gone from B" },
    { label: "Modified", refs: s.modified, n: s.modified.length, tone: "bg-warning-fill", help: "In both, but different" },
    { label: "Unchanged", refs: null, n: s.unchanged, tone: "bg-hairline-strong", help: "In both and identical" },
  ];
  return (
    <section aria-label="Change summary" className="grid grid-cols-2 gap-px overflow-hidden rounded-[16px] border border-hairline bg-hairline sm:grid-cols-4">
      {cells.map((c) => (
        <div key={c.label} className="min-w-0 bg-panel p-3.5">
          <p className="flex items-center gap-1.5 text-[12px] text-muted"><span aria-hidden className={`size-2 rounded-full ${c.tone}`} />{c.label}</p>
          <p className="tnum mt-1 font-display text-[26px] font-semibold leading-none tracking-[-0.03em] text-ink">
            {c.n === null ? "–" : <AnimatedNumber value={c.n} />}
          </p>
          <p className="mt-1.5 text-[11.5px] leading-snug text-muted">{c.refs && c.refs.length ? describeRefs(c.refs) : c.n === null ? "Baseline inventory unavailable" : c.help}</p>
        </div>
      ))}
    </section>
  );
}

/** One plain sentence summarising a comparison. */
export function verdictSentence(r: CompareOut, changes: Change[]): string {
  if (r.identical_text) return "The two documents are exactly the same, character for character.";
  if (changes.length === 0) return "The text differs, but no structural difference was found.";
  const breaking = changes.filter((c) => c.compatibility === "breaking").length;
  const meaning =
    r.equivalent === true ? "every metric still means the same thing" : r.equivalent === false ? "at least one metric no longer means the same thing" : "metric equivalence was not assessed";
  return `${changes.length} difference${changes.length === 1 ? "" : "s"} found${breaking ? `, ${breaking} of them could break a report` : ""}; ${meaning}.`;
}

export function CompareResult({ r, baseline }: { r: CompareOut; baseline?: ObjectRef[] }) {
  const all = r.pairs.flatMap((p) => p.changes);
  const breaking = all.filter((c) => c.compatibility === "breaking").length;
  return (
    <div className="space-y-4">
      <Reveal>
        <p className="font-display text-[17px] font-semibold leading-snug tracking-[-0.01em] text-ink">{verdictSentence(r, all)}</p>
      </Reveal>
      <ChangeSummary changes={all} baseline={baseline} />
      <div className="flex flex-wrap items-center gap-2">
        {r.identical_text && <Chip tone="verified">Byte-identical</Chip>}
        {r.equivalent === true && <Chip tone="verified">Metric-equivalent (validator)</Chip>}
        {r.equivalent === false && <Chip tone="danger">Not metric-equivalent (validator)</Chip>}
        {breaking > 0 && (
          <Chip tone="danger" title="Changes that remove or alter something consumers could rely on">
            Breaking {breaking}
          </Chip>
        )}
        {KINDS.map((k) => {
          const n = all.filter((c) => c.kind === k.kind).length;
          return n ? <Chip key={k.kind} tone={k.tone} title={k.help}>{k.label} {n}</Chip> : null;
        })}
      </div>
      {r.unpaired_a.length + r.unpaired_b.length > 0 && (
        <p className="text-[12.5px] text-warning">Unpaired models: A {r.unpaired_a.join(", ") || "–"} · B {r.unpaired_b.join(", ") || "–"}</p>
      )}
      {all.length === 0 && !r.identical_text && <p className="text-[13px] text-verified">No structural differences.</p>}
      {all.length > 0 && <ChangeList changes={all} />}
      {all.length > 0 && (
        <Evidence title="Before and after values" summary={`${all.length} rows`}>
          <ChangeTable changes={all} />
        </Evidence>
      )}
      <Evidence title="Metric preservation (validator)" summary="tools/ossie_check.py compare" defaultOpen={r.validator.findings.length > 0 ? true : undefined}>
        <Findings report={r.validator} />
      </Evidence>
    </div>
  );
}

const SELECT = "h-11 w-full min-w-0 rounded-[12px] border border-hairline bg-panel px-3 text-[13px] text-ink shadow-[var(--shadow-1)] sm:h-9";

export function Compare() {
  const lib = useModelLibrary();
  const cmp = useCompare();
  const models = lib.data?.models ?? [];
  const [a, setA] = useState<string>("");
  const [b, setB] = useState<string>("");
  const [bYaml, setBYaml] = useState("");
  const [useText, setUseText] = useState(false);
  const [mode, setMode] = useState<"version" | "export">("version");
  const [run, setRun] = useState(0);
  const aId = a || models[0]?.id || "";
  const bId = b || models[1]?.id || models[0]?.id || "";
  const aDoc = useModel(aId || null);
  const baseline = aDoc.data ? inventory(aDoc.data.document) : undefined;
  const ids = useId();
  const go = () =>
    cmp.mutate(useText ? { a_id: aId, b_yaml: bYaml, mode } : { a_id: aId, b_id: bId, mode }, { onSuccess: () => setRun((n) => n + 1) });
  return (
    <PageContainer>
      <PageHeader />
      <div className="space-y-4">
        <GuidedNote title="Why compare?">
          A model is a set of shared definitions. When one changes, every report that uses it changes too. Pick the version you
          trust as <span className="font-medium text-ink">A</span> and a candidate as <span className="font-medium text-ink">B</span> to see which{" "}
          <Term id="governed-metric">metrics</Term>, fields and relationships differ, in plain sentences.
        </GuidedNote>
        <Tile title="Choose two versions" icon={<GitCompareArrows size={15} />} accent>
          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_220px_auto] md:items-end">
            <div className="min-w-0">
              <label htmlFor={`${ids}-a`} className="mb-1 block text-[12px] font-medium text-muted">A (baseline)</label>
              <select id={`${ids}-a`} className={SELECT} value={aId} onChange={(e) => setA(e.target.value)}>
                {models.map((m) => <option key={m.id} value={m.id}>{modelTitle(m)} · {m.location}</option>)}
              </select>
            </div>
            <div className="min-w-0">
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor={`${ids}-b`} className="text-[12px] font-medium text-muted">B (candidate)</label>
                <label className="flex items-center gap-1.5 text-[12px] text-muted">
                  <input type="checkbox" checked={useText} onChange={(e) => setUseText(e.target.checked)} className="size-4 accent-[var(--accent)]" /> paste YAML
                </label>
              </div>
              {!useText ? (
                <select id={`${ids}-b`} className={SELECT} value={bId} onChange={(e) => setB(e.target.value)}>
                  {models.map((m) => <option key={m.id} value={m.id}>{modelTitle(m)} · {m.location}</option>)}
                </select>
              ) : (
                <p className="flex h-9 items-center text-[12px] text-muted">Paste B below.</p>
              )}
            </div>
            <div className="min-w-0">
              <label htmlFor={`${ids}-mode`} className="mb-1 block text-[12px] font-medium text-muted">How B relates to A</label>
              <select id={`${ids}-mode`} className={SELECT} value={mode} onChange={(e) => setMode(e.target.value as "version" | "export")}>
                <option value="version">B is an edit of A</option>
                <option value="export">B was exported from A</option>
              </select>
            </div>
            <Button variant="primary" onClick={go} disabled={!aId || (useText ? !bYaml.trim() : !bId) || cmp.isPending} className="h-11 sm:h-9">
              {cmp.isPending ? "Comparing…" : "Compare"}
            </Button>
          </div>
          {useText && (
            <>
              <label htmlFor={`${ids}-yaml`} className="sr-only">Candidate YAML</label>
              <textarea id={`${ids}-yaml`} value={bYaml} onChange={(e) => setBYaml(e.target.value)} spellCheck={false}
                placeholder="Paste an Ossie 0.1.1 document, e.g. a SYSTEM$READ_OSSIE_YAML_FROM_SEMANTIC_VIEW export"
                className="mt-3 h-56 w-full rounded-[14px] border border-hairline bg-recessed p-3 font-mono text-[12px] text-ink" />
            </>
          )}
          <p className="mt-3 text-[12px] text-muted">
            Tip: choose the same model on both sides to confirm a no-op, or paste Snowflake&apos;s export as B to see what a{" "}
            <Term id="round-trip">round-trip</Term> kept.
          </p>
        </Tile>
        {lib.error && <ErrorState error={lib.error} onRetry={() => void lib.refetch()} />}
        {cmp.error && <ErrorState error={cmp.error} />}
        <p aria-live="polite" className="sr-only">{cmp.data ? verdictSentence(cmp.data, cmp.data.pairs.flatMap((p) => p.changes)) : ""}</p>
        {cmp.data ? (
          <Tile title="What changed" icon={<ArrowRight size={15} />}>
            <CompareResult key={run} r={cmp.data} baseline={cmp.data.a === aId ? baseline : undefined} />
          </Tile>
        ) : (
          !cmp.isPending && (
            <EmptyState title="Choose two models, then compare" icon={<GitCompareArrows size={20} />}>
              The summary counts what was added, removed and modified, then lists each change in a sentence.
            </EmptyState>
          )
        )}
        <StudioNextSteps className="pt-4" />
      </div>
    </PageContainer>
  );
}
