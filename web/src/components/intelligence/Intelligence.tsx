"use client";

import { ArrowRight, BookOpen, Network, Radar, RotateCcw, Scale, Waypoints } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { insightKind, useGraph, useIncidents, useInsight } from "@/lib/api/hooks";
import type { ApplicationHealth, DepartmentExposure, EntityRef, GraphOut, IncidentImpact } from "@/lib/api/types";
import { useExperience } from "@/lib/experience";
import { visualFor } from "@/lib/graph/visual";

import { AnimatedNumber, ExpertOnly, GuidedNote, NextSteps, Reveal, Term, Tile, severityFill, severityInk } from "../ui/canvas";
import { Button, Chip, EmptyState, LoadingBlock, PageContainer, PageHeader, Skeleton, Stat } from "../ui/primitives";
import { ErrorState, ProvenanceBar } from "../ui/states";
import { EvidenceChips, EvidenceRail } from "./EvidenceRail";
import { ImpactDiagram } from "./ImpactDiagram";
import { SubjectPicker } from "./SubjectPicker";
import { buildTrace, chainTo, classOf, defaultSubject, insightHref, localId, plural, whySentence, type AnyInsight, type InsightKind, type Trace } from "./trace";

const explorerHref = (id: string) => `/explorer?entity=${encodeURIComponent(id)}`;

/* ── Small pieces ──────────────────────────────────────────────────────── */

function Count({ n, one, many }: { n: number; one: string; many?: string }) {
  return (
    <span className="whitespace-nowrap">
      <AnimatedNumber value={n} className="font-semibold text-ink" /> {plural(n, one, many)}
    </span>
  );
}

/** "a, b and c" from React nodes. */
function listOf(parts: ReactNode[]): ReactNode {
  return parts.map((p, i) => (
    <span key={i}>
      {i > 0 && (i === parts.length - 1 ? " and " : ", ")}
      {p}
    </span>
  ));
}

function RefList({ items, empty, onPick }: { items: EntityRef[]; empty: string; onPick: (id: string) => void }) {
  if (!items.length) return <p className="text-[12.5px] text-muted">{empty}</p>;
  return (
    <ul className="space-y-1">
      {items.map((r) => {
        const v = visualFor(r.class_name);
        const investigable = insightKind(r.class_name) != null;
        return (
          <li key={r.id} className="flex min-w-0 items-center gap-2 text-[13px]">
            <span aria-hidden className="w-4 shrink-0 text-center" style={{ color: v.hue }}>{v.glyph}</span>
            {investigable ? (
              <button type="button" onClick={() => onPick(r.id)} className="min-w-0 truncate text-left text-ink hover:text-accent hover:underline">{r.label}</button>
            ) : (
              <Link href={explorerHref(r.id)} className="min-w-0 truncate text-ink hover:text-accent hover:underline">{r.label}</Link>
            )}
            {r.depth ? <Chip>{r.depth} {plural(r.depth, "hop")}</Chip> : null}
          </li>
        );
      })}
    </ul>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-w-0 rounded-[14px] bg-recessed/70 px-3.5 py-3">
      <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{title}</h3>
      {children}
    </div>
  );
}

/* ── Headline and numbers ──────────────────────────────────────────────── */

function Headline({ kind, d }: { kind: InsightKind; d: AnyInsight }) {
  const name = <span className="font-semibold text-ink">{d.subject.label}</span>;
  if (kind === "incident") {
    const x = d as IncidentImpact;
    const apps = new Set([...x.affected_applications, ...x.dependent_applications].map((r) => r.id)).size;
    const parts = [
      <Count key="a" n={apps} one="application" />,
      <Count key="r" n={x.related_resources.length} one="cloud resource" />,
      <Count key="d" n={x.owning_departments.length} one="department" />,
    ];
    return <>{name} reaches {listOf(parts)}.{x.dependent_applications.length > 0 && <> <Count n={x.dependent_applications.length} one="application" /> {plural(x.dependent_applications.length, "depends", "depend")} on the affected service.</>}</>;
  }
  if (kind === "application") {
    const x = d as ApplicationHealth;
    const owners = x.owning_departments.map((o) => o.label);
    return (
      <>
        {name} has <Count n={x.metrics.unresolved_incidents} one="unresolved incident" />
        {x.metrics.unresolved_critical_incidents > 0 && <> (<AnimatedNumber value={x.metrics.unresolved_critical_incidents} className="font-semibold text-danger" /> critical)</>}, runs on{" "}
        <Count n={x.resources.length} one="cloud resource" /> and {owners.length ? <>is owned by <span className="font-semibold text-ink">{owners.join(" and ")}</span></> : "has no recorded owner"}.
        {x.dependents.length > 0 && <> <Count n={x.dependents.length} one="application" /> {plural(x.dependents.length, "depends", "depend")} on it.</>}
      </>
    );
  }
  const x = d as DepartmentExposure;
  return (
    <>
      {name} owns <Count n={x.metrics.owned_applications} one="application" />, with <Count n={x.metrics.unresolved_incidents} one="unresolved incident" />
      {x.metrics.unresolved_critical_incidents > 0 && <>, <AnimatedNumber value={x.metrics.unresolved_critical_incidents} className="font-semibold text-danger" /> of them critical</>}.
      {x.critical_resources.length > 0 && <> <Count n={x.critical_resources.length} one="cloud resource" /> {plural(x.critical_resources.length, "hosts", "host")} an application with an unresolved critical incident.</>}
    </>
  );
}

function Numbers({ kind, d }: { kind: InsightKind; d: AnyInsight }) {
  let stats: ReactNode;
  if (kind === "incident") {
    const x = d as IncidentImpact;
    const f = x.facts as Record<string, unknown>;
    const sev = f.severity == null ? null : String(f.severity);
    stats = (
      <>
        <Stat label="Severity" value={<span style={{ color: severityInk(sev) }}>{sev ?? "–"}</span>} />
        <Stat label="Status" value={String(f.status ?? "–")} hint={f.unresolved ? "Unresolved" : "Resolved"} />
        <Stat label="Affected applications" value={<AnimatedNumber value={x.affected_applications.length} />} />
        <Stat label="Cloud resources" value={<AnimatedNumber value={x.related_resources.length} />} />
        <Stat label="Departments" value={<AnimatedNumber value={x.owning_departments.length} />} />
        <Stat label="Dependent applications" value={<AnimatedNumber value={x.dependent_applications.length} />} />
      </>
    );
  } else if (kind === "application") {
    const x = d as ApplicationHealth;
    stats = (
      <>
        <Stat label="Incidents" value={<AnimatedNumber value={x.metrics.incident_count} />} />
        <Stat label="Unresolved" value={<AnimatedNumber value={x.metrics.unresolved_incidents} />} tone={x.metrics.unresolved_incidents ? "danger" : undefined} />
        <Stat label="Unresolved critical" value={<AnimatedNumber value={x.metrics.unresolved_critical_incidents} />} tone={x.metrics.unresolved_critical_incidents ? "danger" : undefined} />
        <Stat label="Cloud resources" value={<AnimatedNumber value={x.resources.length} />} />
      </>
    );
  } else {
    const x = d as DepartmentExposure;
    stats = (
      <>
        <Stat label="Owned applications" value={<AnimatedNumber value={x.metrics.owned_applications} />} />
        <Stat label="Incidents" value={<AnimatedNumber value={x.metrics.incidents} />} />
        <Stat label="Unresolved" value={<AnimatedNumber value={x.metrics.unresolved_incidents} />} tone={x.metrics.unresolved_incidents ? "danger" : undefined} />
        <Stat label="Critical resources" value={<AnimatedNumber value={x.critical_resources.length} />} tone={x.critical_resources.length ? "danger" : undefined} />
      </>
    );
  }
  return (
    <Tile title="The numbers" icon={<Scale size={15} />}>
      <dl className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-[repeat(auto-fit,minmax(120px,1fr))]">{stats}</dl>
      <p className="mt-4 text-[12.5px] leading-relaxed text-muted">
        This is an <Term id="impact">impact analysis</Term>: counts follow recorded relationships only. “Unresolved” uses the{" "}
        <Term id="governed-metric">governed metric</Term> definition, so it matches every other page.
      </p>
    </Tile>
  );
}

/* ── Why panel ─────────────────────────────────────────────────────────── */

function WhyPanel({ trace, kind, selected, onPick, onClear }: { trace: Trace; kind: InsightKind; selected: string | null; onPick: (id: string) => void; onClear: () => void }) {
  const { expert } = useExperience();
  const n = selected ? trace.nodes.get(selected) : null;
  const chain = n ? chainTo(trace, n.id) : [];
  return (
    <div role="region" aria-label="Why it is affected" aria-live="polite" className="mt-4 rounded-[14px] border border-hairline bg-recessed/70 px-4 py-3.5">
      {!n ? (
        <p className="flex items-start gap-2 text-[13px] text-body">
          <Waypoints size={15} aria-hidden className="mt-0.5 shrink-0 text-accent" />
          <span>Select any box to see, in plain words, why it is part of this picture. Press Escape to clear the selection.</span>
        </p>
      ) : (
        <div className="space-y-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{kind === "incident" ? "Why it is affected" : "Why it is connected"}</p>
          <p className="font-display text-[15.5px] font-medium leading-snug tracking-[-0.01em] text-ink">{whySentence(trace, n.id, kind)}</p>
          {chain.length > 0 && (
            <ol className="space-y-2 border-l-2 border-accent-fill/40 pl-3" aria-label="Recorded steps">
              {chain.map((e, i) => (
                <li key={e.id} className="min-w-0 text-[12.5px]">
                  <p className="break-words text-body">
                    <span className="tnum mr-1.5 text-muted">{i + 1}.</span>
                    {e.statement}
                    {e.origin === "map" && <span className="text-muted"> (from the relationship map)</span>}
                    {expert && <span className="ml-1.5 font-mono text-[11px] text-muted">{e.id}</span>}
                  </p>
                  <div className="mt-1"><EvidenceChips evidence={e.evidence} /></div>
                </li>
              ))}
            </ol>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {n.via && insightKind(n.className) && (
              <Button variant="secondary" onClick={() => onPick(n.id)} className="h-9">
                Investigate {n.label} <ArrowRight size={14} aria-hidden />
              </Button>
            )}
            <Link href={explorerHref(n.id)} className="inline-flex h-9 items-center gap-1 rounded-full px-3 text-[13px] font-medium text-accent hover:bg-accent-soft">
              Show in the relationship map
            </Link>
            <button type="button" onClick={onClear} className="inline-flex h-9 items-center rounded-full px-3 text-[13px] text-muted hover:bg-recessed hover:text-ink">
              Clear
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Details ───────────────────────────────────────────────────────────── */

function Details({ kind, d, trace, onPick }: { kind: InsightKind; d: AnyInsight; trace: Trace; onPick: (id: string) => void }) {
  let body: ReactNode;
  if (kind === "incident") {
    const x = d as IncidentImpact;
    body = (
      <>
        <Group title="Affected applications"><RefList items={x.affected_applications} empty="No affected application recorded." onPick={onPick} /></Group>
        <Group title="Owning departments"><RefList items={x.owning_departments} empty="No owner recorded." onPick={onPick} /></Group>
        <Group title="Cloud resources"><RefList items={x.related_resources} empty="No resources recorded." onPick={onPick} /></Group>
        <Group title="Applications that depend on it"><RefList items={x.dependent_applications} empty="Nothing depends on the affected application." onPick={onPick} /></Group>
      </>
    );
  } else if (kind === "application") {
    const x = d as ApplicationHealth;
    body = (
      <>
        <Group title="Incidents">
          {x.incidents.length === 0 ? <p className="text-[12.5px] text-muted">None recorded.</p> : (
            <ul className="space-y-1.5">
              {x.incidents.map((i) => (
                <li key={i.id} className="flex min-w-0 flex-wrap items-center gap-2 text-[13px]">
                  <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: severityFill(i.severity) }} />
                  <button type="button" onClick={() => onPick(i.id)} className="min-w-0 flex-1 truncate text-left text-ink hover:text-accent hover:underline">{i.label}</button>
                  <Chip tone={i.severity === "CRITICAL" ? "danger" : "neutral"}>{i.severity}</Chip>
                  <Chip tone={i.unresolved ? "warning" : "verified"}>{i.status}</Chip>
                </li>
              ))}
            </ul>
          )}
        </Group>
        <Group title="Runs on">
          {x.resources.length === 0 ? <p className="text-[12.5px] text-muted">No resources recorded.</p> : (
            <ul className="space-y-1.5">
              {x.resources.map((r) => {
                const a = (r.attributes ?? {}) as Record<string, unknown>;
                return (
                  <li key={r.id} className="flex min-w-0 flex-wrap items-center gap-2 text-[13px]">
                    <Link href={explorerHref(r.id)} className="min-w-0 flex-1 truncate text-ink hover:text-accent hover:underline">{r.label}</Link>
                    {a.RESOURCE_TYPE != null && <Chip>{String(a.RESOURCE_TYPE).toLowerCase()}</Chip>}
                    {a.STATUS != null && <Chip>{String(a.STATUS).toLowerCase()}</Chip>}
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-2 text-[11.5px] text-muted">No verified health column exists for resources, so no health score is derived.</p>
        </Group>
        <Group title="Owning departments"><RefList items={x.owning_departments} empty="No owner recorded." onPick={onPick} /></Group>
        <Group title="Dependencies">
          <p className="mb-1 text-[11.5px] text-muted">Depends on</p>
          <RefList items={x.depends_on} empty="None." onPick={onPick} />
          <p className="mb-1 mt-3 text-[11.5px] text-muted">Depended on by</p>
          <RefList items={x.dependents} empty="None." onPick={onPick} />
        </Group>
      </>
    );
  } else {
    const x = d as DepartmentExposure;
    body = (
      <>
        <div className="min-w-0 rounded-[14px] bg-recessed/70 px-3.5 py-3 sm:col-span-2">
          <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Applications</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[320px] text-[13px]">
              <thead className="text-left text-[11.5px] text-muted">
                <tr><th scope="col" className="pb-1 font-medium">Application</th><th scope="col" className="text-right font-medium">Incidents</th><th scope="col" className="text-right font-medium">Unresolved</th><th scope="col" className="text-right font-medium">Critical</th></tr>
              </thead>
              <tbody>
                {x.applications.map((a) => (
                  <tr key={a.id} className="border-t border-hairline">
                    <td className="py-1.5"><button type="button" onClick={() => onPick(a.id)} className="text-left text-ink hover:text-accent hover:underline">{a.label}</button></td>
                    <td className="tnum text-right">{a.incidents}</td>
                    <td className="tnum text-right">{a.unresolved}</td>
                    <td className={`tnum text-right ${a.unresolved_critical ? "font-semibold text-danger" : ""}`}>{a.unresolved_critical}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <Group title="Critical resources">
          {x.critical_resources.length === 0 ? <p className="text-[12.5px] text-muted">None.</p> : (
            <ul className="space-y-1.5">
              {x.critical_resources.map((r) => (
                <li key={r.id} className="text-[13px]"><Link href={explorerHref(r.id)} className="text-ink hover:text-accent hover:underline">{r.label}</Link><p className="text-[12px] text-muted">{r.reason}</p></li>
              ))}
            </ul>
          )}
        </Group>
        <Group title="All cloud resources"><RefList items={x.resources} empty="No resources recorded." onPick={onPick} /></Group>
      </>
    );
  }
  return (
    <Tile title="Details" icon={<BookOpen size={15} />}>
      <div className="grid gap-3 sm:grid-cols-2">{body}</div>
      {trace.unplaced.length > 0 && (
        <p className="mt-3 text-[12px] text-muted">
          Listed by this answer but not drawn, because no recorded relationship in the map links them:{" "}
          {trace.unplaced.map((r) => r.label).join(", ")}.
        </p>
      )}
    </Tile>
  );
}

/* ── The investigation ─────────────────────────────────────────────────── */

function Investigation({ id, graph, onPick }: { id: string; graph: GraphOut | undefined; onPick: (id: string) => void }) {
  const kind = insightKind(classOf(id));
  const q = useInsight<AnyInsight>(kind, id);
  const [selected, setSelected] = useState<string | null>(null);
  const [run, setRun] = useState(0);
  const trace = useMemo(() => (kind && q.data ? buildTrace(kind, q.data, graph) : null), [kind, q.data, graph]);

  if (!kind) {
    return (
      <EmptyState title="There is no impact analysis for this kind of entity" icon={<Radar size={22} />}>
        Investigations start from an incident, an application or a department.{" "}
        <Link href={explorerHref(id)} className="font-medium text-accent hover:underline">Open {localId(id)} in the relationship map</Link>.
      </EmptyState>
    );
  }
  if (q.isLoading) {
    return (
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4 rounded-[14px] border border-hairline bg-panel p-5 shadow-[var(--shadow-2)]">
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-64 w-full rounded-[14px]" />
          <LoadingBlock rows={2} label="Tracing the impact" />
        </div>
        <Skeleton className="h-80 rounded-[14px]" />
      </div>
    );
  }
  if (q.error || !q.data || !trace) return <ErrorState error={q.error ?? new Error("No data returned")} onRetry={() => void q.refetch()} />;

  const d = q.data;
  const v = visualFor(d.subject.class_name);
  const facts = kind === "incident" ? ((d as IncidentImpact).facts as Record<string, unknown>) : null;
  const sev = facts?.severity == null ? null : String(facts.severity);
  const mapEdges = [...trace.edges.values()].filter((e) => e.origin === "map");
  const reached = trace.nodes.size - 1;

  return (
    <div className="space-y-4">
      <Reveal>
        <section aria-labelledby="investigate-subject" className="flex flex-wrap items-start gap-x-4 gap-y-3">
          <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-panel text-[20px] shadow-[var(--shadow-1)]" style={{ color: sev ? severityFill(sev) : v.hue }}>
            {v.glyph}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
              Investigating {v.label.toLowerCase()}
              <ExpertOnly> · <span className="font-mono normal-case tracking-normal">{d.subject.id}</span></ExpertOnly>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="investigate-subject" className="font-display text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink">{d.subject.label}</h2>
              {sev && <Chip className="!border-transparent" title="Severity"><span aria-hidden className="size-1.5 rounded-full" style={{ background: severityFill(sev) }} /><span style={{ color: severityInk(sev) }}>{sev}</span></Chip>}
              {facts?.status != null && <Chip tone={facts.unresolved ? "warning" : "verified"}>{String(facts.status)}</Chip>}
            </div>
            <p aria-live="polite" className="mt-1.5 max-w-3xl text-[15px] leading-relaxed text-body">
              <Headline kind={kind} d={d} />
            </p>
            <ProvenanceBar provenance={d.provenance} compact className="mt-2" />
          </div>
        </section>
      </Reveal>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-4">
          <Reveal index={1}>
            <div data-tour="impact">
              <Tile
                accent
                icon={<Network size={15} />}
                eyebrow={`${reached} connected ${plural(reached, "entity", "entities")}`}
                title={kind === "incident" ? "How the impact spreads" : "What it is connected to"}
                actions={
                  <Button variant="ghost" onClick={() => setRun((r) => r + 1)} className="h-9 px-3" ariaLabel="Replay the propagation">
                    <RotateCcw size={14} aria-hidden /> Replay
                  </Button>
                }
              >
                <GuidedNote className="mb-4">
                  {kind === "incident" ? "Read left to right: the incident, what it hits directly, then what that reaches. " : "The selected subject is on the left; each column is one more step away. "}
                  Each arrow is a recorded relationship, pointing the way it is recorded. Dashed arrows come from the relationship map rather than this answer&apos;s own paths.
                </GuidedNote>
                <ImpactDiagram trace={trace} selected={selected} onSelect={setSelected} run={run} />
                <WhyPanel trace={trace} kind={kind} selected={selected} onPick={onPick} onClear={() => setSelected(null)} />
              </Tile>
            </div>
          </Reveal>
          <Reveal index={2}><Numbers kind={kind} d={d} /></Reveal>
          <Reveal index={3}><Details kind={kind} d={d} trace={trace} onPick={onPick} /></Reveal>
        </div>
        <Reveal index={2} className="min-w-0">
          <EvidenceRail paths={d.paths} mapEdges={mapEdges} calculation={d.calculation} metric={d.semantic_metric} gaps={d.data_gaps} provenance={d.provenance} />
        </Reveal>
      </div>
    </div>
  );
}

/* ── Page ──────────────────────────────────────────────────────────────── */

export function Intelligence() {
  const params = useSearchParams();
  const router = useRouter();
  const entity = params.get("entity");
  const incidents = useIncidents();
  const graph = useGraph();
  const fallback = defaultSubject(incidents.data?.incidents);
  const subject = entity ?? fallback;

  // Keep the URL shareable: an automatic choice is written back without adding history.
  useEffect(() => {
    if (!entity && fallback) router.replace(insightHref(fallback), { scroll: false });
  }, [entity, fallback, router]);

  const go = (id: string) => router.push(insightHref(id), { scroll: false });

  return (
    <PageContainer>
      <PageHeader />
      <div className="space-y-5">
        <GuidedNote title="How this works">
          Choose something that went wrong (or an application or department). Revora follows the recorded relationships outward and shows, step by step, what is affected and why.
        </GuidedNote>

        <Tile eyebrow="Step 1" title="Choose what to investigate" icon={<Radar size={15} />}>
          <SubjectPicker incidents={incidents} graph={graph} current={subject} onPick={go} />
        </Tile>

        {subject ? (
          <Investigation key={subject} id={subject} graph={graph.data} onPick={go} />
        ) : incidents.isLoading ? (
          <LoadingBlock rows={4} label="Finding the most severe open incident" />
        ) : (
          <EmptyState title="Nothing selected yet" icon={<Radar size={22} />}>
            There are no open incidents to start from. Pick an application or department above to see what it is connected to.
          </EmptyState>
        )}

        <NextSteps
          className="pt-4"
          steps={[
            ...(subject ? [{ href: explorerHref(subject), label: "Open in the relationship map", description: "See this subject among everything it connects to.", icon: <Network size={15} /> }] : []),
            { href: "/studio", label: "Check the governed definition", description: "Read how ‘unresolved incidents’ is defined once for everyone.", icon: <BookOpen size={15} /> },
            { href: "/governance#reconciliation", label: "Verify the numbers", description: "Compare these counts with Snowflake’s semantic view.", icon: <Scale size={15} /> },
          ]}
        />
      </div>
    </PageContainer>
  );
}
