"use client";

import { useState } from "react";

import { useModel, useValidate } from "@/lib/api/hooks";

import { Button, Chip, LoadingBlock, Panel } from "../ui/primitives";
import { ErrorState } from "../ui/states";
import { CodeView, Findings, ORIGIN_LABEL, ValidationChip } from "./shared";

type Dialect = { dialect?: string; expression?: string };
type Expr = { dialects?: Dialect[] } | undefined;
type Field = { name?: string; expression?: Expr; dimension?: { is_time?: boolean } | null; description?: string };
type Dataset = { name?: string; source?: string; primary_key?: string[]; fields?: Field[]; description?: string; custom_extensions?: unknown };
type Relationship = { name?: string; from?: string; to?: string; from_columns?: string[]; to_columns?: string[] };
type Metric = { name?: string; description?: string; expression?: Expr };
type SemanticModel = { name?: string; description?: string; datasets?: Dataset[]; relationships?: Relationship[]; metrics?: Metric[]; custom_extensions?: unknown };

function Dialects({ expr }: { expr: Expr }) {
  const ds = expr?.dialects ?? [];
  return (
    <ul className="space-y-0.5">
      {ds.map((d, i) => (
        <li key={i} className="flex items-baseline gap-2">
          <span className="w-[74px] shrink-0 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted">{d.dialect}</span>
          <code className="break-all font-mono text-[12px] text-ink">{d.expression}</code>
        </li>
      ))}
    </ul>
  );
}

function role(f: Field): string {
  if (f.dimension && typeof f.dimension === "object") return f.dimension.is_time ? "time dimension" : "dimension";
  return "fact";
}

function Structure({ model }: { model: SemanticModel }) {
  return (
    <div className="space-y-4">
      {model.description && <p className="text-[13px] text-body">{model.description}</p>}
      {(model.datasets ?? []).map((ds) => (
        <Panel key={ds.name} title={<span>Dataset <span className="font-mono">{ds.name}</span></span>}
          meta={<span className="font-mono">{ds.source}</span>}>
          <p className="mb-3 text-[12.5px] text-muted">
            Primary key: <span className="font-mono text-ink">{(ds.primary_key ?? []).join(", ") || "none"}</span>
            {ds.custom_extensions ? <Chip tone="warning" className="ml-2">custom extensions</Chip> : null}
          </p>
          <table className="w-full text-[12.5px]">
            <thead className="text-left text-[11px] uppercase tracking-[0.06em] text-muted">
              <tr><th className="pb-1 pr-3">Field</th><th className="pr-3">Role</th><th>Expression</th></tr>
            </thead>
            <tbody>
              {(ds.fields ?? []).map((f) => (
                <tr key={f.name} className="border-t border-hairline align-top">
                  <td className="py-1.5 pr-3 font-mono text-ink">{f.name}{(ds.primary_key ?? []).includes(String(f.name)) && <Chip className="ml-1.5">PK</Chip>}</td>
                  <td className="py-1.5 pr-3 text-body">{role(f)}</td>
                  <td className="py-1.5"><Dialects expr={f.expression} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      ))}
      <Panel title="Relationships" meta={`${model.relationships?.length ?? 0}`}>
        {(model.relationships ?? []).length === 0 ? <p className="text-[12.5px] text-muted">None declared.</p> : (
          <ul className="space-y-1 text-[12.5px]">
            {model.relationships!.map((r) => (
              <li key={r.name}><span className="font-mono text-ink">{r.name}</span>: <span className="font-mono">{r.from}({(r.from_columns ?? []).join(", ")})</span> → <span className="font-mono">{r.to}({(r.to_columns ?? []).join(", ")})</span></li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Metrics" meta={`${model.metrics?.length ?? 0} model-level`}>
        <ul className="divide-y divide-hairline">
          {(model.metrics ?? []).map((m) => (
            <li key={m.name} className="py-2">
              <p className="font-mono text-[13px] font-medium text-ink">{m.name}</p>
              {m.description && <p className="mb-1 text-[12px] text-muted">{m.description}</p>}
              <Dialects expr={m.expression} />
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

function Scratchpad({ initial }: { initial: string }) {
  const [text, setText] = useState(initial);
  const v = useValidate();
  return (
    <div className="space-y-3">
      <p className="text-[12.5px] text-muted">
        Edit a copy and validate it against the pinned schema and Revora&apos;s lint. Nothing is saved or imported. Snowflake imports run only through reviewed Snowsight batches.
      </p>
      <label htmlFor="ossie-scratch" className="sr-only">Ossie YAML</label>
      <textarea id="ossie-scratch" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false}
        className="h-[360px] w-full rounded-[8px] border border-hairline bg-recessed p-3 font-mono text-[12px] text-ink" />
      <div className="flex items-center gap-2">
        <Button variant="primary" onClick={() => v.mutate(text)} disabled={v.isPending}>{v.isPending ? "Validating…" : "Validate"}</Button>
        <Button variant="ghost" onClick={() => { setText(initial); v.reset(); }}>Reset to original</Button>
        {v.data && <ValidationChip v={v.data} />}
      </div>
      {v.error && <ErrorState error={v.error} compact />}
      {v.data && <Findings report={v.data} />}
    </div>
  );
}

const TABS = ["Structure", "YAML", "Validation", "Scratchpad"] as const;

export function ModelInspector({ id }: { id: string }) {
  const q = useModel(id);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Structure");
  if (q.isLoading) return <LoadingBlock rows={8} label="Loading model" />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const m = q.data!;
  const models = ((m.document as { semantic_model?: SemanticModel[] }).semantic_model ?? []);
  return (
    <div className="space-y-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-[22px] font-semibold text-ink">{models.map((x) => x.name).join(", ") || m.location}</h2>
          <ValidationChip v={m.validation} />
          <Chip>{ORIGIN_LABEL[m.origin] ?? m.origin}</Chip>
          <Chip>Ossie {m.ossie_version ?? "?"}</Chip>
        </div>
        <p className="mt-1 font-mono text-[11.5px] text-muted">{m.location}{m.revision ? ` @ ${m.revision}` : ""} · sha256 {m.sha256.slice(0, 16)}…</p>
      </div>
      <div role="tablist" aria-label="Model views" className="flex gap-1 overflow-x-auto border-b border-hairline [scrollbar-width:none]">
        {TABS.map((t) => (
          <button key={t} role="tab" type="button" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`-mb-px min-h-11 shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-[13px] lg:min-h-0 ${tab === t ? "border-accent font-medium text-ink" : "border-transparent text-muted hover:text-ink"}`}>
            {t}{t === "Validation" && m.validation_report.findings.length ? ` (${m.validation_report.findings.length})` : ""}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={tab}>
        {tab === "Structure" && models.map((x) => <Structure key={x.name} model={x} />)}
        {tab === "YAML" && <CodeView text={m.yaml} label="Model YAML" />}
        {tab === "Validation" && (
          <div className="space-y-2">
            <p className="text-[12px] text-muted">revora-ossie-check {m.validation_report.tool_version} · Ossie {m.validation_report.ossie_version} · same validator as the CLI and CI</p>
            <Findings report={m.validation_report} />
          </div>
        )}
        {tab === "Scratchpad" && <Scratchpad initial={m.yaml} />}
      </div>
    </div>
  );
}
