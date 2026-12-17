"use client";

import { Calendar, Hash, Layers, Link2, Lock, Sigma, Table2, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState, type ReactNode } from "react";

import { useSemanticView, useSemanticViews } from "@/lib/api/hooks";
import type { SemanticViews as SemanticViewsOut } from "@/lib/api/types";

import { Evidence, GuidedNote, Reveal, Term, Tile, useMotionPresets } from "../ui/canvas";
import { cx } from "../ui/cx";
import { Chip, EmptyState, LoadingBlock, PageContainer, PageHeader } from "../ui/primitives";
import { ErrorState, ProvenanceBar } from "../ui/states";
import { describeView, humanise, listValue, type ViewObject } from "../studio/model";
import { SectionLabel, StudioNextSteps } from "../studio/shared";

type View = SemanticViewsOut["views"][number];
type Sel = { schema: string; name: string };

function Count({ icon, n, label }: { icon: ReactNode; n: number; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[12.5px] text-body">
      <span aria-hidden className="text-muted">{icon}</span>
      <span className="tnum font-semibold text-ink">{n}</span> {label}
    </span>
  );
}

/** A view card. Its counts come from DESCRIBE SEMANTIC VIEW for that view. */
function ViewCard({ v, active, onSelect, index }: { v: View; active: boolean; onSelect: () => void; index: number }) {
  const schema = String(v.schema_name ?? "");
  const q = useSemanticView(schema || null, v.name);
  const s = q.data ? describeView(q.data.objects) : null;
  return (
    <Reveal as="li" index={index} className="min-w-0">
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={active}
        className={cx(
          "relative flex h-full w-full min-w-0 flex-col overflow-hidden rounded-[14px] border bg-panel p-4 text-left transition-[border-color,box-shadow,transform] duration-200",
          active ? "border-accent-fill shadow-[var(--shadow-2)]" : "border-hairline shadow-[var(--shadow-1)] hover:-translate-y-px hover:border-hairline-strong hover:shadow-[var(--shadow-2)]",
        )}
      >
        {active && <span aria-hidden className="absolute inset-x-0 top-0 h-[2px] bg-accent-fill" />}
        <span className="flex min-w-0 items-start justify-between gap-2">
          <span className="min-w-0 break-words font-display text-[14.5px] font-semibold tracking-[-0.01em] text-ink">{v.name}</span>
          {v.protected && <Chip tone="warning"><Lock size={11} aria-hidden /> protected</Chip>}
        </span>
        <span className="mt-0.5 block truncate font-mono text-[11px] text-muted">{[v.database, v.schema_name].filter(Boolean).join(".")}</span>
        {v.comment && <span className="mt-2 block flex-1 text-[13px] leading-relaxed text-body">{v.comment}</span>}
        <span className="mt-3 flex min-h-5 flex-wrap gap-x-4 gap-y-1">
          {q.isLoading && <span aria-hidden className="rv-skeleton block h-4 w-40" />}
          {q.error && <span className="text-[12px] text-muted">Contents unavailable</span>}
          {s && (
            <>
              <Count icon={<Table2 size={13} />} n={s.tables.length} label={s.tables.length === 1 ? "table" : "tables"} />
              <Count icon={<Layers size={13} />} n={s.dimensions.length} label={s.dimensions.length === 1 ? "dimension" : "dimensions"} />
              <Count icon={<Sigma size={13} />} n={s.metrics.length} label={s.metrics.length === 1 ? "metric" : "metrics"} />
            </>
          )}
        </span>
      </button>
    </Reveal>
  );
}

function DimensionRow({ d }: { d: ViewObject }) {
  const time = d.kind === "TIME_DIMENSION" || /DATE|TIME/i.test(d.props.DATA_TYPE ?? "");
  return (
    <li className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 py-2">
      <span aria-hidden className="text-muted">{time ? <Calendar size={13} /> : <Hash size={13} />}</span>
      <span className="font-mono text-[12.5px] text-ink">{d.name}</span>
      <span className="text-[12px] text-muted">{time ? "time" : "category"}{d.parent ? ` · from ${humanise(d.parent)}` : ""}</span>
      {d.props.COMMENT && <span className="basis-full pl-5 text-[12.5px] text-body">{d.props.COMMENT}</span>}
    </li>
  );
}

function Detail({ sel, onClose }: { sel: Sel; onClose: () => void }) {
  const q = useSemanticView(sel.schema, sel.name);
  if (q.isLoading) return <Tile title={sel.name}><LoadingBlock rows={6} label="Loading the semantic view" /></Tile>;
  if (q.error) return <Tile title={sel.name}><ErrorState error={q.error} onRetry={() => void q.refetch()} /></Tile>;
  const d = q.data!;
  const s = describeView(d.objects);
  return (
    <Tile
      accent
      eyebrow="Semantic view"
      title={`${d.view.schema_name}.${d.view.name}`}
      icon={<Sigma size={15} />}
      actions={
        <button type="button" onClick={onClose} aria-label="Close details" className="grid size-11 place-items-center rounded-full text-muted hover:bg-recessed hover:text-ink sm:size-8">
          <X size={16} aria-hidden />
        </button>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          {d.view.protected && <Chip tone="warning"><Lock size={11} aria-hidden /> protected reference</Chip>}
          {d.view.created_on && <span className="text-[12px] text-muted">Created {d.view.created_on}</span>}
        </div>
        {(s.comment ?? d.view.comment) && <p className="max-w-3xl text-[13.5px] leading-relaxed text-body">{s.comment ?? d.view.comment}</p>}

        <div>
          <SectionLabel className="mb-2">Metrics <span className="tnum font-medium normal-case tracking-normal text-body">{s.metrics.length}</span></SectionLabel>
          {s.metrics.length === 0 ? <p className="text-[13px] text-muted">No metrics declared.</p> : (
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-2.5 sm:grid-cols-2">
              {s.metrics.map((m, i) => (
                <Reveal as="li" index={i} key={`${m.parent ?? ""}.${m.name}`} className="flex min-w-0 flex-col rounded-[16px] border border-hairline bg-panel p-3.5 shadow-[var(--shadow-1)]">
                  <p className="font-display text-[14px] font-semibold text-ink">{humanise(m.name)}</p>
                  <p className="break-all font-mono text-[11px] text-muted">{m.parent ? `${m.parent}.` : ""}{m.name}</p>
                  <p className="mt-1.5 flex-1 text-[13px] leading-relaxed text-body">{m.props.COMMENT || <span className="text-muted">No description.</span>}</p>
                  {m.props.EXPRESSION && (
                    <Evidence className="mt-3" title="How it's calculated" summary={m.props.DATA_TYPE}>
                      <code className="block break-all font-mono text-[12px] leading-relaxed text-ink">{m.props.EXPRESSION}</code>
                    </Evidence>
                  )}
                </Reveal>
              ))}
            </ul>
          )}
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <div className="min-w-0">
            <SectionLabel className="mb-2">Tables <span className="tnum font-medium normal-case tracking-normal text-body">{s.tables.length}</span></SectionLabel>
            <ul className="space-y-2">
              {s.tables.map((t) => (
                <li key={t.name} className="rounded-[14px] border border-hairline bg-recessed/60 p-3">
                  <p className="flex items-center gap-1.5 text-[13.5px] font-medium text-ink"><Table2 size={14} aria-hidden className="text-muted" />{humanise(t.name)}</p>
                  {t.props.COMMENT && <p className="mt-0.5 text-[12.5px] text-body">{t.props.COMMENT}</p>}
                  <p className="mt-1 break-all font-mono text-[11.5px] text-muted">
                    {[t.props.BASE_TABLE_DATABASE_NAME, t.props.BASE_TABLE_SCHEMA_NAME, t.props.BASE_TABLE_NAME].filter(Boolean).join(".")}
                    {t.props.PRIMARY_KEY ? ` · key ${listValue(t.props.PRIMARY_KEY)}` : ""}
                  </p>
                </li>
              ))}
            </ul>
            {s.relationships.length > 0 && (
              <ul className="mt-2 space-y-1.5">
                {s.relationships.map((r) => (
                  <li key={r.name} className="flex min-w-0 items-start gap-1.5 text-[12.5px] text-body">
                    <Link2 size={13} aria-hidden className="mt-0.5 shrink-0 text-muted" />
                    <span>
                      Each <span className="font-medium text-ink">{humanise(r.props.TABLE ?? r.parent)}</span> row points to one{" "}
                      <span className="font-medium text-ink">{humanise(r.props.REF_TABLE)}</span> row through{" "}
                      <span className="font-mono text-ink">{listValue(r.props.FOREIGN_KEY)}</span>.
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="min-w-0">
            <SectionLabel className="mb-1">Dimensions <span className="tnum font-medium normal-case tracking-normal text-body">{s.dimensions.length}</span></SectionLabel>
            <p className="text-[12px] text-muted">The ways you can slice a metric, such as by severity or status.</p>
            <ul className="divide-y divide-hairline">{s.dimensions.map((x) => <DimensionRow key={`${x.parent ?? ""}.${x.name}`} d={x} />)}</ul>
            {s.facts.length > 0 && <p className="mt-2 text-[12px] text-muted">Plus {s.facts.length} fact{s.facts.length === 1 ? "" : "s"} (row-level values).</p>}
          </div>
        </div>

        <ProvenanceBar provenance={d.provenance} />
        <Evidence title="DESCRIBE SEMANTIC VIEW output" summary={`${d.objects.length} rows`}>
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full min-w-[640px] text-[12px]">
              <thead className="sticky top-0 bg-recessed text-left text-[11px] uppercase tracking-[0.06em] text-muted">
                <tr><th className="pb-1 pr-2">Kind</th><th className="pr-2">Object</th><th className="pr-2">Parent</th><th className="pr-2">Property</th><th>Value</th></tr>
              </thead>
              <tbody>
                {d.objects.map((o, i) => (
                  <tr key={i} className="border-t border-hairline align-top">
                    <td className="py-1 pr-2">{String(o.object_kind ?? "")}</td>
                    <td className="pr-2 font-mono">{String(o.object_name ?? "")}</td>
                    <td className="pr-2 font-mono">{String(o.parent_entity ?? "")}</td>
                    <td className="pr-2">{String(o.property ?? "")}</td>
                    <td className="break-all font-mono text-muted">{String(o.property_value ?? "")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Evidence>
      </div>
    </Tile>
  );
}

export function SemanticViews() {
  const q = useSemanticViews();
  const [sel, setSel] = useState<Sel | null>(null);
  const { fade, reduce } = useMotionPresets();
  const views = q.data?.views ?? [];
  return (
    <PageContainer>
      <PageHeader />
      <div className="space-y-5">
        <GuidedNote title="What is a semantic view?">
          A <Term id="semantic-view">semantic view</Term> is Snowflake&apos;s own copy of the shared definitions: which tables to read, how to slice them and how
          each metric is calculated. For example, &ldquo;unresolved incidents&rdquo; is stored once as incidents whose status is not RESOLVED or CLOSED, so every
          query against the view counts it the same way. Revora only reads these views; it never creates or replaces them.
        </GuidedNote>
        {q.isLoading && <LoadingBlock rows={4} label="Loading semantic views" />}
        {q.error && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
        {q.data && (
          <>
            {views.length === 0 ? (
              <EmptyState title="No semantic views visible to this role" icon={<Sigma size={20} />}>
                Snowflake returned no semantic views for the backend&apos;s read-only role.
              </EmptyState>
            ) : (
              <section aria-labelledby="sv-list" className="space-y-2">
                <SectionLabel as="h2" className="px-1"><span id="sv-list">Semantic views in Snowflake</span> <span className="tnum font-medium normal-case tracking-normal text-body">{views.length}</span></SectionLabel>
                <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {views.map((v, i) => {
                    const active = sel?.name === v.name && sel?.schema === v.schema_name;
                    return (
                      <ViewCard key={`${v.schema_name}.${v.name}`} v={v} index={i} active={active}
                        onSelect={() => setSel(active ? null : { schema: String(v.schema_name), name: v.name })} />
                    );
                  })}
                </ul>
              </section>
            )}
            <ProvenanceBar provenance={q.data.provenance} />
            <AnimatePresence mode="wait">
              {sel ? (
                <motion.div key={`${sel.schema}.${sel.name}`} initial={reduce ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={fade}>
                  <Detail sel={sel} onClose={() => setSel(null)} />
                </motion.div>
              ) : (
                views.length > 0 && (
                  <motion.p key="hint" initial={false} exit={{ opacity: 0 }} className="px-1 text-[13px] text-muted">
                    Select a view to see its tables, dimensions and metrics.
                  </motion.p>
                )
              )}
            </AnimatePresence>
          </>
        )}
        <StudioNextSteps className="pt-4" />
      </div>
    </PageContainer>
  );
}
