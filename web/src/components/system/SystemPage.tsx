"use client";

import { ArrowRight, Ban, Cable, Database, FileCheck2, Gauge, ListChecks, ServerCog, ShieldCheck, ShieldHalf } from "lucide-react";
import Link from "next/link";

import { useContract, useReadiness, useSystemInfo } from "@/lib/api/hooks";
import type { Readiness, SystemInfo } from "@/lib/api/types";

import { ShaclReportView } from "../quality/Shacl";
import { Evidence, GuidedNote, NextSteps, Term, Tile } from "../ui/canvas";
import { Chip, LoadingBlock, PageContainer, PageHeader } from "../ui/primitives";
import { ErrorState } from "../ui/states";

const LIMIT_PLAIN: Record<string, string> = {
  max_rows: "rows returned by any one request, at most",
  max_graph_depth: "steps a relationship search may follow",
  max_graph_nodes: "entities drawn on the map at once",
  query_timeout_seconds: "seconds before a Snowflake query is abandoned",
};

const CAPABILITY_PLAIN: Record<string, string> = {
  sql_execution: "Run SQL you type",
  writes: "Write to your data",
  ossie_import: "Import models by itself",
  reasoning: "Reasoning",
  ai: "AI",
  native_ontology: "Ontology engine",
};

function snowflakeField(ready: Readiness | undefined, key: string): string | null {
  const v = ready?.snowflake?.[key];
  return typeof v === "string" || typeof v === "number" ? String(v) : null;
}

function SourceHeadline({ info, ready }: { info: SystemInfo; ready?: Readiness }) {
  const fixture = info.data_source === "fixture";
  const role = snowflakeField(ready, "role");
  const warehouse = snowflakeField(ready, "warehouse");
  return (
    <div className="space-y-3">
      <p className="font-display text-[20px] font-semibold leading-snug tracking-[-0.015em] text-ink sm:text-[22px]">
        {fixture ? "Using labelled fixture data, not Snowflake" : ready?.status === "ok" ? "Reading live data from Snowflake" : "Configured for Snowflake"}
      </p>
      <p className="max-w-2xl text-[14px] leading-relaxed text-body">
        {fixture ? (
          <>This backend is running on a small synthetic data set kept in the repository. Every screen marks it as fixture data. Connect <Term id="snowflake">Snowflake</Term> to read the real tables.</>
        ) : (
          <>Every number comes from <Term id="snowflake">Snowflake</Term> through a read-only role. Revora never changes your tables.</>
        )}
      </p>
      {(role || warehouse) && (
        <dl className="flex flex-wrap gap-2">
          {role && (
            <div className="rounded-full bg-recessed px-3 py-1 text-[12.5px]">
              <dt className="inline text-muted">Role </dt>
              <dd className="inline font-mono text-ink">{role}</dd>
            </div>
          )}
          {warehouse && (
            <div className="rounded-full bg-recessed px-3 py-1 text-[12.5px]">
              <dt className="inline text-muted">Warehouse </dt>
              <dd className="inline font-mono text-ink">{warehouse}</dd>
            </div>
          )}
        </dl>
      )}
    </div>
  );
}

export function SystemPage() {
  const info = useSystemInfo();
  const ready = useReadiness();
  const contract = useContract();
  return (
    <PageContainer>
      <PageHeader />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-12">
        <Tile title="Where the data comes from" eyebrow="Data source" icon={<Database size={15} />} accent className="lg:col-span-12">
          <div aria-live="polite" className="min-h-[136px]">
            {info.isLoading && <LoadingBlock rows={3} label="Loading the data source" />}
            {info.error && <ErrorState error={info.error} compact />}
            {info.data && <SourceHeadline info={info.data} ready={ready.data} />}
          </div>
        </Tile>

        <Tile title="Backend" eyebrow="Configuration" icon={<ServerCog size={15} />} className="lg:col-span-6">
          <div className="min-h-[176px]">
            {info.isLoading && <LoadingBlock rows={4} />}
            {info.error && <ErrorState error={info.error} compact />}
            {info.data && (
              <dl className="grid grid-cols-[minmax(0,1fr)] gap-x-4 gap-y-2 text-[13px] sm:grid-cols-[auto_minmax(0,1fr)]">
                <dt className="text-muted">Version</dt><dd className="font-mono text-ink">{info.data.version}</dd>
                <dt className="text-muted">Environment</dt><dd className="text-ink">{info.data.env}</dd>
                <dt className="text-muted">Data source</dt><dd><Chip tone={info.data.data_source === "fixture" ? "warning" : "verified"}>{info.data.data_source}</Chip></dd>
                <dt className="text-muted">Snowflake settings</dt>
                <dd>
                  {info.data.snowflake_configured ? (
                    <Chip tone="verified">complete</Chip>
                  ) : (
                    <span className="flex flex-wrap gap-1">{info.data.missing_settings.map((m) => <Chip key={m} className="max-w-full whitespace-normal! break-all font-mono">{m}</Chip>)}</span>
                  )}
                </dd>
              </dl>
            )}
          </div>
          <p className="mt-3 text-[12px] text-muted">No secret values are ever shown, only whether settings are present.</p>
        </Tile>

        <Tile title="Readiness" eyebrow="Live check" icon={<Cable size={15} />} className="lg:col-span-6">
          <div aria-live="polite" className="space-y-2 text-[13px]">
            {ready.isLoading && <LoadingBlock rows={2} />}
            {ready.data && (
              <>
                <p className="flex flex-wrap items-center gap-2">
                  <Chip tone={ready.data.status === "ok" ? "verified" : "warning"}>{ready.data.status}</Chip>
                  <span className="text-body">
                    {ready.data.status === "ok" ? "The backend answered and its data source is reachable." : ready.data.status === "not_configured" ? "The data source is not configured." : "The data source could not be reached."}
                  </span>
                </p>
                {ready.data.detail && <p className="text-body">{ready.data.detail}</p>}
                {ready.data.snowflake && (
                  <Evidence title="Snowflake session details">
                    <p className="break-all font-mono text-[12px] text-muted">{JSON.stringify(ready.data.snowflake)}</p>
                  </Evidence>
                )}
              </>
            )}
            {ready.error && <ErrorState error={ready.error} compact />}
          </div>
        </Tile>

        <Tile title="What Revora can and cannot do" eyebrow="Safeguards" icon={<ShieldHalf size={15} />} className="lg:col-span-7">
          {info.isLoading && <LoadingBlock rows={4} />}
          {info.error && <ErrorState error={info.error} compact />}
          {info.data && (
            <>
              <GuidedNote className="mb-3">These limits are enforced by the backend on every request, whoever is asking.</GuidedNote>
              <ul className="space-y-2" aria-label="Capabilities">
                {Object.entries(info.data.capabilities).map(([k, v]) => {
                  const none = /^(none|disabled)\b/i.test(v);
                  return (
                    <li key={k} className="flex gap-2.5 rounded-[12px] border border-hairline px-3 py-2 text-[12.5px]">
                      {none ? <Ban size={15} aria-hidden className="mt-0.5 shrink-0 text-muted" /> : <ShieldCheck size={15} aria-hidden className="mt-0.5 shrink-0 text-verified" />}
                      <div className="min-w-0">
                        <p className="font-medium text-ink">
                          {CAPABILITY_PLAIN[k] ?? k.replaceAll("_", " ")} <span className="font-mono text-[11px] font-normal text-muted">{k.replaceAll("_", " ")}</span>
                        </p>
                        <p className="text-body">{v}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </Tile>

        <Tile title="Limits" eyebrow="Bounded by design" icon={<Gauge size={15} />} className="lg:col-span-5">
          {info.isLoading && <LoadingBlock rows={4} />}
          {info.error && <ErrorState error={info.error} compact />}
          {info.data && (
            <dl className="grid grid-cols-2 gap-2">
              {Object.entries(info.data.limits).map(([k, v]) => (
                <div key={k} className="min-w-0 rounded-[14px] bg-recessed px-3 py-2.5">
                  <dt className="text-[11.5px] text-muted">{k.replaceAll("_", " ")}</dt>
                  <dd className="tnum mt-0.5 font-display text-[22px] font-semibold leading-none text-ink">{v}</dd>
                  {LIMIT_PLAIN[k] && <dd className="mt-1 text-[11.5px] leading-snug text-muted">{LIMIT_PLAIN[k]}</dd>}
                </div>
              ))}
            </dl>
          )}
        </Tile>

        <Tile title="Ontology constraints" eyebrow="SHACL · ontology/shapes.ttl" icon={<ListChecks size={15} />} className="lg:col-span-12"
          actions={<Link href="/governance#quality" className="inline-flex min-h-11 items-center gap-1 rounded text-[12.5px] font-medium text-accent hover:underline sm:min-h-0">Trust centre <ArrowRight size={13} aria-hidden /></Link>}>
          <p className="mb-3 max-w-3xl text-[13.5px] leading-relaxed text-body">
            <Term id="shacl">SHACL</Term> rules describe what valid data must look like, for example that every application has an owner.
          </p>
          <ShaclReportView />
        </Tile>

        <Tile title="Data contract" eyebrow="INFORMATION_SCHEMA vs contracts.py" icon={<FileCheck2 size={15} />} className="lg:col-span-12">
          <p className="mb-3 max-w-3xl text-[13.5px] leading-relaxed text-body">
            The <Term id="data-contract">data contract</Term> lists the tables and columns Revora expects. Here it is checked against what the
            Snowflake role can actually see.
          </p>
          <div aria-live="polite">
            {contract.isLoading && <LoadingBlock rows={5} />}
            {contract.error && <ErrorState error={contract.error} compact />}
            {contract.data && (
              <>
                <p className="mb-3 text-[12.5px] text-muted">{contract.data.note}</p>
                <div className="-mx-1 overflow-x-auto">
                  <table className="w-full min-w-[620px] text-[12.5px]">
                    <caption className="sr-only">Expected tables, whether they are visible, and their resolved column mapping</caption>
                    <thead className="text-left text-[11px] uppercase tracking-[0.06em] text-muted">
                      <tr>
                        <th scope="col" className="px-1 pb-1.5 pr-3">Table</th>
                        <th scope="col" className="px-1 pb-1.5 pr-3">Visible</th>
                        <th scope="col" className="px-1 pb-1.5 pr-3">Resolved mapping</th>
                        <th scope="col" className="px-1 pb-1.5">Issues</th>
                      </tr>
                    </thead>
                    <tbody>
                      {contract.data.tables.map((t) => (
                        <tr key={t.table} className="border-t border-hairline align-top">
                          <td className="px-1 py-2 pr-3 font-mono text-ink">{t.table}</td>
                          <td className="px-1 py-2 pr-3">{t.present ? <Chip tone="verified">yes</Chip> : <Chip tone="danger">no</Chip>}</td>
                          <td className="px-1 py-2 pr-3 font-mono text-[11.5px] text-body">
                            {Object.entries(t.resolved).map(([k, v]) => `${k}=${v}`).join(" · ") || "–"}
                            {t.verified_columns.length > 0 && <p className="mt-0.5 font-sans text-verified">verified: {t.verified_columns.join(", ")}</p>}
                          </td>
                          <td className="px-1 py-2 text-warning">
                            {[...t.errors, ...t.missing_verified.map((m) => `missing verified column ${m}`)].join("; ") || <span className="text-muted">none</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Evidence title="Columns the role can see" className="mt-3">
                  <dl className="space-y-2">
                    {contract.data.tables.map((t) => (
                      <div key={t.table}>
                        <dt className="font-mono text-[11.5px] font-semibold text-ink">{t.table}</dt>
                        <dd className="break-words font-mono text-[11.5px] text-body">{t.columns.join(", ") || "none visible"}</dd>
                      </div>
                    ))}
                  </dl>
                </Evidence>
              </>
            )}
          </div>
        </Tile>
      </div>
      <NextSteps
        className="mt-8"
        steps={[
          { href: "/governance", label: "Open the Trust centre", description: "Reconciliation, data-quality checks, reasoning and lineage.", icon: <ShieldCheck size={15} /> },
          { href: "/bridge", label: "See the data bridge", description: "How each entity maps to these tables and columns.", icon: <Cable size={15} /> },
          { href: "/", label: "Back to the overview", description: "Today's operational health at a glance.", icon: <Database size={15} /> },
        ]}
      />
    </PageContainer>
  );
}
