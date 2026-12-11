"use client";

import { Radar } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

import { insightKind, useIncidents, useInsight } from "@/lib/api/hooks";
import type { ApplicationHealth, DepartmentExposure, EntityRef, IncidentImpact, InsightPath } from "@/lib/api/types";
import { visualFor } from "@/lib/graph/visual";

import { EntitySearch } from "../explorer/EntitySearch";
import { EvidenceChips } from "../explorer/Inspector";
import { Chip, EmptyState, LoadingBlock, PageHeader, Panel, Stat } from "../ui/primitives";
import { ErrorState, ProvenanceBar } from "../ui/states";

function RefList({ items, empty }: { items: EntityRef[]; empty: string }) {
  if (!items.length) return <p className="text-[12.5px] text-muted">{empty}</p>;
  return (
    <ul className="space-y-1">
      {items.map((r) => (
        <li key={r.id} className="flex items-center gap-2 text-[13px]">
          <span aria-hidden className="w-4 text-center text-muted">{visualFor(r.class_name).glyph}</span>
          <Link href={`/intelligence?entity=${encodeURIComponent(r.id)}`} className="text-ink hover:text-accent hover:underline">{r.label}</Link>
          {r.depth ? <Chip>depth {r.depth}</Chip> : null}
        </li>
      ))}
    </ul>
  );
}

export function EvidenceRail({ paths, calculation, metric, gaps = [] }: { paths: InsightPath[]; calculation: string[]; metric: string; gaps?: string[] }) {
  return (
    <aside className="space-y-4" aria-label="Evidence">
      {gaps.length > 0 && (
        <Panel title="Missing inputs" meta={`${gaps.length}`}>
          <ul className="list-disc space-y-1.5 pl-4 text-[12.5px] text-body">
            {gaps.map((g) => <li key={g}>{g}</li>)}
          </ul>
        </Panel>
      )}
      <Panel title="How this was calculated">
        <ol className="list-decimal space-y-1.5 pl-4 text-[12.5px] text-body">
          {calculation.map((c) => <li key={c}>{c}</li>)}
        </ol>
        <p className="mt-3 text-[12px] text-muted">Semantic metric: <span className="text-ink">{metric}</span></p>
      </Panel>
      <Panel title="Relationship paths" meta={`${paths.length} paths`}>
        {paths.length === 0 ? <p className="text-[12.5px] text-muted">No relationships were traversed.</p> : (
          <ul className="space-y-3">
            {paths.map((p, i) => (
              <li key={i}>
                <p className="text-[11.5px] font-medium uppercase tracking-[0.06em] text-muted">{p.purpose}</p>
                <ol className="mt-1 space-y-1">
                  {p.steps.map((s) => (
                    <li key={s.edge_id} className="text-[12.5px] text-ink">
                      {s.statement}
                      <div className="mt-0.5"><EvidenceChips evidence={s.evidence} /></div>
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </aside>
  );
}

function Insight({ id }: { id: string }) {
  const className = id.split(":")[0];
  const kind = insightKind(className);
  const q = useInsight<IncidentImpact | ApplicationHealth | DepartmentExposure>(kind, id);
  if (!kind) return <EmptyState title="No insight for this class">Insights are defined for incidents, applications and departments.</EmptyState>;
  if (q.isLoading) return <LoadingBlock rows={6} label="Analysing" />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data!;
  const v = visualFor(d.subject.class_name);
  let body: React.ReactNode = null;
  if (kind === "incident") {
    const x = d as IncidentImpact;
    body = (
      <>
        <dl className="grid grid-cols-2 gap-5 sm:grid-cols-4">
          <Stat label="Severity" value={String(x.facts.severity ?? "–")} tone={x.facts.severity === "CRITICAL" ? "danger" : undefined} />
          <Stat label="Status" value={String(x.facts.status ?? "–")} hint={x.facts.unresolved ? "Unresolved" : "Resolved"} />
          <Stat label="Dependent apps" value={x.dependent_applications.length} />
          <Stat label="Related resources" value={x.related_resources.length} />
        </dl>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Panel title="Affected applications"><RefList items={x.affected_applications} empty="No affected application recorded." /></Panel>
          <Panel title="Owning departments"><RefList items={x.owning_departments} empty="No owner recorded." /></Panel>
          <Panel title="Related cloud resources"><RefList items={x.related_resources} empty="No resources recorded." /></Panel>
          <Panel title="Applications that depend on it"><RefList items={x.dependent_applications} empty="Nothing depends on the affected application." /></Panel>
        </div>
      </>
    );
  } else if (kind === "application") {
    const x = d as ApplicationHealth;
    body = (
      <>
        <dl className="grid grid-cols-3 gap-5">
          <Stat label="Incidents" value={x.metrics.incident_count} />
          <Stat label="Unresolved" value={x.metrics.unresolved_incidents} tone={x.metrics.unresolved_incidents ? "danger" : undefined} />
          <Stat label="Unresolved critical" value={x.metrics.unresolved_critical_incidents} tone={x.metrics.unresolved_critical_incidents ? "danger" : undefined} />
        </dl>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Panel title="Incidents">
            {x.incidents.length === 0 ? <p className="text-[12.5px] text-muted">None recorded.</p> : (
              <ul className="space-y-1">
                {x.incidents.map((i) => (
                  <li key={i.id} className="flex items-center gap-2 text-[13px]">
                    <Link href={`/intelligence?entity=${encodeURIComponent(i.id)}`} className="min-w-0 flex-1 truncate text-ink hover:text-accent">{i.label}</Link>
                    <Chip tone={i.severity === "CRITICAL" ? "danger" : "neutral"}>{i.severity}</Chip>
                    <Chip tone={i.unresolved ? "warning" : "verified"}>{i.status}</Chip>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Resources">
            <RefList items={x.resources} empty="No resources recorded." />
            <p className="mt-2 text-[11.5px] text-muted">No verified health column exists for resources, so no health score is derived.</p>
          </Panel>
          <Panel title="Owning departments"><RefList items={x.owning_departments} empty="No owner recorded." /></Panel>
          <Panel title="Dependencies">
            <p className="mb-1 text-[11.5px] uppercase tracking-[0.06em] text-muted">Depends on</p>
            <RefList items={x.depends_on} empty="None." />
            <p className="mb-1 mt-3 text-[11.5px] uppercase tracking-[0.06em] text-muted">Depended on by</p>
            <RefList items={x.dependents} empty="None." />
          </Panel>
        </div>
      </>
    );
  } else {
    const x = d as DepartmentExposure;
    body = (
      <>
        <dl className="grid grid-cols-2 gap-5 sm:grid-cols-4">
          <Stat label="Owned applications" value={x.metrics.owned_applications} />
          <Stat label="Incidents" value={x.metrics.incidents} />
          <Stat label="Unresolved" value={x.metrics.unresolved_incidents} tone={x.metrics.unresolved_incidents ? "danger" : undefined} />
          <Stat label="Critical resources" value={x.critical_resources.length} tone={x.critical_resources.length ? "danger" : undefined} />
        </dl>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Panel title="Applications">
            <table className="w-full text-[13px]">
              <thead className="text-left text-[11.5px] text-muted"><tr><th className="pb-1">Application</th><th className="text-right">Incidents</th><th className="text-right">Unresolved</th><th className="text-right">Critical</th></tr></thead>
              <tbody>
                {x.applications.map((a) => (
                  <tr key={a.id} className="border-t border-hairline">
                    <td className="py-1"><Link className="text-ink hover:text-accent" href={`/intelligence?entity=${encodeURIComponent(a.id)}`}>{a.label}</Link></td>
                    <td className="tnum text-right">{a.incidents}</td><td className="tnum text-right">{a.unresolved}</td><td className="tnum text-right">{a.unresolved_critical}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
          <Panel title="Critical resources">
            {x.critical_resources.length === 0 ? <p className="text-[12.5px] text-muted">None.</p> : (
              <ul className="space-y-1.5">
                {x.critical_resources.map((r) => (
                  <li key={r.id} className="text-[13px]"><span className="text-ink">{r.label}</span><p className="text-[12px] text-muted">{r.reason}</p></li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </>
    );
  }
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <span aria-hidden className="text-[22px] text-muted">{v.glyph}</span>
          <div>
            <h2 className="font-display text-[22px] font-semibold text-ink">{d.subject.label}</h2>
            <p className="text-[12px] text-muted">{v.label} · <span className="font-mono">{d.subject.id}</span> ·{" "}
              <Link className="text-accent hover:underline" href={`/explorer?entity=${encodeURIComponent(d.subject.id)}`}>show in explorer</Link></p>
          </div>
        </div>
        <ProvenanceBar provenance={d.provenance} compact />
        {body}
      </div>
      <EvidenceRail paths={d.paths} calculation={d.calculation} metric={d.semantic_metric} gaps={d.data_gaps} />
    </div>
  );
}

function IncidentPicker({ onPick }: { onPick: (id: string) => void }) {
  const q = useIncidents();
  if (q.isLoading) return <LoadingBlock rows={4} />;
  if (q.error) return <ErrorState error={q.error} compact />;
  return (
    <ul className="divide-y divide-hairline">
      {q.data!.incidents.map((i) => (
        <li key={i.incident_id}>
          <button type="button" onClick={() => onPick(`Incident:${i.incident_id}`)}
            className="flex w-full items-center gap-2 px-1 py-2 text-left text-[13px] hover:bg-recessed">
            <span className="font-mono text-[12px] text-muted">{i.incident_id}</span>
            <span className="flex-1" />
            <Chip tone={i.severity === "CRITICAL" ? "danger" : "neutral"}>{i.severity}</Chip>
            <Chip tone={i.unresolved ? "warning" : "verified"}>{i.status}</Chip>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function Intelligence() {
  const params = useSearchParams();
  const router = useRouter();
  const entity = params.get("entity");
  const go = (id: string) => router.push(`/intelligence?entity=${encodeURIComponent(id)}`);
  return (
    <div className="mx-auto max-w-[1300px] space-y-6 px-4 py-6 lg:px-8">
      <PageHeader eyebrow="Enterprise intelligence" title="Explainable impact analysis"
        description="Deterministic answers computed from the entity graph and the SERVICE_HEALTH_V2 metric definitions. Every number lists its paths, calculation and source. No AI-generated text."
        actions={<div className="w-72"><EntitySearch onPick={(n) => go(n.id)} placeholder="Incident, application or department…" /></div>} />
      {entity ? <Insight id={entity} /> : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <EmptyState title="Choose an entity to analyse" icon={<Radar size={22} />}>
            Search above, or pick an incident from the list to trace its affected application, resources, owners and dependants.
          </EmptyState>
          <Panel title="Incidents" meta="CORE.INCIDENTS"><IncidentPicker onPick={go} /></Panel>
        </div>
      )}
    </div>
  );
}
