"use client";

import { ArrowLeft, ArrowRight, CircleCheck, OctagonAlert } from "lucide-react";

import { useBridge } from "@/lib/api/hooks";
import type { BridgeClass } from "@/lib/api/types";
import { visualFor } from "@/lib/graph/visual";

import { Chip, LoadingBlock, PageHeader, Panel, Stat } from "../ui/primitives";
import { ErrorState } from "../ui/states";

function StatusChip({ status }: { status: string }) {
  if (status === "verified") return <Chip tone="verified" title="Column verified in Snowflake">verified</Chip>;
  if (status === "candidate") return <Chip tone="warning" title="Contract candidate; not yet verified in Snowflake">candidate</Chip>;
  return <Chip tone="danger" title="Not in the data contract">unknown</Chip>;
}

function ColumnHeading({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-muted">{children}</h3>;
}

function ClassBridge({ k }: { k: BridgeClass }) {
  const v = visualFor(k.class_name);
  return (
    <Panel
      title={k.label}
      meta={<span className="font-mono">{k.triples_map}</span>}
      bodyClassName="grid gap-5 lg:grid-cols-[1fr_1.25fr_1.35fr]"
    >
      <section aria-label={`${k.label}: ontology`}>
        <ColumnHeading>Ontology</ColumnHeading>
        <p className="flex items-center gap-2 text-[13px] font-medium text-ink">
          <span aria-hidden className="text-muted">{v.glyph}</span>
          rev:{k.class_name}
        </p>
        <p className="mt-1 text-[12px] text-muted">{[...k.ancestors].reverse().join(" › ")}</p>
        <p className="mt-3 break-all font-mono text-[11.5px] text-body">{k.subject_template}</p>
        {k.relationships.length > 0 && (
          <ul className="mt-3 space-y-1.5 text-[12px]" aria-label={`${k.label} relationships`}>
            {k.relationships.map((r) => (
              <li key={`${r.triples_map}-${r.property}`} className="text-body">
                <span className="font-mono text-ink">{r.property}</span> <ArrowRight size={11} className="inline text-muted" aria-hidden /> {r.target_class}
                <span className="block font-mono text-[11px] text-muted">
                  {r.source === "foreign_key" ? `FK ${r.columns.join(", ")}` : `ENTITY_RELATIONSHIPS · ${r.codes.join(" | ")}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label={`${k.label}: Snowflake columns`}>
        <ColumnHeading>Snowflake · R2RML</ColumnHeading>
        <p className="mb-2 font-mono text-[12px] text-ink">{k.table}</p>
        <table className="w-full text-[12px]">
          <thead className="sr-only"><tr><th>Column</th><th>Predicate</th><th>Status</th></tr></thead>
          <tbody>
            {k.attributes.map((a) => (
              <tr key={a.column} className="border-t border-hairline">
                <td className="py-1 pr-2 font-mono text-ink">{a.column}</td>
                <td className="py-1 pr-2 font-mono text-muted">
                  <ArrowRight size={11} className="mr-1 inline" aria-hidden />{a.predicate}{a.datatype ? ` (${a.datatype})` : ""}
                </td>
                <td className="py-1 text-right"><StatusChip status={a.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section aria-label={`${k.label}: Ossie`}>
        <ColumnHeading>Apache Ossie</ColumnHeading>
        {k.ossie.length === 0 ? (
          <p className="text-[12px] text-muted">No Ossie dataset in Git reads {k.table} yet.</p>
        ) : k.ossie.map((d) => (
          <div key={`${d.model_id}-${d.dataset}`} className="mb-3 last:mb-0">
            <p className="text-[12.5px] text-ink"><span className="font-medium">{d.model}</span> · {d.dataset}</p>
            <p className="font-mono text-[11px] text-muted">{d.location}</p>
            <table className="mt-1.5 w-full text-[12px]">
              <thead className="sr-only"><tr><th>Field</th><th>Column and predicate</th></tr></thead>
              <tbody>
                {d.fields.map((f) => (
                  <tr key={f.name} className="border-t border-hairline">
                    <td className="py-1 pr-2 font-mono text-ink">{f.name}{f.is_time && <Chip className="ml-1.5">time</Chip>}</td>
                    <td className="py-1 font-mono text-muted">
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
            <li key={i} className="flex gap-2 text-[12.5px] text-danger"><OctagonAlert size={14} aria-hidden className="mt-0.5" />{f.code}: {f.message}</li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function ModelBridge() {
  const q = useBridge();
  return (
    <div className="mx-auto max-w-[1280px] space-y-6 px-4 py-6 lg:px-8">
      <PageHeader
        eyebrow="Ontology"
        title="Model bridge"
        description="How each ontology class is populated from Snowflake (W3C R2RML) and which Apache Ossie fields and metrics read the same columns. Every link is checked; columns not yet verified in Snowflake are marked."
      />
      {q.isLoading && <LoadingBlock rows={6} />}
      {q.error && <ErrorState error={q.error} />}
      {q.data && (
        <>
          <Panel title="Mapping checks" meta={<span className="font-mono">{q.data.mapping_source}</span>}>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Consistent" value={q.data.conforms ? "Yes" : "No"} tone={q.data.conforms ? "verified" : "danger"} />
              <Stat label="TriplesMaps" value={q.data.triples_maps} />
              <Stat label="Verified columns" value={q.data.columns.verified ?? 0} tone="verified" />
              <Stat label="Candidate columns" value={q.data.columns.candidate ?? 0} hint="named in contracts.py, not yet verified" />
            </dl>
            {q.data.findings.length === 0
              ? <p className="mt-3 flex items-center gap-1.5 text-[12.5px] text-verified"><CircleCheck size={14} aria-hidden /> No mapping findings.</p>
              : (
                <ul className="mt-3 space-y-1" aria-label="Mapping findings">
                  {q.data.findings.map((f, i) => <li key={i} className={f.severity === "error" ? "text-[12.5px] text-danger" : "text-[12.5px] text-warning"}>{f.code} · {f.subject}: {f.message}</li>)}
                </ul>
              )}
            <p className="mt-3 text-[12px] leading-relaxed text-muted">
              {q.data.method}{" "}
              <a className="text-accent underline underline-offset-2" href="/api/revora/api/v1/ontology/mappings" target="_blank" rel="noreferrer">View the mapping (Turtle)</a>
            </p>
          </Panel>
          {q.data.classes.map((k) => <ClassBridge key={k.class_name} k={k} />)}
        </>
      )}
    </div>
  );
}
