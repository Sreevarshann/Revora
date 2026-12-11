"use client";

import { ArrowUpRight, Boxes, CheckCircle2, Network, Radar } from "lucide-react";
import Link from "next/link";

import { useIncidentSummary, useModelLibrary, useOntology, useRoundTrip } from "@/lib/api/hooks";

import { Chip, LoadingBlock, PageHeader, Panel, Stat } from "../ui/primitives";
import { ErrorState, ProvenanceBar } from "../ui/states";

function IncidentPanel() {
  const q = useIncidentSummary();
  return (
    <Panel title="Service health" meta="SERVICE_HEALTH_V2 definitions" className="lg:col-span-2">
      {q.isLoading && <LoadingBlock rows={3} />}
      {q.error && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {q.data && (
        <>
          <dl className="grid grid-cols-2 gap-6 sm:grid-cols-4">
            <Stat label="Total incidents" value={q.data.metrics.total_incidents} />
            <Stat label="Unresolved" value={q.data.metrics.unresolved_incidents} tone={q.data.metrics.unresolved_incidents ? "danger" : undefined} />
            <Stat label="Unresolved critical" value={q.data.metrics.unresolved_critical_incidents} tone={q.data.metrics.unresolved_critical_incidents ? "danger" : undefined} />
            <Stat label="Resolved" value={q.data.metrics.resolved_incidents} tone="verified" />
          </dl>
          <div className="mt-5">
            <p className="mb-1.5 text-[12px] text-muted">By severity</p>
            <SeverityBar m={q.data.metrics} />
          </div>
          <p className="mt-4 text-[12px] text-muted">{q.data.computed_by}</p>
          <ProvenanceBar provenance={q.data.provenance} className="mt-2" />
        </>
      )}
    </Panel>
  );
}

function SeverityBar({ m }: { m: Record<string, number> }) {
  const levels = [
    ["Critical", m.critical_incidents, "var(--danger)"],
    ["High", m.high_incidents, "var(--warning)"],
    ["Medium", m.medium_incidents, "var(--text-muted)"],
    ["Low", m.low_incidents, "var(--text-faint)"],
  ] as const;
  const total = levels.reduce((a, [, v]) => a + (v ?? 0), 0) || 1;
  return (
    <div>
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-recessed" role="img"
        aria-label={levels.map(([l, v]) => `${l} ${v}`).join(", ")}>
        {levels.map(([l, v, c]) => (v ? <div key={l} style={{ width: `${(v / total) * 100}%`, background: c }} className="h-full border-r-2 border-panel last:border-r-0" /> : null))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px]">
        {levels.map(([l, v, c]) => (
          <li key={l} className="flex items-center gap-1.5 text-body">
            <span aria-hidden className="h-2 w-2 rounded-sm" style={{ background: c }} />{l} <span className="tnum font-medium text-ink">{v}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function OntologyPanel() {
  const q = useOntology();
  return (
    <Panel title="Ontology" meta={q.data ? `${q.data.triple_count} triples` : undefined}>
      {q.isLoading && <LoadingBlock rows={3} />}
      {q.error && <ErrorState error={q.error} compact />}
      {q.data && (
        <>
          <dl className="grid grid-cols-2 gap-4">
            <Stat label="Classes" value={q.data.classes.length} />
            <Stat label="Object properties" value={q.data.properties.length} />
          </dl>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {q.data.findings.length === 0
              ? <Chip tone="verified"><CheckCircle2 size={12} aria-hidden /> Structurally valid</Chip>
              : <Chip tone="warning">{q.data.findings.length} findings</Chip>}
            <Chip title={q.data.reasoning}>Asserted hierarchy · no reasoner</Chip>
          </div>
          <Link href="/explorer" className="mt-3 inline-flex items-center gap-1 text-[12.5px] font-medium text-accent hover:underline">
            Open the explorer <ArrowUpRight size={13} aria-hidden />
          </Link>
        </>
      )}
    </Panel>
  );
}

function OssiePanel() {
  const rt = useRoundTrip();
  const lib = useModelLibrary();
  return (
    <Panel title="Apache Ossie interoperability" meta="Ossie 0.1.1">
      {(rt.isLoading || lib.isLoading) && <LoadingBlock rows={3} />}
      {rt.error && <ErrorState error={rt.error} compact />}
      {rt.data && (
        <div>
          <div className="flex items-center gap-2">
            <Chip tone={rt.data.verdict === "ROUND-TRIP VERIFIED" ? "verified" : "warning"}>{rt.data.verdict}</Chip>
            <span className="tnum text-[13px] text-ink">{rt.data.passed}/{rt.data.total} tests</span>
          </div>
          <p className="mt-2 text-[12px] text-muted">{rt.data.scope}</p>
        </div>
      )}
      {lib.data && (
        <p className="mt-3 text-[12.5px] text-body">
          {lib.data.models.length} models in the library · {lib.data.models.filter((m) => m.validation?.status === "pass").length} pass schema + lint
        </p>
      )}
      <Link href="/studio" className="mt-3 inline-flex items-center gap-1 text-[12.5px] font-medium text-accent hover:underline">
        Open Ossie Studio <ArrowUpRight size={13} aria-hidden />
      </Link>
    </Panel>
  );
}

const PATHS = [
  { href: "/explorer", title: "Trace an incident", body: "From an incident to its application, resources, owners and dependants.", icon: Network },
  { href: "/intelligence", title: "Explain exposure", body: "Deterministic impact analysis, with every path and calculation shown.", icon: Radar },
  { href: "/studio/compare", title: "Compare semantic models", body: "Find formatting changes, semantic changes and metric loss between Ossie models.", icon: Boxes },
];

export function Overview() {
  return (
    <div className="mx-auto max-w-[1200px] space-y-6 px-4 py-6 lg:px-8">
      <PageHeader eyebrow="Revora" title="Enterprise semantic intelligence"
        description="One ontology, one governed metric layer and one evidence trail across IT-operations data in Snowflake." />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-3">
        <IncidentPanel />
        <OntologyPanel />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-3">
        <OssiePanel />
        <div className="grid gap-3 sm:grid-cols-3 lg:col-span-2">
          {PATHS.map(({ href, title, body, icon: Icon }) => (
            <Link key={href} href={href}
              className="group rounded-[10px] border border-hairline bg-panel p-4 transition-colors duration-150 hover:border-accent">
              <Icon size={18} className="text-muted group-hover:text-accent" aria-hidden />
              <h2 className="mt-3 text-[14px] font-semibold text-ink">{title}</h2>
              <p className="mt-1 text-[12.5px] text-muted">{body}</p>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
