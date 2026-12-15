"use client";

import { ArrowUpRight, Boxes, CheckCircle2, Network, Radar, TriangleAlert } from "lucide-react";
import Link from "next/link";

import { ApiError } from "@/lib/api/client";
import { useIncidents, useIncidentSummary, useModelLibrary, useNativeSummary, useOntology, useRoundTrip } from "@/lib/api/hooks";

import { Chip, LoadingBlock, PageHeader, Panel, Stat } from "../ui/primitives";
import { ErrorState, ProvenanceBar } from "../ui/states";

function IncidentPanel() {
  const q = useIncidentSummary();
  return (
    <Panel title="Incident metrics" meta="SERVICE_HEALTH_V2 definitions" className="lg:col-span-2">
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
          <NativeCheck source={q.data.provenance.source} />
        </>
      )}
    </Panel>
  );
}

/* The same eight metrics answered by Snowflake through the promoted semantic view, reconciled
   with the CORE calculation above. Never simulated: without Snowflake it says so. */
function NativeCheck({ source }: { source: string }) {
  const live = source === "snowflake";
  const q = useNativeSummary(live);
  if (!live) {
    return (
      <p className="mt-3 border-t border-hairline pt-3 text-[12px] text-muted" data-testid="native-check">
        Native semantic view check: needs the Snowflake data source; the fixture has no semantic views (not simulated).
      </p>
    );
  }
  if (q.isLoading) return null;
  if (q.error) {
    const notConfigured = q.error instanceof ApiError && q.error.code === "DATA_SOURCE_NOT_CONFIGURED";
    return (
      <p className="mt-3 border-t border-hairline pt-3 text-[12px] text-muted" data-testid="native-check">
        Native semantic view check: {notConfigured ? "needs the Snowflake data source (not simulated)." : "unavailable right now."}
      </p>
    );
  }
  if (!q.data) return null;
  const r = q.data.reconciliation;
  return (
    <div className="mt-3 border-t border-hairline pt-3" data-testid="native-check">
      <div className="flex flex-wrap items-center gap-1.5">
        <Chip tone={r.equal ? "verified" : "warning"}>
          {r.equal ? <CheckCircle2 size={12} aria-hidden /> : <TriangleAlert size={12} aria-hidden />}
          {r.equal ? "Native semantic view agrees with CORE" : `${Object.keys(r.differences).length} metrics differ from CORE`}
        </Chip>
        <span className="font-mono text-[11px] text-muted">{q.data.semantic_view}</span>
      </div>
      {q.data.query_id && <p className="mt-1 font-mono text-[11px] text-faint">Snowflake query {q.data.query_id}</p>}
    </div>
  );
}

function SeverityBar({ m }: { m: Record<string, number> }) {
  const levels = [
    ["Critical", m.critical_incidents, "var(--danger-fill)"],
    ["High", m.high_incidents, "var(--warning-fill)"],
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
    <Panel title="Shared vocabulary (ontology)" meta={q.data ? `${q.data.triple_count} triples` : undefined}>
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
            <Chip title={q.data.reasoning}>Asserted class hierarchy</Chip>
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
    <Panel title="Semantic models (Apache Ossie)" meta="Ossie 0.1.1">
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
  { href: "/explorer", title: "Which applications have problems?", body: "See departments, applications and infrastructure, with open incidents flagged.", icon: Network },
  { href: "/intelligence", title: "What does an incident affect?", body: "Follow an incident to the applications, owners and resources it touches, with evidence.", icon: Radar },
  { href: "/studio", title: "Has a metric definition changed?", body: "Check what a semantic model contains, whether it's valid, and what changed.", icon: Boxes },
];

function RightNow() {
  const sum = useIncidentSummary();
  const list = useIncidents();
  const open = (list.data?.incidents ?? []).filter((i) => i.unresolved)
    .sort((a, b) => SEVERITY.indexOf(String(a.severity).toUpperCase()) - SEVERITY.indexOf(String(b.severity).toUpperCase()) || a.incident_id.localeCompare(b.incident_id));
  const m = sum.data?.metrics;
  return (
    <section aria-labelledby="right-now" className="rounded-[10px] border border-hairline bg-panel p-5">
      <h2 id="right-now" className="text-[12px] font-semibold text-muted">Right now</h2>
      {sum.isLoading && <LoadingBlock rows={2} />}
      {sum.error && <ErrorState error={sum.error} onRetry={() => void sum.refetch()} />}
      {m && (
        <p className="mt-1 font-display text-[20px] font-semibold leading-snug text-ink">
          {m.unresolved_incidents === 0
            ? "No incidents are open."
            : <>{m.unresolved_incidents} incident{m.unresolved_incidents === 1 ? " is" : "s are"} open
              {m.unresolved_critical_incidents ? <>, <span className="text-danger">{m.unresolved_critical_incidents} critical</span></> : null}.</>}
          <span className="font-normal text-muted"> {m.resolved_incidents} resolved of {m.total_incidents} recorded.</span>
        </p>
      )}
      {open.length > 0 && (
        <ul className="mt-3 divide-y divide-hairline border-y border-hairline">
          {open.map((i) => {
            const crit = String(i.severity).toUpperCase() === "CRITICAL";
            return (
              <li key={i.incident_id}>
                <Link href={`/explorer?entity=${encodeURIComponent(`Application:${i.application_id}`)}`}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-[13px] hover:bg-recessed">
                  <span className={`inline-flex w-[78px] items-center gap-1 text-[12px] font-medium ${crit ? "text-danger" : "text-warning"}`}>
                    <TriangleAlert size={12} aria-hidden />{String(i.severity).toLowerCase()}
                  </span>
                  <span className="font-mono text-[12px] text-muted">{i.incident_id}</span>
                  <span className="text-body">affects <span className="font-medium text-ink">{i.application_id}</span></span>
                  <span className="ml-auto text-[12px] text-muted">{String(i.status).toLowerCase()}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {sum.data && <ProvenanceBar provenance={sum.data.provenance} className="mt-3" />}
    </section>
  );
}

const SEVERITY = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];

export function Overview() {
  return (
    <div className="mx-auto max-w-[1200px] space-y-6 px-4 py-6 lg:px-8">
      <PageHeader eyebrow="Revora" title="See how your IT estate fits together"
        description="Revora maps who owns what, what runs where and what each incident touches, using one shared vocabulary over IT-operations data. Every answer shows the rows it came from." />
      <div className="grid gap-3 sm:grid-cols-3">
        {PATHS.map(({ href, title, body, icon: Icon }) => (
          <Link key={href} href={href}
            className="group rounded-[10px] border border-hairline bg-panel p-4 transition-colors duration-[var(--dur-fast)] hover:border-accent-fill hover:bg-recessed">
            <Icon size={18} className="text-muted transition-colors group-hover:text-accent" aria-hidden />
            <h2 className="mt-3 text-[14px] font-semibold text-ink">{title}</h2>
            <p className="mt-1 text-[12.5px] text-muted">{body}</p>
            <span className="mt-2 inline-flex items-center gap-1 text-[12px] font-medium text-accent">Open <ArrowUpRight size={12} aria-hidden /></span>
          </Link>
        ))}
      </div>
      <RightNow />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-3">
        <IncidentPanel />
        <OntologyPanel />
      </div>
      <OssiePanel />
    </div>
  );
}
