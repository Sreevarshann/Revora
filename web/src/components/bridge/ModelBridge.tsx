"use client";

import { ArrowLeft, ArrowRight, CircleCheck, Database, Gauge, OctagonAlert } from "lucide-react";
import { useState, type ReactNode } from "react";

import { useBridge } from "@/lib/api/hooks";
import type { BridgeClass } from "@/lib/api/types";
import { useExperience } from "@/lib/experience";
import { CLASS_MEANING } from "@/lib/graph/legend";
import { visualFor } from "@/lib/graph/visual";

import { Evidence, GuidedNote, Reveal, Term, Tile } from "../ui/canvas";
import { cx } from "../ui/cx";
import { Chip, LoadingBlock, PageContainer, PageHeader, Stat } from "../ui/primitives";
import { ErrorState } from "../ui/states";
import { ClassBadge } from "../explorer/ClassBadge";
import { ExploreNextSteps } from "../explorer/ExploreNextSteps";

function StatusChip({ status }: { status: string }) {
  if (status === "verified") return <Chip tone="verified" title="Column verified in Snowflake">verified</Chip>;
  if (status === "candidate") return <Chip tone="warning" title="Contract candidate; not yet verified in Snowflake">candidate</Chip>;
  return <Chip tone="danger" title="Not in the data contract">unknown</Chip>;
}

function ColumnHeading({ children, step }: { children: ReactNode; step: number }) {
  return (
    <h3 className="mb-2.5 flex items-center gap-2 text-[13px] font-medium text-muted">
      <span aria-hidden className="tnum grid size-5 place-items-center rounded-full bg-recessed text-[11.5px] text-ink">{step}</span>
      {children}
    </h3>
  );
}

const metricsOf = (k: BridgeClass) => [...new Set(k.ossie.flatMap((d) => d.metrics))];
const shortTable = (t: string | null) => (t ? t.split(".").slice(-1)[0] : "no table");

/** The whole bridge in one picture: class → Snowflake table and columns → governed metrics. */
function BridgeMap({ classes, selected, onSelect }: { classes: BridgeClass[]; selected: string; onSelect: (c: string) => void }) {
  return (
    <ul className="space-y-1.5" aria-label="Class to data to metrics">
      {classes.map((k) => {
        const metrics = metricsOf(k);
        const verified = k.attributes.filter((a) => a.status === "verified").length;
        const on = k.class_name === selected;
        return (
          <li key={k.class_name}>
          <button
            type="button"
            aria-pressed={on}
            onClick={() => onSelect(k.class_name)}
            className={cx(
              "grid w-full items-center gap-2 rounded-[12px] border p-2.5 text-left transition-colors duration-150 md:grid-cols-[minmax(0,1fr)_24px_minmax(0,1.1fr)_24px_minmax(0,1.4fr)]",
              on ? "border-accent-fill bg-accent-soft/50" : "border-transparent bg-recessed/60 hover:bg-hover",
            )}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <ClassBadge cls={k.class_name} size={30} />
              <span className="min-w-0">
                <span className="block truncate text-[14.5px] font-semibold text-ink">{k.label}</span>
                <span className="block truncate text-[13px] text-muted">{CLASS_MEANING[k.class_name] ?? "An ontology class"}</span>
              </span>
            </span>
            <ArrowRight size={15} aria-hidden className="hidden justify-self-center text-faint md:block" />
            <span className="flex min-w-0 items-center gap-2 rounded-[10px] border border-hairline bg-panel px-2.5 py-1.5">
              <Database size={14} aria-hidden className="shrink-0 text-muted" />
              <span className="min-w-0">
                <span className="block truncate font-mono text-[13px] text-ink">{shortTable(k.table)}</span>
                <span className="block text-[12.5px] text-muted"><span className="tnum">{k.attributes.length}</span> column{k.attributes.length === 1 ? "" : "s"} · <span className="tnum">{verified}</span> verified</span>
              </span>
            </span>
            <ArrowRight size={15} aria-hidden className="hidden justify-self-center text-faint md:block" />
            <span className="flex min-w-0 flex-wrap items-center gap-1">
              {metrics.length ? (
                <>
                  <Gauge size={14} aria-hidden className="mr-0.5 text-accent" />
                  {metrics.slice(0, 4).map((m) => <Chip key={m} tone="accent"><span className="font-mono">{m}</span></Chip>)}
                  {metrics.length > 4 && <span className="text-[13px] text-muted">+{metrics.length - 4} more</span>}
                </>
              ) : <span className="text-[13.5px] text-muted">No governed metric reads this yet</span>}
            </span>
          </button>
          </li>
        );
      })}
    </ul>
  );
}

function ClassBridge({ k }: { k: BridgeClass }) {
  const { expert } = useExperience();
  const v = visualFor(k.class_name);
  return (
    <Reveal>
      <Tile
        title={k.label}
        eyebrow={v.label}
        icon={<ClassBadge cls={k.class_name} size={22} />}
        actions={expert ? <span className="hidden font-mono text-[12.5px] text-muted sm:inline">{k.triples_map}</span> : undefined}
        bodyClassName="grid gap-6 lg:grid-cols-[1fr_1.25fr_1.35fr]"
      >
        <section aria-label={`${k.label}: ontology`}>
          <ColumnHeading step={1}>On the map</ColumnHeading>
          <p className="text-[14px] text-body">{CLASS_MEANING[k.class_name] ?? "An ontology class"}.</p>
          <p className="mt-2 font-mono text-[13.5px] font-medium text-ink">rev:{k.class_name}</p>
          <p className="mt-0.5 text-[13px] text-muted">{[...k.ancestors].reverse().join(" › ")}</p>
          {expert && <p className="mt-2 break-all font-mono text-[12.5px] text-body">{k.subject_template}</p>}
          {k.relationships.length > 0 && (
            <ul className="mt-3 space-y-1.5 text-[13.5px]" aria-label={`${k.label} relationships`}>
              {k.relationships.map((r) => (
                <li key={`${r.triples_map}-${r.property}-${r.source}`} className="text-body">
                  <span className="font-mono text-ink">{r.property}</span> <ArrowRight size={11} className="inline text-muted" aria-hidden /> {r.target_class}
                  <span className="block font-mono text-[12px] text-muted">
                    {r.source === "foreign_key" ? `FK ${r.columns.join(", ")}` : `ENTITY_RELATIONSHIPS · ${r.codes.join(" | ")}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label={`${k.label}: Snowflake columns`}>
          <ColumnHeading step={2}><Term id="snowflake">Snowflake</Term> columns</ColumnHeading>
          <p className="mb-2 break-all font-mono text-[13px] text-ink">{k.table}</p>
          <table className="w-full text-[13.5px]">
            <thead className="sr-only"><tr><th>Column</th><th>Predicate</th><th>Status</th></tr></thead>
            <tbody>
              {k.attributes.map((a) => (
                <tr key={a.column} className="border-t border-hairline">
                  <td className="whitespace-nowrap py-1.5 pr-3 align-top font-mono text-ink">{a.column}</td>
                  <td className="py-1.5 pr-2 align-top font-mono text-muted">
                    <ArrowRight size={11} className="mr-1 inline" aria-hidden />{a.predicate}{a.datatype ? ` (${a.datatype})` : ""}
                  </td>
                  <td className="py-1.5 text-right"><StatusChip status={a.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section aria-label={`${k.label}: Ossie`}>
          <ColumnHeading step={3}><Term id="governed-metric">Governed metrics</Term> · Apache Ossie</ColumnHeading>
          {k.ossie.length === 0 ? (
            <p className="text-[13.5px] text-muted">No Ossie dataset in Git reads {k.table} yet.</p>
          ) : k.ossie.map((d) => (
            <div key={`${d.model_id}-${d.dataset}`} className="mb-3 last:mb-0">
              <p className="text-[14px] text-ink"><span className="font-medium">{d.model}</span> · {d.dataset}</p>
              <p className="font-mono text-[12px] text-muted">{d.location}</p>
              <table className="mt-1.5 w-full text-[13.5px]">
                <thead className="sr-only"><tr><th>Field</th><th>Column and predicate</th></tr></thead>
                <tbody>
                  {d.fields.map((f) => (
                    <tr key={f.name} className="border-t border-hairline">
                      <td className="py-1.5 pr-2 font-mono text-ink">{f.name}{f.is_time && <Chip className="ml-1.5">time</Chip>}</td>
                      <td className="py-1.5 font-mono text-muted">
                        {f.predicate
                          ? <><ArrowLeft size={11} className="mr-1 inline" aria-hidden />{f.column} <ArrowRight size={11} className="mx-0.5 inline" aria-hidden /> {f.predicate}</>
                          : <span title="Expression is not a single mapped column">{f.expression}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {d.metrics.length > 0 && (
                <p className="mt-2 flex flex-wrap gap-1" aria-label={`${d.model} metrics`}>
                  {d.metrics.map((m) => <Chip key={m} tone="accent">{m}</Chip>)}
                </p>
              )}
            </div>
          ))}
        </section>
        {k.findings.length > 0 && (
          <ul className="space-y-1 lg:col-span-3" aria-label={`${k.label} mapping findings`}>
            {k.findings.map((f, i) => (
              <li key={i} className="flex gap-2 text-[13.5px] text-danger"><OctagonAlert size={14} aria-hidden className="mt-0.5" />{f.code}: {f.message}</li>
            ))}
          </ul>
        )}
      </Tile>
    </Reveal>
  );
}

export function ModelBridge() {
  const q = useBridge();
  const [picked, setPicked] = useState<string | null>(null);
  const classes = q.data?.classes ?? [];
  // Default to the first class a governed metric reads, so the full chain is visible on arrival.
  const selected = picked ?? (classes.find((k) => metricsOf(k).length) ?? classes[0])?.class_name ?? "";
  const current = classes.find((k) => k.class_name === selected);
  return (
    <PageContainer>
      <PageHeader />
      <div className="space-y-4">
        <GuidedNote title="How to read this">
          Each row reads left to right: the kind of entity, the <Term id="snowflake">Snowflake</Term> table behind it, and the{" "}
          <Term id="governed-metric">governed metrics</Term> that count it. Pick a row for its columns and <Term id="ossie">Apache Ossie</Term> fields.
        </GuidedNote>
        {q.isLoading && <LoadingBlock rows={6} label="Loading the model bridge" />}
        {q.error && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
        {q.data && (
          <>
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
              <Tile title="Class → data → metrics">
                <BridgeMap classes={q.data.classes} selected={selected} onSelect={setPicked} />
              </Tile>
              <Tile title="Mapping checks">
                <dl className="grid grid-cols-2 gap-3">
                  <Stat label="Consistent" value={q.data.conforms ? "Yes" : "No"} tone={q.data.conforms ? "verified" : "danger"} />
                  <Stat label="TriplesMaps" value={q.data.triples_maps} />
                  <Stat label="Verified columns" value={q.data.columns.verified ?? 0} tone="verified" />
                  <Stat label="Candidate columns" value={q.data.columns.candidate ?? 0} hint="named in contracts.py, not yet verified" />
                </dl>
                {q.data.findings.length === 0
                  ? <p className="mt-3 flex items-center gap-1.5 text-[13.5px] text-verified"><CircleCheck size={14} aria-hidden /> No mapping findings.</p>
                  : (
                    <ul className="mt-3 space-y-1" aria-label="Mapping findings">
                      {q.data.findings.map((f, i) => <li key={i} className={f.severity === "error" ? "text-[13.5px] text-danger" : "text-[13.5px] text-warning"}>{f.code} · {f.subject}: {f.message}</li>)}
                    </ul>
                  )}
                <Evidence className="mt-3" title="How this is checked" summary={q.data.mapping_source}>
                  <p className="text-[13.5px] leading-relaxed">{q.data.method}</p>
                  <a className="mt-2 inline-block text-[13.5px] font-medium text-accent underline underline-offset-2" href="/api/revora/api/v1/ontology/mappings" target="_blank" rel="noreferrer">View the mapping (Turtle)</a>
                </Evidence>
              </Tile>
            </div>
            {current && <ClassBridge key={current.class_name} k={current} />}
          </>
        )}
      </div>
      <ExploreNextSteps className="mt-10" />
    </PageContainer>
  );
}
