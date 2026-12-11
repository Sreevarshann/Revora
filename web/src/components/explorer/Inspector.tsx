"use client";

import { ArrowRight, Check, ChevronRight, Crosshair, ExternalLink, Minus, Plus, Route, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { insightKind, useEntity, useInsight } from "@/lib/api/hooks";
import type {
  ApplicationHealth,
  DepartmentExposure,
  EdgeOut,
  EntityDetail,
  IncidentImpact,
  NodeOut,
  OntologyProperty,
  PathStep,
} from "@/lib/api/types";
import { guidedQuestions, overviewSentence, relationshipGroups } from "@/lib/graph/explain";
import { alertText, incidentAlerts, isOpenIncident } from "@/lib/graph/modes";
import { visualFor } from "@/lib/graph/visual";

import { Button, Chip, LoadingBlock } from "../ui/primitives";
import { NodeConstraints } from "../quality/Shacl";
import { ErrorState } from "../ui/states";
import { EntitySearch } from "./EntitySearch";

export function EvidenceChips({ evidence }: { evidence: EdgeOut["evidence"] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {evidence.map((ev, i) => (
        <Chip key={i} tone={ev.kind === "foreign_key" ? "verified" : "neutral"} title={`${ev.source}${ev.detail ? ` · ${ev.detail}` : ""}`}>
          {ev.kind === "foreign_key" ? "FK" : "ROW"} · <span className="font-mono">{ev.source.split(".").slice(-2).join(".")}</span>
        </Chip>
      ))}
    </span>
  );
}

function Lineage({ node }: { node: NodeOut }) {
  const chain = [...node.ancestors].reverse();
  return (
    <p className="text-[12px] text-muted" aria-label="Class lineage">
      {chain.map((c) => <span key={c}>{c} <span aria-hidden>›</span> </span>)}
      <span className="font-medium text-ink">{node.class_name}</span>
    </p>
  );
}

function InsightSummary({ node }: { node: NodeOut }) {
  const kind = insightKind(node.class_name);
  const q = useInsight<IncidentImpact | ApplicationHealth | DepartmentExposure>(kind, node.id);
  if (!kind) return null;
  if (q.isLoading) return <LoadingBlock rows={2} label="Loading insight" />;
  if (q.error) return <ErrorState error={q.error} compact />;
  const d = q.data;
  if (!d) return null;
  let rows: [string, string | number][] = [];
  if (kind === "incident") {
    const x = d as IncidentImpact;
    rows = [["Affected applications", x.affected_applications.length], ["Related resources", x.related_resources.length],
      ["Dependent applications", x.dependent_applications.length], ["Unresolved", x.facts.unresolved ? "yes" : "no"]];
  } else if (kind === "application") {
    const x = d as ApplicationHealth;
    rows = [["Incidents", x.metrics.incident_count], ["Unresolved", x.metrics.unresolved_incidents],
      ["Unresolved critical", x.metrics.unresolved_critical_incidents], ["Resources", x.resources.length]];
  } else {
    const x = d as DepartmentExposure;
    rows = [["Owned applications", x.metrics.owned_applications], ["Unresolved incidents", x.metrics.unresolved_incidents],
      ["Critical resources", x.critical_resources.length]];
  }
  return (
    <div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt className="text-[11.5px] text-muted">{k}</dt>
            <dd className="tnum text-[16px] font-semibold text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      <Link href={`/intelligence?entity=${encodeURIComponent(node.id)}`}
        className="mt-2 inline-flex items-center gap-1 text-[12px] font-medium text-accent hover:underline">
        Full explanation with evidence <ExternalLink size={12} aria-hidden />
      </Link>
    </div>
  );
}

function Section({ title, children, id }: { title: string; children: React.ReactNode; id?: string }) {
  return (
    <section className="border-t border-hairline px-4 py-3" aria-labelledby={id}>
      <h3 id={id} className="mb-2 text-[12px] font-semibold text-ink">{title}</h3>
      {children}
    </section>
  );
}

function GuidedQuestions({ detail, onSelectNode }: { detail: EntityDetail; onSelectNode: (id: string) => void }) {
  const qs = guidedQuestions(detail.node.class_name);
  const [open, setOpen] = useState<string | null>(null);
  if (!qs.length) return null;
  return (
    <ul className="space-y-1" aria-label="Questions you can ask about this entity">
      {qs.map((q) => {
        const isOpen = open === q.id;
        const a = isOpen ? q.answer(detail) : null;
        return (
          <li key={q.id}>
            <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : q.id)}
              className="flex w-full items-center gap-1.5 rounded-[6px] px-2 py-1.5 text-left text-[13px] text-ink hover:bg-recessed">
              <ChevronRight size={13} aria-hidden className={`shrink-0 text-muted transition-transform duration-[var(--dur-fast)] ${isOpen ? "rotate-90" : ""}`} />
              {q.question}
            </button>
            {a && (
              <div className="rv-enter mb-1 ml-[26px] mt-0.5 text-[12.5px] text-body">
                <p>{a.text}</p>
                {a.entities.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {a.entities.map((e) => (
                      <button key={e.id} type="button" onClick={() => onSelectNode(e.id)}
                        className="rounded-full border border-hairline px-2 py-0.5 text-[11.5px] text-accent hover:bg-accent-soft">
                        {e.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function OpenIncidentChip({ detail }: { detail: EntityDetail }) {
  if (detail.node.class_name === "Incident") {
    const open = isOpenIncident(detail.node);
    const crit = String(detail.node.attributes.SEVERITY ?? "").toUpperCase() === "CRITICAL";
    return <Chip tone={!open ? "verified" : crit ? "danger" : "warning"}>{open ? <TriangleAlert size={11} aria-hidden /> : <Check size={11} aria-hidden />}{open ? "Open" : "Resolved"} · {String(detail.node.attributes.SEVERITY ?? "").toLowerCase()}</Chip>;
  }
  const alert = incidentAlerts(Object.fromEntries([detail.node, ...detail.neighbours].map((n) => [n.id, n])), detail.edges).get(detail.node.id);
  if (!alert) return <Chip tone="verified"><Check size={11} aria-hidden /> No open incidents</Chip>;
  return <Chip tone={alert.critical ? "danger" : "warning"}><TriangleAlert size={11} aria-hidden /> {alertText(alert)}</Chip>;
}

export function NodeInspector({ node, expanded, onExpand, onCollapse, onFocus, onSelectNode, onSelectEdge, onFindPath, onClose, busy }: {
  node: NodeOut;
  expanded: boolean;
  onExpand: () => void;
  onCollapse: () => void;
  onFocus: () => void;
  onSelectNode: (id: string) => void;
  onSelectEdge: (id: string) => void;
  onFindPath: (target: NodeOut) => void;
  onClose: () => void;
  busy: boolean;
}) {
  const detail = useEntity(node.id);
  const v = visualFor(node.class_name);
  const d = detail.data;
  const groups = d ? relationshipGroups(d) : [];
  return (
    <div className="rv-enter" aria-label={`Details for ${node.label}`}>
      <div className="flex items-start gap-3 px-4 pb-3 pt-4">
        <span aria-hidden className="mt-1 text-[16px] text-muted">{v.glyph}</span>
        <div className="min-w-0 flex-1">
          <p className="text-[12px] text-muted">{v.label}</p>
          <h2 id="inspector-heading" tabIndex={-1} className="rounded-[4px] font-display text-[19px] font-semibold leading-snug text-ink">{node.label}</h2>
          {d && <div className="mt-1.5"><OpenIncidentChip detail={d} /></div>}
        </div>
        <button type="button" onClick={onClose} aria-label="Close details" className="rounded p-1 text-muted hover:bg-recessed hover:text-ink">
          <X size={16} />
        </button>
      </div>

      <Section title="Overview" id="insp-overview">
        {detail.isLoading && <LoadingBlock rows={2} label="Loading details" />}
        {detail.error && <ErrorState error={detail.error} compact onRetry={() => void detail.refetch()} />}
        {d && <p className="text-[13px] leading-relaxed text-body">{overviewSentence(d)}</p>}
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <Button onClick={onFocus} disabled={busy}><Crosshair size={13} aria-hidden /> Focus</Button>
          {expanded
            ? <Button onClick={onCollapse}><Minus size={13} aria-hidden /> Hide neighbours</Button>
            : <Button onClick={onExpand} disabled={busy}><Plus size={13} aria-hidden /> Show neighbours</Button>}
        </div>
        {d && guidedQuestions(node.class_name).length > 0 && (
          <div className="mt-3">
            <p className="mb-1 text-[11.5px] text-muted">Ask about {node.label}</p>
            <GuidedQuestions detail={d} onSelectNode={onSelectNode} />
          </div>
        )}
      </Section>

      <Section title="Relationships" id="insp-rels">
        {d && groups.length === 0 && <p className="text-[12.5px] text-muted">No relationships recorded.</p>}
        <dl className="space-y-2.5">
          {groups.map((g) => (
            <div key={g.key}>
              <dt className={`text-[11.5px] ${g.mapped ? "text-muted" : "text-warning"}`}>{g.phrase}</dt>
              <dd className="mt-0.5 flex flex-wrap gap-1">
                {g.items.map(({ edge, other, otherId }) => (
                  <span key={edge.id} className="inline-flex items-center rounded-full border border-hairline">
                    <button type="button" onClick={() => onSelectNode(otherId)}
                      className="inline-flex min-h-6 items-center rounded-l-full pl-2 pr-1 text-[12px] text-ink hover:bg-recessed">
                      {other?.label ?? otherId}
                    </button>
                    <button type="button" onClick={() => onSelectEdge(edge.id)} aria-label={`Relationship details: ${edge.label} ${other?.label ?? otherId}`}
                      className="inline-flex h-6 min-w-6 items-center justify-center rounded-r-full pr-0.5 text-muted hover:bg-recessed hover:text-ink">
                      <ArrowRight size={11} aria-hidden />
                    </button>
                  </span>
                ))}
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-3 flex items-center gap-2">
          <Route size={14} className="text-muted" aria-hidden />
          <div className="flex-1"><EntitySearch onPick={onFindPath} placeholder="How is this connected to…" label={`Find a path from ${node.label} to`} /></div>
        </div>
      </Section>

      <Section title="Operational status" id="insp-status">
        <InsightSummary node={node} />
        {!insightKind(node.class_name) && <p className="text-[12.5px] text-muted">No operational metrics are defined for {v.label.toLowerCase()} entities.</p>}
        <div className="mt-3">
          <p className="mb-1 text-[11.5px] text-muted">Data checks (SHACL)</p>
          <NodeConstraints nodeId={node.id} />
        </div>
      </Section>

      <Section title="Evidence" id="insp-evidence">
        <p className="mb-2 text-[12px] text-muted">Every relationship above comes from a source row or key.</p>
        {d && (
          <ul className="space-y-1.5">
            {d.edges.map((e) => {
              const outgoing = e.source === node.id;
              const otherId = outgoing ? e.target : e.source;
              const other = d.neighbours.find((n) => n.id === otherId);
              return (
                <li key={e.id} className="text-[12px]">
                  <span className="text-body">{outgoing ? node.label : other?.label ?? otherId} <span className="text-muted">{e.label}</span> {outgoing ? other?.label ?? otherId : node.label}</span>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1">
                    <EvidenceChips evidence={e.evidence} />
                    {e.conforms === false && <Chip tone="warning">violates domain/range</Chip>}
                    {e.property === null && <Chip tone="warning">unmapped code {e.relationship}</Chip>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <details className="group border-t border-hairline px-4 py-3">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[12px] font-semibold text-ink">
          <ChevronRight size={13} aria-hidden className="text-muted transition-transform duration-[var(--dur-fast)] group-open:rotate-90" />
          Technical details
        </summary>
        <div className="mt-2 space-y-2">
          <Lineage node={node} />
          <p className="font-mono text-[11.5px] text-muted">{node.id}</p>
          <dl className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-3 gap-y-1 text-[12.5px]">
            {Object.entries(node.attributes).map(([k, val]) => (
              <div key={k} className="contents">
                <dt className="font-mono text-[11.5px] text-muted">{k}</dt>
                <dd className="break-words text-ink">{val === null ? <span className="text-muted">null</span> : String(val)}</dd>
              </div>
            ))}
          </dl>
          <p className="text-[11.5px] text-muted">Source table: <span className="font-mono">{node.source_table}</span></p>
        </div>
      </details>
    </div>
  );
}

export function EdgeInspector({ edge, nodes, properties, onSelectNode, onClose }: {
  edge: EdgeOut;
  nodes: Record<string, NodeOut>;
  properties: OntologyProperty[];
  onSelectNode: (id: string) => void;
  onClose: () => void;
}) {
  const prop = properties.find((p) => p.name === edge.property);
  const s = nodes[edge.source];
  const t = nodes[edge.target];
  return (
    <div className="rv-enter" aria-label="Relationship details">
      <div className="flex items-start justify-between px-4 pb-3 pt-4">
        <div>
          <p className="text-[11.5px] uppercase tracking-[0.06em] text-muted">Relationship</p>
          <h2 className="font-display text-[18px] font-semibold text-ink">{edge.label}</h2>
          <p className="font-mono text-[11.5px] text-muted">{edge.relationship}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close details" className="rounded p-1 text-muted hover:bg-recessed hover:text-ink"><X size={16} /></button>
      </div>
      <Section title="Statement">
        <p className="text-[13px] text-ink">
          <button type="button" className="text-accent hover:underline" onClick={() => onSelectNode(edge.source)}>{s?.label ?? edge.source}</button>{" "}
          <span className="text-muted">—{edge.label}→</span>{" "}
          <button type="button" className="text-accent hover:underline" onClick={() => onSelectNode(edge.target)}>{t?.label ?? edge.target}</button>
        </p>
      </Section>
      <Section title="Ontology">
        {prop ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12.5px]">
            <dt className="text-muted">Property</dt><dd className="font-mono text-ink">rev:{prop.name}</dd>
            <dt className="text-muted">Domain → range</dt><dd className="text-ink">{prop.domain} → {prop.range}</dd>
            <dt className="text-muted">Endpoints</dt><dd className="text-ink">{s?.class_name} → {t?.class_name}</dd>
            <dt className="text-muted">Check</dt>
            <dd>{edge.conforms ? <Chip tone="verified">conforms</Chip> : <Chip tone="warning">violates domain/range</Chip>}</dd>
            {prop.transitive && (<><dt className="text-muted">Note</dt><dd className="text-ink">Declared transitive in the ontology. Revora doesn&apos;t materialise inferred edges.</dd></>)}
          </dl>
        ) : (
          <p className="text-[12.5px] text-warning">The code <span className="font-mono">{edge.relationship}</span> has no ontology property mapping, so it&apos;s shown as recorded and not interpreted.</p>
        )}
      </Section>
      <Section title="Evidence"><EvidenceChips evidence={edge.evidence} /></Section>
    </div>
  );
}

export function PathPanel({ path, onClear, onSelectEdge }: {
  path: { from: string; to: string; steps: PathStep[]; found: boolean };
  onClear: () => void;
  onSelectEdge: (id: string) => void;
}) {
  return (
    <div className="border-b border-hairline bg-verified-soft/40 px-4 py-3" aria-live="polite">
      <div className="mb-1.5 flex items-center justify-between">
        <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-verified">Dependency path</h3>
        <button type="button" onClick={onClear} className="text-[12px] text-muted hover:text-ink">Clear</button>
      </div>
      {!path.found ? (
        <p className="text-[12.5px] text-ink">No path within the traversal bound.</p>
      ) : (
        <ol className="space-y-1">
          {path.steps.map((s, i) => (
            <li key={s.edge_id} className="text-[12.5px] text-ink">
              <span className="tnum mr-1.5 text-muted">{i + 1}.</span>
              <button type="button" onClick={() => onSelectEdge(s.edge_id)} className="text-left hover:underline">{s.statement}</button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
