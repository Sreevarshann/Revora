"use client";

import { useState } from "react";

import { useCompare, useModel, useModelLibrary } from "@/lib/api/hooks";
import type { Change, CompareOut } from "@/lib/api/types";
import { describeRefs, inventory, summarise, type ObjectRef } from "@/lib/ossie/summary";

import { Button, Chip, EmptyState, PageHeader, Panel } from "../ui/primitives";
import { ErrorState } from "../ui/states";
import { Findings, modelTitle } from "./shared";

const KINDS: { kind: string; label: string; tone: "danger" | "warning" | "accent" | "neutral" | "verified"; help: string }[] = [
  { kind: "metric_loss", label: "Metric loss", tone: "danger", help: "A metric is gone, or survives only inside custom_extensions where it can't be queried." },
  { kind: "semantic", label: "Semantic", tone: "warning", help: "The meaning changed: an expression, key, field role or relationship endpoint." },
  { kind: "portability", label: "Portability", tone: "accent", help: "A dialect was added or dropped. The Snowflake meaning is unchanged." },
  { kind: "vendor", label: "Vendor extensions", tone: "neutral", help: "custom_extensions differ." },
  { kind: "unknown", label: "Unknown", tone: "neutral", help: "Keys this tool doesn't interpret." },
  { kind: "documentation", label: "Documentation", tone: "neutral", help: "A description or ai_context text changed. What can be queried is unchanged." },
  { kind: "formatting", label: "Formatting", tone: "verified", help: "The text differs, but it's equal after whitespace, case and quote normalisation." },
];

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

function ChangeTable({ changes }: { changes: Change[] }) {
  return (
    <table className="w-full text-[12.5px]">
      <thead className="text-left text-[11px] uppercase tracking-[0.06em] text-muted">
        <tr><th className="pb-1 pr-3">Object</th><th className="pr-3">Change</th><th className="pr-3">A</th><th>B</th></tr>
      </thead>
      <tbody>
        {changes.map((c, i) => (
          <tr key={i} className="border-t border-hairline align-top">
            <td className="py-1.5 pr-3"><span className="text-muted">{c.object_type}</span> <span className="font-mono text-ink">{c.path}</span></td>
            <td className="py-1.5 pr-3 text-body">{c.message}<Breaks c={c} /></td>
            <td className="py-1.5 pr-3"><Value v={c.a} /></td>
            <td className="py-1.5"><Value v={c.b} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ChangeSummary({ changes, baseline }: { changes: Change[]; baseline?: ObjectRef[] }) {
  const s = summarise(changes, baseline);
  const cells: { label: string; refs: ObjectRef[] | null; n: number | null; tone: string; help: string }[] = [
    { label: "Added", refs: s.added, n: s.added.length, tone: "bg-verified-fill", help: "New in B" },
    { label: "Removed", refs: s.removed, n: s.removed.length, tone: "bg-danger-fill", help: "In A, gone from B" },
    { label: "Modified", refs: s.modified, n: s.modified.length, tone: "bg-warning-fill", help: "In both, but different" },
    { label: "Unchanged", refs: null, n: s.unchanged, tone: "bg-hairline", help: "In both and identical" },
  ];
  return (
    <section aria-label="Change summary" className="grid grid-cols-2 gap-px overflow-hidden rounded-[10px] border border-hairline bg-hairline sm:grid-cols-4">
      {cells.map((c) => (
        <div key={c.label} className="bg-panel p-3">
          <p className="flex items-center gap-1.5 text-[12px] text-muted"><span aria-hidden className={`h-2 w-2 rounded-full ${c.tone}`} />{c.label}</p>
          <p className="tnum mt-0.5 font-display text-[22px] font-semibold text-ink">{c.n ?? "–"}</p>
          <p className="text-[11.5px] text-muted">{c.refs && c.refs.length ? describeRefs(c.refs) : c.n === null ? "Baseline inventory unavailable" : c.help}</p>
        </div>
      ))}
    </section>
  );
}

export function CompareResult({ r, baseline }: { r: CompareOut; baseline?: ObjectRef[] }) {
  const all = r.pairs.flatMap((p) => p.changes);
  return (
    <div className="space-y-4">
      <ChangeSummary changes={all} baseline={baseline} />
      <div className="flex flex-wrap items-center gap-2">
        {r.identical_text && <Chip tone="verified">Byte-identical</Chip>}
        {r.equivalent === true && <Chip tone="verified">Metric-equivalent (validator)</Chip>}
        {r.equivalent === false && <Chip tone="danger">Not metric-equivalent (validator)</Chip>}
        {all.some((c) => c.compatibility === "breaking") && (
          <Chip tone="danger" title="Changes that remove or alter something consumers could rely on">
            Breaking {all.filter((c) => c.compatibility === "breaking").length}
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
      {KINDS.map((k) => {
        const cs = all.filter((c) => c.kind === k.kind);
        return cs.length ? (
          <Panel key={k.kind} title={<span className="flex items-center gap-2"><Chip tone={k.tone}>{k.label}</Chip><span className="font-normal text-muted">{k.help}</span></span>}>
            <ChangeTable changes={cs} />
          </Panel>
        ) : null;
      })}
      <Panel title="Metric preservation check" meta="tools/ossie_check.py compare">
        <Findings report={r.validator} />
      </Panel>
    </div>
  );
}

export function Compare() {
  const lib = useModelLibrary();
  const cmp = useCompare();
  const models = lib.data?.models ?? [];
  const [a, setA] = useState<string>("");
  const [b, setB] = useState<string>("");
  const [bYaml, setBYaml] = useState("");
  const [useText, setUseText] = useState(false);
  const [mode, setMode] = useState<"version" | "export">("version");
  const aId = a || models[0]?.id || "";
  const bId = b || models[1]?.id || models[0]?.id || "";
  const aDoc = useModel(aId || null);
  const baseline = aDoc.data ? inventory(aDoc.data.document) : undefined;
  const run = () => cmp.mutate(useText ? { a_id: aId, b_yaml: bYaml, mode } : { a_id: aId, b_id: bId, mode });
  const select = "h-8 w-full rounded-[6px] border border-hairline bg-panel px-2 text-[13px] text-ink";
  return (
    <div className="mx-auto max-w-[1300px] space-y-6 px-4 py-6 lg:px-8">
      <PageHeader eyebrow="Ossie Studio" title="Compare semantic models"
        description="A structural diff that separates formatting, semantic, portability and vendor-specific changes, plus the validator's metric-preservation check." />
      <Panel title="Inputs">
        <div className="grid gap-4 md:grid-cols-[1fr_1fr_200px_auto] md:items-end">
          <div>
            <label htmlFor="cmp-a" className="mb-1 block text-[12px] text-muted">A (baseline)</label>
            <select id="cmp-a" className={select} value={aId} onChange={(e) => setA(e.target.value)}>
              {models.map((m) => <option key={m.id} value={m.id}>{modelTitle(m)} · {m.location}</option>)}
            </select>
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label htmlFor="cmp-b" className="text-[12px] text-muted">B (candidate)</label>
              <label className="flex items-center gap-1.5 text-[12px] text-muted">
                <input type="checkbox" checked={useText} onChange={(e) => setUseText(e.target.checked)} className="accent-[var(--accent)]" /> paste YAML
              </label>
            </div>
            {!useText ? (
              <select id="cmp-b" className={select} value={bId} onChange={(e) => setB(e.target.value)}>
                {models.map((m) => <option key={m.id} value={m.id}>{modelTitle(m)} · {m.location}</option>)}
              </select>
            ) : <p className="text-[12px] text-muted">Paste below ↓</p>}
          </div>
          <div>
            <label htmlFor="cmp-mode" className="mb-1 block text-[12px] text-muted">Mode</label>
            <select id="cmp-mode" className={select} value={mode} onChange={(e) => setMode(e.target.value as "version" | "export")}>
              <option value="version">Version (A → B edit)</option>
              <option value="export">Export (B exported from A)</option>
            </select>
          </div>
          <Button variant="primary" onClick={run} disabled={!aId || (useText ? !bYaml.trim() : !bId) || cmp.isPending}>
            {cmp.isPending ? "Comparing…" : "Compare"}
          </Button>
        </div>
        {useText && (
          <>
            <label htmlFor="cmp-b-yaml" className="sr-only">Candidate YAML</label>
            <textarea id="cmp-b-yaml" value={bYaml} onChange={(e) => setBYaml(e.target.value)} spellCheck={false}
              placeholder="Paste an Ossie 0.1.1 document, e.g. a SYSTEM$READ_OSSIE_YAML_FROM_SEMANTIC_VIEW export"
              className="mt-3 h-56 w-full rounded-[8px] border border-hairline bg-recessed p-3 font-mono text-[12px] text-ink" />
          </>
        )}
      </Panel>
      {lib.error && <ErrorState error={lib.error} />}
      {cmp.error && <ErrorState error={cmp.error} />}
      {cmp.data ? <CompareResult r={cmp.data} baseline={cmp.data.a === aId ? baseline : undefined} /> : !cmp.isPending && (
        <EmptyState title="Choose two models and compare">Select the same model on both sides to confirm a no-op, or paste a Snowflake export as B to check what the round trip preserved.</EmptyState>
      )}
    </div>
  );
}
