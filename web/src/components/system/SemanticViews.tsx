"use client";

import { Lock, Sigma } from "lucide-react";
import { useState } from "react";

import { useSemanticView, useSemanticViews } from "@/lib/api/hooks";

import { Chip, EmptyState, LoadingBlock, PageHeader, Panel } from "../ui/primitives";
import { ErrorState, ProvenanceBar } from "../ui/states";

function Detail({ schema, name }: { schema: string; name: string }) {
  const q = useSemanticView(schema, name);
  if (q.isLoading) return <LoadingBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} />;
  const d = q.data!;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-display text-[20px] font-semibold text-ink">{d.view.schema_name}.{d.view.name}</h2>
        {d.view.protected && <Chip tone="warning"><Lock size={11} aria-hidden /> protected reference</Chip>}
      </div>
      <ProvenanceBar provenance={d.provenance} />
      <Panel title="Metrics" meta={`${d.metrics.length}`}>
        <ul className="divide-y divide-hairline text-[12.5px]">
          {d.metrics.map((m, i) => (
            <li key={i} className="py-1.5">
              <span className="font-mono text-ink">{String(m.parent_entity ? `${m.parent_entity}.` : "")}{String(m.object_name)}</span>{" "}
              <Chip>{String(m.object_kind)}</Chip>
              {m.property === "EXPRESSION" && <code className="ml-2 font-mono text-muted">{String(m.property_value)}</code>}
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="DESCRIBE output" meta={`${d.objects.length} rows`}>
        <div className="max-h-[420px] overflow-auto">
          <table className="w-full text-[12px]">
            <thead className="sticky top-0 bg-panel text-left text-[11px] uppercase tracking-[0.06em] text-muted">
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
      </Panel>
    </div>
  );
}

export function SemanticViews() {
  const q = useSemanticViews();
  const [sel, setSel] = useState<{ schema: string; name: string } | null>(null);
  return (
    <div className="mx-auto max-w-[1300px] space-y-6 px-4 py-6 lg:px-8">
      <PageHeader eyebrow="Snowflake" title="Semantic views"
        description="Read-only inventory via SHOW SEMANTIC VIEWS and DESCRIBE SEMANTIC VIEW. Revora never creates or replaces views from this app." />
      {q.isLoading && <LoadingBlock rows={4} />}
      {q.error && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {q.data && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
          <nav aria-label="Semantic views">
            {q.data.views.length === 0 ? <EmptyState title="No semantic views visible to this role" /> : (
              <ul className="space-y-1.5">
                {q.data.views.map((v) => {
                  const active = sel?.name === v.name && sel?.schema === v.schema_name;
                  return (
                    <li key={`${v.schema_name}.${v.name}`}>
                      <button type="button" onClick={() => setSel({ schema: String(v.schema_name), name: v.name })} aria-current={active ? "true" : undefined}
                        className={`w-full rounded-[8px] border p-3 text-left ${active ? "border-accent-fill bg-panel ring-1 ring-accent-fill" : "border-hairline bg-panel hover:bg-recessed"}`}>
                        <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                          {v.protected && <Lock size={12} className="text-warning" aria-label="protected" />}{v.name}
                        </p>
                        <p className="font-mono text-[11px] text-muted">{v.schema_name} · {v.created_on}</p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </nav>
          <section className="min-w-0">
            {sel ? <Detail schema={sel.schema} name={sel.name} /> : <EmptyState title="Select a semantic view" icon={<Sigma size={22} />} />}
          </section>
        </div>
      )}
    </div>
  );
}
