"use client";

import { ArrowRight, Check, ChevronRight, Crosshair, ExternalLink, Minus, Play, Plus, RotateCcw, Route, Sparkles, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";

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
import { useExperience } from "@/lib/experience";
import { guidedQuestions, overviewSentence, relationshipGroups } from "@/lib/graph/explain";
import type { ImpactSequence } from "@/lib/graph/impact";
import { predicateLabel, proofTree, type InferredEdge, type ProofNode } from "@/lib/graph/inferred";
import { CLASS_MEANING, relationshipMeaning } from "@/lib/graph/legend";
import { alertText, incidentAlerts, isOpenIncident } from "@/lib/graph/modes";
import { displayName, visualFor } from "@/lib/graph/visual";

import { Evidence, Term } from "../ui/canvas";
import { Button, Chip, LoadingBlock } from "../ui/primitives";
import { NodeConstraints } from "../quality/Shacl";
import { ErrorState } from "../ui/states";
import { ClassBadge } from "./ClassBadge";
import { EntitySearch } from "./EntitySearch";

export function EvidenceChips({ evidence }: { evidence: EdgeOut["evidence"] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {evidence.map((ev, i) => (
        <Chip key={i} tone={ev.kind === "foreign_key" ? "verified" : "neutral"} title={`${ev.source}${ev.detail ? ` · ${ev.detail}` : ""}`}>
          {ev.kind === "foreign_key" ? "FK" : "ROW"} · <span className="font-mono">{ev.source.split(".").slice(-2).join(".")}</span>
          {ev.detail && <span className="text-muted">{ev.detail}</span>}
        </Chip>
      ))}
    </span>
  );
}

/** "a row of ENTITY_RELATIONSHIPS (row 12) and the INCIDENTS.APPLICATION_ID key". */
function evidenceSentence(evidence: EdgeOut["evidence"]): string {
  if (!evidence.length) return "No source row is attached to this relationship.";
  const parts = evidence.map((ev) => {
    const short = ev.source.split(".").slice(-2).join(".");
    return ev.kind === "foreign_key" ? `the ${short} key` : `${short}${ev.detail ? ` (${ev.detail})` : ""}`;
  });
  return `Recorded in ${parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`}.`;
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
      <dl className="grid grid-cols-2 gap-2">
        {rows.map(([k, v]) => (
          <div key={k} className="rounded-[12px] bg-recessed px-3 py-2">
            <dt className="text-[11.5px] text-muted">{k}</dt>
            <dd className="tnum font-display text-[17px] font-semibold text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      <Link href={`/intelligence?entity=${encodeURIComponent(node.id)}`}
        className="mt-2.5 inline-flex items-center gap-1 text-[12.5px] font-medium text-accent hover:underline">
        Full explanation with evidence <ExternalLink size={12} aria-hidden />
      </Link>
    </div>
  );
}

function Section({ title, children, id, aside }: { title: string; children: ReactNode; id?: string; aside?: ReactNode }) {
  return (
    <section className="border-t border-hairline px-5 py-4" aria-labelledby={id}>
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h3 id={id} className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" onClick={onClose} aria-label="Close details" className="-mr-1 grid size-8 shrink-0 place-items-center rounded-full text-muted hover:bg-recessed hover:text-ink">
      <X size={16} aria-hidden />
    </button>
  );
}

function GuidedQuestions({ detail, onSelectNode }: { detail: EntityDetail; onSelectNode: (id: string) => void }) {
  const qs = guidedQuestions(detail.node.class_name);
  const [open, setOpen] = useState<string | null>(null);
  if (!qs.length) return null;
  return (
    <ul className="space-y-0.5" aria-label="Questions you can ask about this entity">
      {qs.map((q) => {
        const isOpen = open === q.id;
        const a = isOpen ? q.answer(detail) : null;
        return (
          <li key={q.id}>
            <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : q.id)}
              className={`flex min-h-9 w-full items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-left text-[13px] font-medium transition-colors ${isOpen ? "bg-accent-soft text-ink" : "text-ink hover:bg-recessed"}`}>
              <ChevronRight size={14} aria-hidden className={`shrink-0 text-muted transition-transform duration-[var(--dur-fast)] ${isOpen ? "rotate-90 text-accent" : ""}`} />
              {q.question}
            </button>
            {a && (
              <div className="rv-enter mb-1.5 ml-[30px] mt-1 text-[13px] leading-relaxed text-body">
                <p>{a.text}</p>
                {a.entities.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {a.entities.map((e) => (
                      <button key={e.id} type="button" onClick={() => onSelectNode(e.id)}
                        className="rounded-full border border-hairline bg-panel px-2.5 py-0.5 text-[12px] font-medium text-accent hover:border-hairline-strong hover:bg-accent-soft">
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

export function NodeInspector({ node, expanded, onExpand, onCollapse, onFocus, onSelectNode, onSelectEdge, onFindPath, onClose, busy, onShowImpact, impactActive }: {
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
  /** Incidents only: animate the impact paths on the map. */
  onShowImpact?: () => void;
  impactActive?: boolean;
}) {
  const detail = useEntity(node.id);
  const { expert } = useExperience();
  const v = visualFor(node.class_name);
  const d = detail.data;
  const groups = d ? relationshipGroups(d) : [];
  const name = displayName(node);
  return (
    <div className="rv-enter" aria-label={`Details for ${node.label}`}>
      <div className="flex items-start gap-3 px-5 pb-4 pt-5">
        <ClassBadge cls={node.class_name} size={40}
          severity={node.class_name === "Incident" ? String(node.attributes.SEVERITY ?? "") || null : null}
          open={node.class_name === "Incident" ? isOpenIncident(node) : undefined} />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{v.label}</p>
          <h2 id="inspector-heading" tabIndex={-1} className="rounded-[4px] font-display text-[19px] font-semibold leading-snug tracking-[-0.01em] text-ink">{node.label}</h2>
          {name !== node.label && <p className="text-[13px] text-body">{name}</p>}
          {expert && <p className="mt-0.5 font-mono text-[11.5px] text-muted">{node.id}</p>}
          {d && <div className="mt-2"><OpenIncidentChip detail={d} /></div>}
        </div>
        <CloseButton onClose={onClose} />
      </div>

      <Section title="Overview" id="insp-overview">
        {detail.isLoading && <LoadingBlock rows={2} label="Loading details" />}
        {detail.error && <ErrorState error={detail.error} compact onRetry={() => void detail.refetch()} />}
        {d && <p className="text-[14px] leading-relaxed text-body">{overviewSentence(d)}</p>}
        {!expert && CLASS_MEANING[node.class_name] && (
          <p className="mt-1.5 text-[12.5px] text-muted">{v.label}: {CLASS_MEANING[node.class_name].toLowerCase()}.</p>
        )}
        {expert && <div className="mt-2"><Lineage node={node} /></div>}
        {onShowImpact && (
          <div className="mt-3 rounded-[14px] border border-hairline bg-danger-soft/50 p-3">
            <p className="text-[12.5px] text-body">
              See what this incident reaches, hop by hop, using <Term id="impact">impact analysis</Term>.
            </p>
            <Button variant="primary" className="mt-2" onClick={onShowImpact}>
              {impactActive ? <RotateCcw size={13} aria-hidden /> : <Play size={13} aria-hidden />} {impactActive ? "Replay impact" : "Show impact"}
            </Button>
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Button onClick={onFocus} disabled={busy}><Crosshair size={13} aria-hidden /> Focus</Button>
          {expanded
            ? <Button onClick={onCollapse}><Minus size={13} aria-hidden /> Hide neighbours</Button>
            : <Button onClick={onExpand} disabled={busy}><Plus size={13} aria-hidden /> Show neighbours</Button>}
        </div>
        {d && guidedQuestions(node.class_name).length > 0 && (
          <div className="mt-4">
            <p className="mb-1 text-[12px] font-medium text-muted">Ask about {node.label}</p>
            <GuidedQuestions detail={d} onSelectNode={onSelectNode} />
          </div>
        )}
      </Section>

      <Section title="Relationships" id="insp-rels">
        {d && groups.length === 0 && <p className="text-[12.5px] text-muted">No relationships recorded.</p>}
        <dl className="space-y-3">
          {groups.map((g) => (
            <div key={g.key}>
              <dt className={`text-[12px] font-medium ${g.mapped ? "text-muted" : "text-warning"}`}>{g.phrase}</dt>
              <dd className="mt-1 flex flex-wrap gap-1">
                {g.items.map(({ edge, other, otherId }) => (
                  <span key={edge.id} className="inline-flex items-center rounded-full border border-hairline bg-panel">
                    <button type="button" onClick={() => onSelectNode(otherId)}
                      className="inline-flex min-h-7 items-center gap-1.5 rounded-l-full pl-1.5 pr-1 text-[12.5px] text-ink hover:bg-recessed">
                      {other && <ClassBadge cls={other.class_name} size={16} />}
                      {other?.label ?? otherId}
                    </button>
                    <button type="button" onClick={() => onSelectEdge(edge.id)} aria-label={`Relationship details: ${edge.label} ${other?.label ?? otherId}`}
                      className="inline-flex h-7 min-w-7 items-center justify-center rounded-r-full pr-0.5 text-muted hover:bg-recessed hover:text-ink">
                      <ArrowRight size={12} aria-hidden />
                    </button>
                  </span>
                ))}
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 flex items-center gap-2">
          <Route size={14} className="shrink-0 text-muted" aria-hidden />
          <div className="flex-1"><EntitySearch onPick={onFindPath} placeholder="How is this connected to…" label={`Find a path from ${node.label} to`} /></div>
        </div>
      </Section>

      <Section title="Operational status" id="insp-status">
        <InsightSummary node={node} />
        {!insightKind(node.class_name) && <p className="text-[12.5px] text-muted">No operational metrics are defined for {v.label.toLowerCase()} entities.</p>}
        <div className="mt-3">
          <p className="mb-1 text-[12px] font-medium text-muted">Data checks (<Term id="shacl">SHACL</Term>)</p>
          <NodeConstraints nodeId={node.id} />
        </div>
      </Section>

      <Section title="Evidence" id="insp-evidence">
        <p className="mb-2 text-[12.5px] text-muted">Every relationship above comes from a source row or key.</p>
        {d && (
          <ul className="space-y-2">
            {d.edges.map((e) => {
              const outgoing = e.source === node.id;
              const otherId = outgoing ? e.target : e.source;
              const other = d.neighbours.find((n) => n.id === otherId);
              return (
                <li key={e.id} className="text-[12.5px]">
                  <span className="text-body">{outgoing ? node.label : other?.label ?? otherId} <span className="text-muted">{e.label}</span> {outgoing ? other?.label ?? otherId : node.label}</span>
                  <div className="mt-1 flex flex-wrap items-center gap-1">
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

      <details className="group border-t border-hairline px-5 py-4" open={expert}>
        <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
          <ChevronRight size={13} aria-hidden className="transition-transform duration-[var(--dur-fast)] group-open:rotate-90" />
          Technical details
        </summary>
        <div className="mt-2.5 space-y-2">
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

function Statement({ s, label, t, onSelectNode, inferred }: { s: { id: string; label: string }; label: string; t: { id: string; label: string }; onSelectNode: (id: string) => void; inferred?: boolean }) {
  return (
    <p className="text-[14px] leading-relaxed text-ink">
      <button type="button" className="font-medium text-accent hover:underline" onClick={() => onSelectNode(s.id)}>{s.label}</button>{" "}
      <span className={inferred ? "italic text-magenta-ink" : "text-muted"}>{label}</span>{" "}
      <button type="button" className="font-medium text-accent hover:underline" onClick={() => onSelectNode(t.id)}>{t.label}</button>
    </p>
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
  const meaning = relationshipMeaning(edge.property ?? "");
  return (
    <div className="rv-enter" aria-label="Relationship details">
      <div className="flex items-start justify-between gap-3 px-5 pb-4 pt-5">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Relationship</p>
          <h2 className="font-display text-[19px] font-semibold text-ink">{edge.label}</h2>
          <p className="font-mono text-[11.5px] text-muted">{edge.relationship}</p>
        </div>
        <CloseButton onClose={onClose} />
      </div>
      <Section title="Statement">
        <Statement s={{ id: edge.source, label: s?.label ?? edge.source }} label={edge.label} t={{ id: edge.target, label: t?.label ?? edge.target }} onSelectNode={onSelectNode} />
        {meaning && <p className="mt-1.5 text-[12.5px] text-muted">{meaning}.</p>}
      </Section>
      <Section title="Evidence">
        <p className="mb-2 text-[13px] text-body">This <Term id="relationship">relationship</Term> is asserted: it is read directly from your data, not worked out. {evidenceSentence(edge.evidence)}</p>
        <EvidenceChips evidence={edge.evidence} />
      </Section>
      <Section title="Ontology">
        {prop ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[12.5px]">
            <dt className="text-muted">Property</dt><dd className="font-mono text-ink">rev:{prop.name}</dd>
            <dt className="text-muted">Domain → range</dt><dd className="text-ink">{prop.domain} → {prop.range}</dd>
            <dt className="text-muted">Endpoints</dt><dd className="text-ink">{s?.class_name} → {t?.class_name}</dd>
            <dt className="text-muted">Check</dt>
            <dd>{edge.conforms ? <Chip tone="verified">conforms</Chip> : <Chip tone="warning">violates domain/range</Chip>}</dd>
            {prop.transitive && (<><dt className="text-muted">Note</dt><dd className="text-ink">Declared transitive in the ontology. Chained links appear as inferred relationships, never as recorded ones.</dd></>)}
          </dl>
        ) : (
          <p className="text-[12.5px] text-warning">The code <span className="font-mono">{edge.relationship}</span> has no ontology property mapping, so it&apos;s shown as recorded and not interpreted.</p>
        )}
      </Section>
    </div>
  );
}

function ProofList({ node, labelOf }: { node: ProofNode; labelOf: (id: string) => string }) {
  const [s, p, o] = node.fact;
  return (
    <li className="text-[12.5px]">
      <span className="text-ink">{labelOf(s)} <span className="italic text-muted">{predicateLabel(p)}</span> {labelOf(o)}</span>
      <span className="mt-0.5 block">
        {node.rule === "asserted"
          ? <Chip tone="verified">asserted{node.source ? ` · ${node.source.split(",")[0].split(".").slice(-2).join(".")}` : ""}</Chip>
          : <Chip tone="accent">rule {node.rule}</Chip>}
      </span>
      {node.premises.length > 0 && (
        <ul className="ml-2 mt-1.5 space-y-1.5 border-l border-hairline pl-3">
          {node.premises.map((x, i) => <ProofList key={i} node={x} labelOf={labelOf} />)}
        </ul>
      )}
    </li>
  );
}

/** An inferred relationship: its rule, the proof down to asserted facts, and those facts. */
export function InferredEdgeInspector({ edge, nodes, rules, onSelectNode, onClose }: {
  edge: InferredEdge;
  nodes: Record<string, NodeOut>;
  rules?: Record<string, string>;
  onSelectNode: (id: string) => void;
  onClose: () => void;
}) {
  const labelOf = (id: string) => nodes[id]?.label ?? id;
  const inf = edge.inference;
  const proof = proofTree(inf.explanation);
  return (
    <div className="rv-enter" aria-label="Inferred relationship details">
      <div className="flex items-start justify-between gap-3 px-5 pb-4 pt-5">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-magenta-ink">
            <Sparkles size={12} aria-hidden /> Inferred relationship
          </p>
          <h2 className="font-display text-[19px] font-semibold text-ink">{edge.label}</h2>
          <p className="font-mono text-[11.5px] text-muted">rev:{edge.predicate}</p>
        </div>
        <CloseButton onClose={onClose} />
      </div>
      <Section title="Statement">
        <Statement s={{ id: edge.source, label: labelOf(edge.source) }} label={edge.label} t={{ id: edge.target, label: labelOf(edge.target) }} onSelectNode={onSelectNode} inferred />
        <p className="mt-2 text-[13px] leading-relaxed text-body">
          This is an <Term id="inference">inferred relationship</Term>: Revora worked it out from the rules of the map rather than reading it from a row.
          It is never written back into your data.
        </p>
      </Section>
      <Section title="Rule">
        <p className="text-[13px] text-ink">{inf.rule_description || rules?.[inf.rule] || inf.rule}</p>
        <p className="mt-1 font-mono text-[11.5px] text-muted">{inf.rule}</p>
      </Section>
      <Section title="Proof">
        {proof ? (
          <ul aria-label="Proof chain" className="space-y-1.5"><ProofList node={proof} labelOf={labelOf} /></ul>
        ) : inf.premises.length ? (
          <ul aria-label="Premises" className="space-y-1 text-[12.5px] text-ink">
            {inf.premises.map((f, i) => <li key={i}>{labelOf(f[0])} <span className="italic text-muted">{predicateLabel(f[1])}</span> {labelOf(f[2])}</li>)}
          </ul>
        ) : <p className="text-[12.5px] text-muted">No proof steps were returned.</p>}
      </Section>
      <Section title="Based on recorded facts">
        <ul aria-label="Asserted basis" className="space-y-1 text-[12.5px] text-ink">
          {inf.asserted_basis.map((f, i) => (
            <li key={i} className="flex flex-wrap items-center gap-1.5">
              <Check size={12} aria-hidden className="text-verified" />
              {labelOf(f[0])} <span className="text-muted">{predicateLabel(f[1])}</span> {labelOf(f[2])}
            </li>
          ))}
        </ul>
        <Evidence className="mt-3" title="Raw inference" summary={inf.rule}>
          <pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-[11.5px] text-body">{JSON.stringify({ subject: inf.subject, predicate: inf.predicate, object: inf.object, rule: inf.rule, premises: inf.premises, asserted_basis: inf.asserted_basis }, null, 2)}</pre>
        </Evidence>
      </Section>
    </div>
  );
}

export function PathPanel({ path, onClear, onSelectEdge }: {
  path: { from: string; to: string; steps: PathStep[]; found: boolean };
  onClear: () => void;
  onSelectEdge: (id: string) => void;
}) {
  return (
    <div className="border-b border-hairline bg-accent-soft/60 px-5 py-4" aria-live="polite">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-accent"><Route size={13} aria-hidden /> Dependency path</h3>
        <button type="button" onClick={onClear} className="rounded-full px-2 py-0.5 text-[12px] text-muted hover:bg-panel hover:text-ink">Clear</button>
      </div>
      {!path.found ? (
        <p className="text-[12.5px] text-ink">No path within the traversal bound.</p>
      ) : (
        <ol className="space-y-1.5">
          {path.steps.map((s, i) => (
            <li key={s.edge_id} className="flex gap-2 text-[12.5px] text-ink">
              <span className="tnum grid size-5 shrink-0 place-items-center rounded-full bg-panel text-[11px] font-semibold text-accent">{i + 1}</span>
              <button type="button" onClick={() => onSelectEdge(s.edge_id)} className="text-left hover:underline">{s.statement}</button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** The impact of an incident as numbered hops, mirroring the animation on the map. */
export function ImpactPanel({ incident, loading, error, sequence, missing, onReplay, onClear, onSelectEdge }: {
  incident: string;
  loading: boolean;
  error: unknown;
  sequence: ImpactSequence | null;
  /** Path steps whose entities aren't on the map right now. */
  missing: number;
  onReplay: () => void;
  onClear: () => void;
  onSelectEdge: (id: string) => void;
}) {
  return (
    <div className="border-b border-hairline bg-danger-soft/40 px-5 py-4" aria-live="polite">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-danger"><TriangleAlert size={13} aria-hidden /> Impact of {incident}</h3>
        <span className="flex items-center gap-1">
          {sequence && <button type="button" onClick={onReplay} className="rounded-full px-2 py-0.5 text-[12px] text-muted hover:bg-panel hover:text-ink">Replay</button>}
          <button type="button" onClick={onClear} className="rounded-full px-2 py-0.5 text-[12px] text-muted hover:bg-panel hover:text-ink">Clear</button>
        </span>
      </div>
      {loading && <LoadingBlock rows={2} label="Tracing impact" />}
      {error ? <ErrorState error={error} compact /> : null}
      {sequence && sequence.hops.length === 0 && <p className="text-[12.5px] text-ink">No impact paths were returned for this incident.</p>}
      {sequence && sequence.hops.length > 0 && (
        <ol className="space-y-2.5">
          {sequence.hops.map((h) => (
            <li key={h.hop}>
              <p className="text-[11.5px] font-semibold text-muted">Step {h.hop + 1}</p>
              <ul className="mt-1 space-y-1">
                {h.steps.map((s) => (
                  <li key={`${s.edge_id}-${s.to}`} className="text-[12.5px] text-ink">
                    <button type="button" onClick={() => onSelectEdge(s.edge_id)} className="text-left hover:underline">{s.statement}</button>
                    <span className="block text-[11.5px] text-muted">{s.purposes.join(", ")}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
      {missing > 0 && <p className="mt-2 text-[12px] text-muted">{missing} step{missing === 1 ? " involves" : "s involve"} entities not drawn on the map right now.</p>}
    </div>
  );
}
