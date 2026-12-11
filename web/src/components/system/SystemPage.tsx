"use client";

import { useContract, useReadiness, useSystemInfo } from "@/lib/api/hooks";

import { ShaclReportView } from "../quality/Shacl";
import { Chip, LoadingBlock, PageHeader, Panel } from "../ui/primitives";
import { ErrorState } from "../ui/states";

export function SystemPage() {
  const info = useSystemInfo();
  const ready = useReadiness();
  const contract = useContract();
  return (
    <div className="mx-auto max-w-[1200px] space-y-6 px-4 py-6 lg:px-8">
      <PageHeader eyebrow="Diagnostics" title="System"
        description="Environment, data-source readiness, ontology constraints and the data contract. No secret values are ever shown, only whether settings are present." />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
        <Panel title="Backend">
          {info.isLoading && <LoadingBlock rows={4} />}
          {info.error && <ErrorState error={info.error} compact />}
          {info.data && (
            <dl className="grid grid-cols-[minmax(0,1fr)] gap-x-4 sm:grid-cols-[auto_minmax(0,1fr)] gap-y-1.5 text-[13px]">
              <dt className="text-muted">Version</dt><dd className="font-mono text-ink">{info.data.version}</dd>
              <dt className="text-muted">Environment</dt><dd className="text-ink">{info.data.env}</dd>
              <dt className="text-muted">Data source</dt><dd><Chip tone={info.data.data_source === "fixture" ? "warning" : "verified"}>{info.data.data_source}</Chip></dd>
              <dt className="text-muted">Snowflake settings</dt>
              <dd>{info.data.snowflake_configured ? <Chip tone="verified">complete</Chip> : <span className="flex flex-wrap gap-1">{info.data.missing_settings.map((m) => <Chip key={m} className="max-w-full whitespace-normal! break-all font-mono">{m}</Chip>)}</span>}</dd>
              {Object.entries(info.data.limits).map(([k, v]) => (<div key={k} className="contents"><dt className="text-muted">{k.replaceAll("_", " ")}</dt><dd className="tnum text-ink">{v}</dd></div>))}
            </dl>
          )}
        </Panel>
        <Panel title="Readiness">
          {ready.isLoading && <LoadingBlock rows={2} />}
          {ready.data && (
            <div className="space-y-2 text-[13px]">
              <Chip tone="verified">{ready.data.status}</Chip>
              <p className="text-body">{ready.data.detail}</p>
              {ready.data.snowflake && <p className="break-all font-mono text-[12px] text-muted">{JSON.stringify(ready.data.snowflake)}</p>}
            </div>
          )}
          {ready.error && <ErrorState error={ready.error} compact />}
          {info.data && (
            <ul className="mt-4 space-y-1 text-[12.5px] text-body">
              {Object.entries(info.data.capabilities).map(([k, v]) => <li key={k}><span className="font-medium text-ink">{k.replaceAll("_", " ")}:</span> {v}</li>)}
            </ul>
          )}
        </Panel>
      </div>
      <Panel title="Ontology constraints" meta="SHACL · ontology/shapes.ttl">
        <ShaclReportView />
      </Panel>
      <Panel title="Data contract" meta="INFORMATION_SCHEMA vs contracts.py">
        {contract.isLoading && <LoadingBlock rows={5} />}
        {contract.error && <ErrorState error={contract.error} compact />}
        {contract.data && (
          <>
            <p className="mb-3 text-[12.5px] text-muted">{contract.data.note}</p>
            <table className="w-full text-[12.5px]">
              <thead className="text-left text-[11px] uppercase tracking-[0.06em] text-muted"><tr><th className="pb-1 pr-3">Table</th><th className="pr-3">Visible</th><th className="pr-3">Resolved mapping</th><th>Issues</th></tr></thead>
              <tbody>
                {contract.data.tables.map((t) => (
                  <tr key={t.table} className="border-t border-hairline align-top">
                    <td className="py-1.5 pr-3 font-mono text-ink">{t.table}</td>
                    <td className="py-1.5 pr-3">{t.present ? <Chip tone="verified">yes</Chip> : <Chip tone="danger">no</Chip>}</td>
                    <td className="py-1.5 pr-3 font-mono text-[11.5px] text-body">{Object.entries(t.resolved).map(([k, v]) => `${k}=${v}`).join(" · ") || "–"}
                      {t.verified_columns.length > 0 && <p className="mt-0.5 font-sans text-verified">verified: {t.verified_columns.join(", ")}</p>}</td>
                    <td className="py-1.5 text-warning">{[...t.errors, ...t.missing_verified.map((m) => `missing verified column ${m}`)].join("; ") || <span className="text-muted">none</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </Panel>
    </div>
  );
}
