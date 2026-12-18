"use client";

import { ArrowRight, CheckCircle2, CircleDashed, Database, FileCheck2, FileCode2, Fingerprint, Link2, Scale, Sigma, Snowflake, XCircle } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { createContext, useContext, useState, type ReactNode } from "react";

import { useBridge, useContract, useIncidentSummary, useModel, useNativeSummary, useSemanticView } from "@/lib/api/hooks";
import type { Bridge, ContractReport, NativeMetrics, SemanticViewDetail } from "@/lib/api/types";

import { CodeBlock } from "../governance/ui";
import { StudioNextSteps } from "../studio/shared";
import { ByMode, Evidence, Segmented, Term, useMotionPresets } from "../ui/canvas";
import { cx } from "../ui/cx";
import { Chip, LoadingBlock, Mono, PageContainer, PageHeader } from "../ui/primitives";
import { ErrorState, ProvenanceBar } from "../ui/states";

const GIT_MODEL = "git:semantic/service_health_v2.ossie.yaml";
const VIEW = { schema: "SEMANTICS", name: "SERVICE_HEALTH_V2" };

interface OssieMetric {
  name: string;
  description?: string;
  expression: string;
}

/** Model-level metrics from the Ossie document, with their SNOWFLAKE expression. */
export function ossieMetrics(doc: unknown): OssieMetric[] {
  const models = (doc as { semantic_model?: { metrics?: unknown[] }[] } | null)?.semantic_model ?? [];
  return models.flatMap((m) =>
    (m.metrics ?? []).flatMap((raw) => {
      const x = raw as { name?: string; description?: string; expression?: { dialects?: { dialect?: string; expression?: string }[] } };
      const dialects = x.expression?.dialects ?? [];
      const expr = (dialects.find((d) => d.dialect === "SNOWFLAKE") ?? dialects[0])?.expression;
      return x.name && expr ? [{ name: x.name, description: x.description, expression: expr }] : [];
    }),
  );
}

/** `dataset.field` references in a metric expression, e.g. incidents.severity → [incidents, severity]. */
export function fieldRefs(expression: string): { dataset: string; field: string }[] {
  const seen = new Set<string>();
  return [...expression.matchAll(/\b([a-z_][a-z0-9_]*)\.([a-z_][a-z0-9_]*)\b/gi)]
    .map((m) => ({ dataset: m[1], field: m[2] }))
    .filter((r) => !seen.has(`${r.dataset}.${r.field}`) && Boolean(seen.add(`${r.dataset}.${r.field}`)));
}

export interface MetricTrace {
  metric: OssieMetric;
  columns: { field: string; column: string | null; predicate: string | null; table: string | null; cls: string | null; verified: boolean | null }[];
  viewExpression: string | null;
  native: number | null;
  core: number | null;
}

/** Joins one metric across the Ossie model, the bridge (R2RML), the data contract, the native view and the reconciliation. */
export function traceMetric(m: OssieMetric, bridge?: Bridge, contract?: ContractReport, view?: SemanticViewDetail, native?: NativeMetrics): MetricTrace {
  const columns = fieldRefs(m.expression).map(({ dataset, field }) => {
    for (const c of bridge?.classes ?? []) {
      for (const o of c.ossie) {
        if (o.dataset !== dataset) continue;
        const f = o.fields.find((x) => x.name === field);
        if (!f) continue;
        const table = (o.source ?? c.table ?? "").replace(/^REVORA_DB\./, "");
        const t = contract?.tables.find((x) => x.table === table);
        const verified = t ? (f.column ? t.verified_columns.includes(f.column) : false) : null;
        return { field, column: f.column ?? null, predicate: f.predicate ?? null, table: o.source ?? c.table ?? null, cls: c.label, verified };
      }
    }
    return { field, column: null, predicate: null, table: null, cls: null, verified: null };
  });
  const key = m.name.toLowerCase();
  const hit = view?.metrics.find((x) => String(x.object_name ?? "").toLowerCase() === key && x.property === "EXPRESSION");
  const viewExpression = hit?.property_value == null ? null : String(hit.property_value);
  return {
    metric: m,
    columns,
    viewExpression,
    native: native?.metrics[key] ?? null,
    core: native?.reconciliation.core_metrics[key] ?? null,
  };
}

const STAGE_TITLES = [
  "Source tables",
  "Data contract",
  "Ontology mapping",
  "Semantic definition (Apache Ossie)",
  "Native Snowflake Semantic View",
  "Governed metric value",
  "Reconciliation against CORE",
  "Query evidence and provenance",
];

/** Which stage is open; one at a time, so the journey reads as a sequence, not a wall. */
const StageCtx = createContext<{ open: number; setOpen: (n: number) => void }>({ open: 1, setOpen: () => {} });

function Stage({ n, icon, title, plain, technical, children, evidence, last }: {
  n: number;
  icon: ReactNode;
  title: string;
  plain: ReactNode;
  technical: ReactNode;
  children: ReactNode;
  evidence?: ReactNode;
  last?: boolean;
}) {
  const { open, setOpen } = useContext(StageCtx);
  const on = open === n;
  const done = n < open;
  const { fade, reduce } = useMotionPresets();
  return (
    <li className="relative grid grid-cols-[36px_minmax(0,1fr)] gap-4">
      <div className="relative flex justify-center">
        <span
          aria-hidden
          className={cx(
            "relative z-10 mt-2 grid size-9 place-items-center rounded-full border transition-colors duration-200",
            on ? "border-transparent bg-cta text-on-cta" : done ? "border-accent-fill bg-panel text-accent" : "border-hairline bg-panel text-muted",
          )}
        >
          {icon}
        </span>
        {!last && <span aria-hidden className={cx("absolute bottom-0 top-11 w-px", done ? "bg-accent-fill" : "bg-hairline-strong")} />}
      </div>
      <section aria-labelledby={`stage-${n}`} className={cx("min-w-0", last ? "pb-0" : "pb-3")}>
        <h2 id={`stage-${n}`} className="font-display">
          <button
            type="button"
            aria-expanded={on}
            aria-controls={`stage-${n}-body`}
            onClick={() => setOpen(on ? 0 : n)}
            className={cx(
              "flex w-full items-baseline gap-3 rounded-[10px] px-3 py-3 text-left transition-colors duration-150 hover:bg-hover",
              on && "bg-transparent hover:bg-transparent",
            )}
          >
            <span className="tnum w-14 shrink-0 text-[13px] font-normal text-muted">Stage {n}</span>
            <span className={cx("min-w-0 flex-1 text-[17px] font-semibold tracking-[-0.015em]", on ? "text-ink" : "text-body")}>{title}</span>
          </button>
        </h2>
        <AnimatePresence initial={false}>
          {on && (
            <motion.div
              id={`stage-${n}-body`}
              initial={reduce ? false : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
              transition={fade}
              className="overflow-hidden"
            >
              <div className="mb-3 ml-3 rounded-[16px] border border-hairline bg-panel p-5 sm:p-6">
                <p className="max-w-3xl text-[15.5px] leading-relaxed text-body">
                  <ByMode guided={plain} expert={technical} />
                </p>
                <div className="mt-4">{children}</div>
                {evidence && <div className="mt-4">{evidence}</div>}
                {!last && (
                  <button
                    type="button"
                    onClick={() => setOpen(n + 1)}
                    className="mt-5 inline-flex items-center gap-1.5 rounded-[8px] text-[14px] font-medium text-accent hover:underline"
                  >
                    Next: {STAGE_TITLES[n]} <ArrowRight size={14} aria-hidden />
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>
    </li>
  );
}

function VerifiedChip({ v }: { v: boolean | null }) {
  if (v === true)
    return (
      <Chip tone="verified">
        <CheckCircle2 size={11} aria-hidden /> verified in Snowflake
      </Chip>
    );
  if (v === false)
    return (
      <Chip tone="warning">
        <CircleDashed size={11} aria-hidden /> candidate, not yet verified
      </Chip>
    );
  return <Chip>not in the contract</Chip>;
}

export function Journey() {
  const contract = useContract();
  const bridge = useBridge();
  const model = useModel(GIT_MODEL);
  const view = useSemanticView(VIEW.schema, VIEW.name);
  const sum = useIncidentSummary();
  const live = Boolean(sum.data && sum.data.computation !== "fixture" && sum.data.provenance.source === "snowflake");
  const native = useNativeSummary(live);
  const metrics = ossieMetrics(model.data?.document);
  const [chosen, setChosen] = useState<string | null>(null);
  const [open, setOpen] = useState(1);
  const current = metrics.find((m) => m.name === chosen) ?? metrics.find((m) => m.name === "unresolved_critical_incidents") ?? metrics[0];
  const trace = current ? traceMetric(current, bridge.data, contract.data, view.data, native.data) : null;
  const allEqual = native.data?.reconciliation.equal;
  const errors = [contract.error, bridge.error, model.error].filter(Boolean);

  return (
    <PageContainer>
      <PageHeader />
      {errors.map((e, i) => (
        <ErrorState key={i} error={e} />
      ))}
      {model.isLoading && <LoadingBlock label="Reading the governed model" rows={2} />}
      {metrics.length > 0 && current && trace && (
        <>
          <div className="mb-8 flex flex-col gap-2.5">
            <p className="text-[13.5px] font-medium text-muted">Trace a metric</p>
            <Segmented
              label="Governed metric"
              size="sm"
              variant="pills"
              value={current.name}
              onChange={setChosen}
              options={metrics.map((m) => ({ value: m.name, label: m.name.replace(/_/g, " "), title: m.description }))}
              className="flex-wrap"
            />
          </div>

          <StageCtx.Provider value={{ open, setOpen }}>
          <ol aria-label="From source tables to a governed metric" className="max-w-[960px]">
            <Stage
              n={1}
              icon={<Database size={16} />}
              title="Source tables"
              plain="Everything starts as rows in Snowflake tables. Revora reads them through a restricted, read-only role."
              technical={<>CORE and ONTOLOGY tables in <Mono>REVORA_DB</Mono>, read by the backend&rsquo;s read-only service role; no other SQL is accepted from the browser.</>}
              evidence={contract.data && <Evidence title="Tables the backend found" summary={`${contract.data.tables.filter((t) => t.present).length} of ${contract.data.tables.length} present`}><ul className="space-y-1 font-mono text-[13px]">{contract.data.tables.map((t) => <li key={t.table}>{t.present ? "✓" : "✗"} {t.table} ({t.columns.join(", ")})</li>)}</ul></Evidence>}
            >
              <div className="flex flex-wrap gap-1.5">
                {[...new Set(trace.columns.map((c) => c.table).filter(Boolean))].map((t) => (
                  <Chip key={t} tone="accent">
                    <Mono>{t}</Mono>
                  </Chip>
                ))}
                {trace.columns.map((c) => (
                  <Chip key={c.field}>
                    column <Mono>{c.column ?? c.field}</Mono>
                  </Chip>
                ))}
              </div>
            </Stage>

            <Stage
              n={2}
              icon={<FileCheck2 size={16} />}
              title="Data contract"
              plain={<>A <Term id="data-contract">data contract</Term> lists the columns Revora relies on. Only columns checked against Snowflake count as verified.</>}
              technical="backend contracts.py declares expected columns; each is verified against Snowflake INFORMATION_SCHEMA or reported as a candidate."
            >
              <ul className="space-y-1.5">
                {trace.columns.map((c) => (
                  <li key={c.field} className="flex flex-wrap items-center gap-2 text-[14px]">
                    <Mono>{c.column ?? c.field}</Mono>
                    <VerifiedChip v={c.verified} />
                  </li>
                ))}
              </ul>
            </Stage>

            <Stage
              n={3}
              icon={<Link2 size={16} />}
              title="Ontology mapping"
              plain={<>Each column is mapped to the <Term id="ontology">ontology</Term>, so the number is about a business concept, not just a column.</>}
              technical={<>W3C R2RML (<Mono>{bridge.data?.mapping_source ?? "ontology/mappings.r2rml.ttl"}</Mono>): each column maps to a predicate of a class; Ossie fields join by source table and column.</>}
              evidence={bridge.data && <Evidence title="Mapping coverage" summary={`${bridge.data.triples_maps} triples maps`}><p className="text-[13.5px]">{bridge.data.columns.verified} verified, {bridge.data.columns.candidate} candidate and {bridge.data.columns.unknown} unknown columns across the mapping. {bridge.data.method}</p></Evidence>}
            >
              <ul className="space-y-1.5">
                {trace.columns.map((c) => (
                  <li key={c.field} className="flex flex-wrap items-center gap-1.5 text-[14px] text-body">
                    <Mono>{c.column ?? c.field}</Mono> <span aria-hidden>→</span> <Mono>{c.predicate ?? "unmapped"}</Mono>
                    {c.cls && <span className="text-muted">of {c.cls}</span>}
                  </li>
                ))}
              </ul>
            </Stage>

            <Stage
              n={4}
              icon={<FileCode2 size={16} />}
              title="Semantic definition (Apache Ossie)"
              plain={<>The metric is defined once, in an <Term id="ossie">Apache Ossie</Term> model kept in Git, at model level so it survives the trip into Snowflake.</>}
              technical={<>Model-level metric in <Mono>semantic/service_health_v2.ossie.yaml</Mono>, validated against the pinned Ossie 0.1.1 schema.</>}
            >
              <CodeBlock label="Ossie metric expression">{`${current.name}:\n  ${current.expression}`}</CodeBlock>
              {current.description && <p className="mt-1.5 text-[13.5px] text-muted">{current.description}</p>}
            </Stage>

            <Stage
              n={5}
              icon={<Snowflake size={16} />}
              title="Native Snowflake Semantic View"
              plain={<>Snowflake holds the same definition as a <Term id="semantic-view">Semantic View</Term>, so it can answer the question itself.</>}
              technical={<>A <Mono>DERIVED_METRIC</Mono> of <Mono>REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2</Mono>, read with DESCRIBE.</>}
            >
              {view.isLoading && <LoadingBlock label="Describing the semantic view" rows={1} />}
              {view.error && <ErrorState error={view.error} compact />}
              {view.data && (
                <>
                  <CodeBlock label="Semantic view metric expression">{trace.viewExpression ?? "This metric is not in the semantic view."}</CodeBlock>
                  <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[13.5px] text-muted">
                    {trace.viewExpression && trace.viewExpression.replace(/\s+/g, " ") === current.expression.replace(/\s+/g, " ") ? (
                      <Chip tone="verified">
                        <CheckCircle2 size={11} aria-hidden /> identical to the Ossie definition
                      </Chip>
                    ) : (
                      <Chip tone="warning">differs from the Ossie text</Chip>
                    )}
                    created {view.data.view.created_on}
                  </p>
                </>
              )}
            </Stage>

            <Stage
              n={6}
              icon={<Sigma size={16} />}
              title="Governed metric value"
              plain="Snowflake answers the metric directly from its semantic view."
              technical={<>Native query <Mono>SELECT … FROM SEMANTIC_VIEW(… METRICS …)</Mono> through the read-only role.</>}
            >
              {!live && sum.data && <p className="text-[14px] text-muted">This backend is not connected to Snowflake, so there is no native answer to show.</p>}
              {native.isLoading && <LoadingBlock label="Asking Snowflake" rows={1} />}
              {native.error && <ErrorState error={native.error} compact />}
              {trace.native !== null && (
                <p className="flex items-baseline gap-2">
                  <span className="tnum font-display text-[34px] font-semibold leading-none tracking-[-0.03em] text-ink">{trace.native}</span>
                  <span className="text-[14px] text-muted">{current.name.replace(/_/g, " ")}, from the semantic view</span>
                </p>
              )}
            </Stage>

            <Stage
              n={7}
              icon={<Scale size={16} />}
              title="Reconciliation against CORE"
              plain={<>Revora computes the same metric a second way, with plain SQL on the source tables, and compares. This is <Term id="reconciliation">reconciliation</Term>.</>}
              technical="Independent CORE SQL with the same business rule; per-metric equality and the server's difference list."
            >
              {native.data && trace.core !== null && (
                <div className="flex flex-wrap items-center gap-3 text-[14.5px]">
                  <span>
                    Semantic view <span className="tnum font-semibold text-ink">{trace.native}</span>
                  </span>
                  <span>
                    CORE SQL <span className="tnum font-semibold text-ink">{trace.core}</span>
                  </span>
                  {trace.native === trace.core ? (
                    <Chip tone="verified">
                      <CheckCircle2 size={11} aria-hidden /> agree
                    </Chip>
                  ) : (
                    <Chip tone="danger">
                      <XCircle size={11} aria-hidden /> differ
                    </Chip>
                  )}
                  <span className="text-muted">{allEqual ? "All governed metrics agree." : "At least one governed metric differs."}</span>
                </div>
              )}
            </Stage>

            <Stage
              n={8}
              icon={<Fingerprint size={16} />}
              title="Query evidence and provenance"
              plain={<>Every answer carries its <Term id="provenance">provenance</Term>: which objects were read, when, and the Snowflake query ids you can look up.</>}
              technical="Query ids from Snowflake's query history for the native and CORE statements, with the objects read and the time."
              last
            >
              {native.data ? (
                <div className="space-y-2">
                  <CodeBlock label="Native statement">{native.data.statement}</CodeBlock>
                  <dl className="grid gap-2 text-[13.5px] sm:grid-cols-2">
                    <div>
                      <dt className="text-muted">Semantic view query id</dt>
                      <dd className="break-all font-mono text-ink">{native.data.query_id ?? "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-muted">CORE query id</dt>
                      <dd className="break-all font-mono text-ink">{native.data.reconciliation.core_query_id ?? "—"}</dd>
                    </div>
                  </dl>
                  <ProvenanceBar provenance={native.data.provenance} compact />
                </div>
              ) : (
                <p className="text-[14px] text-muted">{live ? "Waiting for Snowflake…" : "No Snowflake query was run on this backend."}</p>
              )}
            </Stage>
          </ol>
          </StageCtx.Provider>
        </>
      )}
      <StudioNextSteps className="mt-12" />
    </PageContainer>
  );
}
