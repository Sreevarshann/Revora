"use client";

import { ArrowRight, Crosshair, ExternalLink, Minus, Plus, Route, X } from "lucide-react";
import Link from "next/link";

import { insightKind, useEntity, useInsight } from "@/lib/api/hooks";
import type {
  ApplicationHealth,
  DepartmentExposure,
  EdgeOut,
  IncidentImpact,
  NodeOut,
  OntologyProperty,
  PathStep,
} from "@/lib/api/types";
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

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-hairline px-4 py-3">
      <h3 className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-muted">{title}</h3>
      {children}
    </section>
  );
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
  return (
    <div className="rv-enter" aria-label={`Details for ${node.label}`}>
      <div className="flex items-start gap-3 px-4 pb-3 pt-4">
        <span aria-hidden className="mt-0.5 text-[18px] text-muted">{v.glyph}</span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-[18px] font-semibold text-ink">{node.label}</h2>
          <Lineage node={node} />
          <p className="mt-0.5 font-mono text-[11.5px] text-muted">{node.id}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close details" className="rounded p-1 text-muted hover:bg-recessed hover:text-ink">
          <X size={16} />
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5 px-4 pb-3">
        <Button onClick={onExpand} disabled={busy}><Plus size={13} aria-hidden /> Expand</Button>
        <Button onClick={onCollapse} disabled={!expanded}><Minus size={13} aria-hidden /> Collapse</Button>
        <Button onClick={onFocus} disabled={busy}><Crosshair size={13} aria-hidden /> Focus</Button>
      </div>
      <Section title="Insight">
        <InsightSummary node={node} />
        {!insightKind(node.class_name) && <p className="text-[12px] text-muted">No deterministic insight is defined for {v.label.toLowerCase()} entities yet.</p>}
      </Section>
      <Section title="Constraint checks (SHACL)">
        <NodeConstraints nodeId={node.id} />
      </Section>
      <Section title="Find a path">
        <div className="flex items-center gap-2">
          <Route size={14} className="text-muted" aria-hidden />
          <div className="flex-1"><EntitySearch onPick={onFindPath} placeholder="Path to…" label={`Find a path from ${node.label} to`} /></div>
        </div>
      </Section>
      <Section title="Relationships">
        {detail.isLoading && <LoadingBlock rows={3} label="Loading relationships" />}
        {detail.error && <ErrorState error={detail.error} compact onRetry={() => void detail.refetch()} />}
        {detail.data && detail.data.edges.length === 0 && <p className="text-[12px] text-muted">No relationships recorded.</p>}
        <ul className="space-y-1.5">
          {detail.data?.edges.map((e) => {
            const outgoing = e.source === node.id;
            const other = detail.data!.neighbours.find((n) => n.id === (outgoing ? e.target : e.source));
            return (
              <li key={e.id} className="rounded-[6px] border border-hairline p-2">
                <div className="flex items-center gap-1.5 text-[12.5px]">
                  <button type="button" onClick={() => onSelectEdge(e.id)} className="font-medium text-ink hover:underline">
                    {outgoing ? e.label : `${e.label} (inverse)`}
                  </button>
                  <ArrowRight size={12} className={`text-faint ${outgoing ? "" : "rotate-180"}`} aria-hidden />
                  <button type="button" onClick={() => other && onSelectNode(other.id)} className="min-w-0 truncate text-accent hover:underline">
                    {other?.label ?? (outgoing ? e.target : e.source)}
                  </button>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  <EvidenceChips evidence={e.evidence} />
                  {e.conforms === false && <Chip tone="warning">violates domain/range</Chip>}
                  {e.property === null && <Chip tone="warning">unmapped code {e.relationship}</Chip>}
                </div>
              </li>
            );
          })}
        </ul>
      </Section>
      <Section title="Properties">
        <dl className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-3 gap-y-1 text-[12.5px]">
          {Object.entries(node.attributes).map(([k, val]) => (
            <div key={k} className="contents">
              <dt className="font-mono text-[11.5px] text-muted">{k}</dt>
              <dd className="break-words text-ink">{val === null ? <span className="text-faint">null</span> : String(val)}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-[11.5px] text-muted">Source: <span className="font-mono">{node.source_table}</span></p>
      </Section>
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
