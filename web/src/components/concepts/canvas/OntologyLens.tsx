"use client";

import clsx from "clsx";
import { Columns3, Network, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState, type KeyboardEvent } from "react";

import { insightKind, useEntity, useGraph, useInsight } from "@/lib/api/hooks";
import type { ApplicationHealth, DepartmentExposure, IncidentImpact, InsightPath, NodeOut } from "@/lib/api/types";

import { attr, chainOf, CLASS_LABEL, displayName, humanize, indexGraph, neighboursOfClass, orderColumns, type GraphIndex } from "./data";
import { ForceView } from "./ForceView";
import { curve, useAnchors } from "./useAnchors";
import { classColor, ErrorNote, Eyebrow, FOCUS_RING, GRADIENT, LoadingBlock, Mono, SeverityPill, severityColor, SourceChip, useCanvasMotion } from "./ui";

const PIVOTS = [
  { id: "ownership", label: "Ownership", classes: ["Department", "Application", "CloudResource"] },
  { id: "impact", label: "Impact", classes: ["Incident", "Application", "Department"] },
  { id: "infrastructure", label: "Infrastructure", classes: ["CloudResource", "Application", "Incident"] },
] as const;
type PivotId = (typeof PIVOTS)[number]["id"];

/** The ontology lens: a pivotable, column-based exploration of the live graph with a force-graph alternative. */
export function OntologyLens({ selected, onSelect }: { selected: string | null; onSelect: (id: string | null) => void }) {
  const graph = useGraph(500);
  const ix = useMemo(() => (graph.data ? indexGraph(graph.data) : null), [graph.data]);
  const [view, setView] = useState<"columns" | "force">("columns");
  const [pivot, setPivot] = useState<PivotId>("ownership");
  const chain = useMemo(() => (ix ? chainOf(ix, selected) : new Set<string>()), [ix, selected]);
  const classes = PIVOTS.find((p) => p.id === pivot)!.classes as readonly string[];

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape" && selected) {
      e.stopPropagation();
      onSelect(null);
    }
  };

  return (
    <div className="flex min-h-0 flex-col gap-4" onKeyDown={onKeyDown}>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label="Pivot"
          value={pivot}
          onChange={(v) => setPivot(v as PivotId)}
          options={PIVOTS.map((p) => ({ value: p.id, label: p.label }))}
          disabled={view === "force"}
          group="pivot"
        />
        <Segmented
          label="View"
          value={view}
          onChange={(v) => setView(v as "columns" | "force")}
          options={[
            { value: "columns", label: "Columns", icon: <Columns3 className="size-3.5" aria-hidden /> },
            { value: "force", label: "Force graph", icon: <Network className="size-3.5" aria-hidden /> },
          ]}
          group="view"
        />
        <div className="ml-auto flex items-center gap-2">
          {graph.data && <SourceChip provenance={graph.data.provenance} />}
          {graph.data?.truncated && <span className="text-[11px] text-[color:var(--c-muted)]">Truncated at 500 nodes</span>}
        </div>
      </div>

      <div className="grid min-h-0 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 rounded-[20px] border border-[color:var(--c-line)] bg-[var(--c-surface)] p-4 md:p-5">
          {graph.isPending && <LoadingBlock label="Loading the live graph" />}
          {graph.isError && <ErrorNote error={graph.error} title="The live graph is unavailable" onRetry={() => void graph.refetch()} />}
          {ix && view === "columns" && <Columns ix={ix} classes={classes} selected={selected} chain={chain} onSelect={onSelect} />}
          {ix && view === "force" && <ForceView ix={ix} selected={selected} chain={chain} onSelect={onSelect} />}
          {ix && (
            <p className="mt-3 text-[12px] text-[color:var(--c-muted)]">
              {ix.byId.size} entities · {ix.edges.length} relationships from <Mono>REVORA_DB.ONTOLOGY.ENTITY_RELATIONSHIPS</Mono> and CORE foreign keys. Arrow keys move between cards; Enter selects; Escape clears.
            </p>
          )}
        </div>
        <EntityCard id={selected} ix={ix} onSelect={onSelect} />
      </div>
    </div>
  );
}

/* ── Segmented control ─────────────────────────────────────────────────── */

function Segmented({
  label,
  value,
  options,
  onChange,
  disabled,
  group,
}: {
  label: string;
  value: string;
  options: { value: string; label: string; icon?: React.ReactNode }[];
  onChange: (v: string) => void;
  disabled?: boolean;
  group: string;
}) {
  const { spring } = useCanvasMotion();
  return (
    <div role="group" aria-label={label} className={clsx("flex items-center gap-1 rounded-full border border-[color:var(--c-line)] bg-[var(--c-surface-2)] p-1", disabled && "opacity-50")}>
      <span className="px-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[color:var(--c-muted)]">{label}</span>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            disabled={disabled}
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={clsx("relative inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium", FOCUS_RING, on ? "text-[color:var(--c-ink)]" : "text-[color:var(--c-muted)] hover:text-[color:var(--c-ink)]")}
          >
            {on && (
              <motion.span
                layoutId={`cv-seg-${group}`}
                transition={spring}
                className="absolute inset-0 rounded-full bg-[var(--c-surface)]"
                style={{ boxShadow: "0 1px 2px var(--c-shadow), 0 0 0 1px var(--c-line)" }}
              />
            )}
            <span className="relative inline-flex items-center gap-1.5">
              {o.icon}
              {o.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ── Columns ───────────────────────────────────────────────────────────── */

function Columns({ ix, classes, selected, chain, onSelect }: { ix: GraphIndex; classes: readonly string[]; selected: string | null; chain: Set<string>; onSelect: (id: string | null) => void }) {
  const { spring, reduce } = useCanvasMotion();
  const cols = useMemo(() => orderColumns(ix, [...classes]), [ix, classes]);
  const { containerRef, register, m } = useAnchors(cols);
  const showBadges = !classes.includes("Incident");

  const links = useMemo(() => {
    const out: { id: string; from: string; to: string }[] = [];
    for (let c = 0; c < cols.length - 1; c++) {
      const right = new Set(cols[c + 1].map((n) => n.id));
      for (const n of cols[c]) {
        for (const a of ix.adj.get(n.id) ?? []) if (right.has(a.other)) out.push({ id: `${a.edge.id}`, from: n.id, to: a.other });
      }
    }
    return out;
  }, [cols, ix]);

  const has = chain.size > 0;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    const c = Number(t.dataset.col);
    const r = Number(t.dataset.row);
    if (Number.isNaN(c) || Number.isNaN(r) || t.dataset.col === undefined) return;
    let nc = c;
    let nr = r;
    if (e.key === "ArrowDown") nr = r + 1;
    else if (e.key === "ArrowUp") nr = r - 1;
    else if (e.key === "ArrowRight") nc = c + 1;
    else if (e.key === "ArrowLeft") nc = c - 1;
    else return;
    e.preventDefault();
    nc = Math.max(0, Math.min(cols.length - 1, nc));
    nr = Math.max(0, Math.min(cols[nc].length - 1, nc === c ? nr : Math.min(r, cols[nc].length - 1)));
    containerRef.current?.querySelector<HTMLElement>(`[data-col="${nc}"][data-row="${nr}"]`)?.focus();
  };

  return (
    <div className="overflow-x-auto">
      <div ref={containerRef} className="relative grid min-w-[720px] grid-cols-3 gap-x-16" onKeyDown={onKeyDown}>
        {m && (
          <svg aria-hidden className="pointer-events-none absolute inset-0" width={m.w} height={m.h} viewBox={`0 0 ${m.w} ${m.h}`}>
            <defs>
              <linearGradient id="cv-lens-grad" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={m.w} y2="0">
                <stop offset="0%" style={{ stopColor: "var(--c-indigo)" }} />
                <stop offset="55%" style={{ stopColor: "var(--c-magenta)" }} />
                <stop offset="100%" style={{ stopColor: "var(--c-amber)" }} />
              </linearGradient>
            </defs>
            {links.map((l) => {
              const a = m.at[l.from];
              const b = m.at[l.to];
              if (!a || !b) return null;
              const hot = has && chain.has(l.from) && chain.has(l.to);
              return (
                <path key={l.id} d={curve(a, b)} fill="none" stroke="var(--c-line-strong)" strokeWidth={1.25} opacity={has && !hot ? 0.35 : 1} />
              );
            })}
            {links.map((l) => {
              const a = m.at[l.from];
              const b = m.at[l.to];
              if (!a || !b || !(has && chain.has(l.from) && chain.has(l.to))) return null;
              return (
                <motion.path
                  key={`${l.id}-${selected}`}
                  d={curve(a, b)}
                  fill="none"
                  stroke="url(#cv-lens-grad)"
                  strokeWidth={2.75}
                  strokeLinecap="round"
                  initial={reduce ? false : { pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={reduce ? { duration: 0 } : { duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                />
              );
            })}
          </svg>
        )}

        {cols.map((col, ci) => (
          <section key={classes[ci]} aria-label={CLASS_LABEL[classes[ci]] ?? classes[ci]} className="relative flex flex-col gap-2.5">
            <header className="mb-1 flex items-baseline justify-between">
              <Eyebrow>{CLASS_LABEL[classes[ci]] ?? classes[ci]}</Eyebrow>
              <Mono className="text-[color:var(--c-faint)]">{col.length}</Mono>
            </header>
            {col.map((n, ri) => (
              <LensCard
                key={n.id}
                ix={ix}
                node={n}
                col={ci}
                row={ri}
                selected={selected}
                dim={has && !chain.has(n.id)}
                showBadges={showBadges}
                onSelect={onSelect}
                spring={spring}
                cardRef={register(n.id)}
              />
            ))}
            {col.length === 0 && <p className="text-[13px] text-[color:var(--c-muted)]">No live instances.</p>}
          </section>
        ))}
      </div>
    </div>
  );
}

function subtitle(n: NodeOut): string | null {
  switch (n.class_name) {
    case "Department":
      return attr(n, "BUSINESS_UNIT");
    case "Application":
      return attr(n, "CRITICALITY") ? `${attr(n, "CRITICALITY")!.toLowerCase()} criticality` : null;
    case "CloudResource":
      return [attr(n, "RESOURCE_TYPE")?.toLowerCase(), attr(n, "STATUS")?.toLowerCase()].filter(Boolean).join(" · ") || null;
    case "Incident":
      return [attr(n, "SEVERITY")?.toLowerCase(), attr(n, "STATUS")?.toLowerCase()].filter(Boolean).join(" · ") || null;
    default:
      return null;
  }
}

function LensCard({
  ix,
  node,
  col,
  row,
  selected,
  dim,
  showBadges,
  onSelect,
  spring,
  cardRef,
}: {
  ix: GraphIndex;
  node: NodeOut;
  col: number;
  row: number;
  selected: string | null;
  dim: boolean;
  showBadges: boolean;
  onSelect: (id: string | null) => void;
  spring: ReturnType<typeof useCanvasMotion>["spring"];
  cardRef: (el: HTMLElement | null) => void;
}) {
  const isSel = node.id === selected;
  const incidents = showBadges && node.class_name === "Application" ? neighboursOfClass(ix, node.id, "Incident").map((id) => ix.byId.get(id)!).filter(Boolean) : [];
  const c = node.class_name === "Incident" ? severityColor(attr(node, "SEVERITY")) : classColor(node.class_name);
  const degraded = attr(node, "STATUS") === "DEGRADED";
  const sub = subtitle(node);

  return (
    <motion.div
      ref={cardRef}
      initial={false}
      animate={{ opacity: dim ? 0.42 : 1, scale: isSel ? 1.015 : 1 }}
      transition={spring}
      className="relative rounded-[14px] bg-[var(--c-surface)]"
      style={{
        boxShadow: isSel
          ? "0 0 0 2px var(--c-indigo), 0 10px 30px -12px color-mix(in oklab, var(--c-indigo) 55%, transparent)"
          : "0 0 0 1px var(--c-line), 0 1px 2px var(--c-shadow)",
      }}
    >
      <button
        type="button"
        data-col={col}
        data-row={row}
        aria-pressed={isSel}
        onClick={() => onSelect(isSel ? null : node.id)}
        className={clsx("flex w-full items-start gap-2.5 rounded-[14px] px-3 py-2.5 text-left", FOCUS_RING)}
      >
        <span aria-hidden className="mt-1 size-2 shrink-0 rounded-full" style={{ background: c, boxShadow: `0 0 0 3px color-mix(in oklab, ${c} 18%, transparent)` }} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-semibold text-[color:var(--c-ink)]">{displayName(node)}</span>
          <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-[color:var(--c-muted)]">
            <Mono className="text-[11px]">{node.entity_id}</Mono>
            {sub && <span className="truncate">· {sub}</span>}
            {degraded && (
              <span className="rounded-full px-1.5 text-[10px] font-semibold uppercase text-[color:var(--c-ink)]" style={{ background: "color-mix(in oklab, var(--c-amber) 28%, var(--c-surface))" }}>
                degraded
              </span>
            )}
          </span>
        </span>
      </button>
      {incidents.length > 0 && (
        <div className="flex flex-wrap gap-1.5 px-3 pb-2.5 pl-[30px]">
          {incidents.map((inc) => {
            const sev = attr(inc, "SEVERITY");
            const status = attr(inc, "STATUS");
            const resolved = status === "RESOLVED" || status === "CLOSED";
            const on = inc.id === selected;
            return (
              <button
                key={inc.id}
                type="button"
                aria-pressed={on}
                aria-label={`Incident ${inc.label}, ${sev ?? "unknown severity"}, ${status ?? "unknown status"}`}
                onClick={() => onSelect(on ? null : inc.id)}
                className={clsx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-[color:var(--c-ink)]", FOCUS_RING, resolved && "opacity-60")}
                style={{
                  background: on ? `color-mix(in oklab, ${severityColor(sev)} 26%, var(--c-surface))` : `color-mix(in oklab, ${severityColor(sev)} 12%, var(--c-surface))`,
                  boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${severityColor(sev)} ${on ? 70 : 35}%, transparent)`,
                }}
              >
                <span aria-hidden className="size-1.5 rounded-full" style={{ background: severityColor(sev) }} />
                <span className="font-[family-name:var(--cv-font-mono)]">{inc.label}</span>
                {resolved && <span className="font-normal">resolved</span>}
              </button>
            );
          })}
        </div>
      )}
    </motion.div>
  );
}

/* ── Side card ─────────────────────────────────────────────────────────── */

function EntityCard({ id, ix, onSelect }: { id: string | null; ix: GraphIndex | null; onSelect: (id: string | null) => void }) {
  const { spring, reduce } = useCanvasMotion();
  const entity = useEntity(id);
  const kind = id && ix?.byId.get(id) ? insightKind(ix.byId.get(id)!.class_name) : id ? insightKind(id.split(":")[0]) : null;
  const insight = useInsight<IncidentImpact | ApplicationHealth | DepartmentExposure>(kind, id);

  return (
    <aside aria-label="Entity details" aria-live="polite" className="min-w-0 rounded-[20px] border border-[color:var(--c-line)] bg-[var(--c-surface)] p-5">
      <AnimatePresence mode="wait" initial={false}>
        {!id ? (
          <motion.div key="empty" initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring}>
            <div className="mb-4 h-1.5 w-12 rounded-full" style={{ background: GRADIENT }} />
            <p className="text-[15px] font-semibold text-[color:var(--c-ink)]">Select any entity to trace its chain</p>
            <p className="mt-1 text-[13px] text-[color:var(--c-body)]">
              The lens lights the connected path across columns: owning department, application, the resources it runs on and incidents that affect it. Incidents also show their impact paths with evidence.
            </p>
            {ix && (
              <dl className="mt-5 grid grid-cols-2 gap-2">
                {["Department", "Application", "CloudResource", "Incident"].map((cls) => (
                  <div key={cls} className="rounded-[12px] bg-[var(--c-surface-2)] px-3 py-2">
                    <dt className="text-[11px] text-[color:var(--c-muted)]">{CLASS_LABEL[cls]}</dt>
                    <dd className="font-[family-name:var(--cv-font-display)] text-[20px] font-semibold tabular-nums text-[color:var(--c-ink)]">{ix.byClass.get(cls)?.length ?? 0}</dd>
                  </div>
                ))}
              </dl>
            )}
          </motion.div>
        ) : (
          <motion.div key={id} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={spring} className="flex flex-col gap-4">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <Eyebrow>{entity.data?.node.class_name ?? id.split(":")[0]}</Eyebrow>
                <h3 className="mt-1 text-[18px] font-semibold leading-tight text-[color:var(--c-ink)]">{entity.data ? displayName(entity.data.node) : (ix?.byId.get(id)?.label ?? id)}</h3>
                <Mono className="text-[color:var(--c-muted)]">{id}</Mono>
              </div>
              <button type="button" onClick={() => onSelect(null)} aria-label="Clear selection" className={clsx("rounded-full p-1.5 text-[color:var(--c-muted)] hover:bg-[var(--c-surface-2)]", FOCUS_RING)}>
                <X className="size-4" aria-hidden />
              </button>
            </div>

            {entity.isPending && <LoadingBlock label="Loading entity" />}
            {entity.isError && <ErrorNote error={entity.error} title="Entity details unavailable" />}
            {entity.data && (
              <>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[13px]">
                  {Object.entries(entity.data.node.attributes).map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-[color:var(--c-muted)]">{humanize(k.toLowerCase())}</dt>
                      <dd className="min-w-0 truncate text-right text-[color:var(--c-ink)]">
                        {k === "SEVERITY" ? <SeverityPill severity={String(v)} /> : k.endsWith("_ID") ? <Mono>{String(v)}</Mono> : String(v ?? "—")}
                      </dd>
                    </div>
                  ))}
                </dl>
                <div>
                  <Eyebrow className="mb-2">Relationships · {entity.data.edges.length}</Eyebrow>
                  <ul className="flex flex-col gap-1.5">
                    {entity.data.edges.map((e) => {
                      const otherId = e.source === id ? e.target : e.source;
                      const other = entity.data!.neighbours.find((n) => n.id === otherId);
                      return (
                        <li key={e.id}>
                          <button
                            type="button"
                            onClick={() => onSelect(otherId)}
                            className={clsx("flex w-full items-center gap-2 rounded-[10px] px-2 py-1.5 text-left text-[13px] hover:bg-[var(--c-surface-2)]", FOCUS_RING)}
                          >
                            <span className="shrink-0 text-[color:var(--c-muted)]">{e.source === id ? e.label : `${e.label} ←`}</span>
                            <span className="min-w-0 flex-1 truncate font-medium text-[color:var(--c-ink)]">{other ? displayName(other) : otherId}</span>
                            <Mono className="shrink-0 text-[10px] text-[color:var(--c-faint)]" title={e.evidence.map((ev) => `${ev.kind}: ${ev.source}${ev.detail ? ` (${ev.detail})` : ""}`).join("\n")}>
                              {e.evidence.length} evidence
                            </Mono>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </>
            )}

            {kind && <InsightBlock kind={kind} insight={insight} onSelect={onSelect} />}
            {entity.data && <SourceChip provenance={entity.data.provenance} />}
          </motion.div>
        )}
      </AnimatePresence>
    </aside>
  );
}

function InsightBlock({
  kind,
  insight,
  onSelect,
}: {
  kind: "incident" | "application" | "department";
  insight: ReturnType<typeof useInsight<IncidentImpact | ApplicationHealth | DepartmentExposure>>;
  onSelect: (id: string) => void;
}) {
  const title = kind === "incident" ? "Impact paths" : kind === "application" ? "Application health" : "Department exposure";
  return (
    <div className="rounded-[14px] p-3" style={{ background: "linear-gradient(160deg, var(--c-indigo-soft), var(--c-magenta-soft))" }}>
      <Eyebrow className="mb-2">{title}</Eyebrow>
      {insight.isPending && <LoadingBlock label={`Loading ${title.toLowerCase()}`} />}
      {insight.isError && <ErrorNote error={insight.error} title={`${title} unavailable`} />}
      {insight.data && (
        <>
          {"metrics" in insight.data && insight.data.metrics && (
            <dl className="mb-3 flex flex-wrap gap-2">
              {Object.entries(insight.data.metrics).map(([k, v]) => (
                <div key={k} className="flex flex-col-reverse rounded-[10px] bg-[var(--c-surface)] px-2.5 py-1.5">
                  <dt className="text-[11px] text-[color:var(--c-muted)]">{humanize(k)}</dt>
                  <dd className="font-[family-name:var(--cv-font-display)] text-[16px] font-semibold tabular-nums text-[color:var(--c-ink)]">{v}</dd>
                </div>
              ))}
            </dl>
          )}
          <PathList paths={insight.data.paths} onSelect={onSelect} />
          {(insight.data.data_gaps?.length ?? 0) > 0 && (
            <ul className="mt-2 list-disc pl-4 text-[12px] text-[color:var(--c-body)]">
              {insight.data.data_gaps!.map((g) => (
                <li key={g}>{g}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

export function PathList({ paths, onSelect }: { paths: InsightPath[]; onSelect?: (id: string) => void }) {
  if (paths.length === 0) return <p className="text-[12px] text-[color:var(--c-body)]">No paths returned.</p>;
  return (
    <ol className="flex flex-col gap-2">
      {paths.map((p, i) => (
        <li key={`${p.purpose}-${i}`} className="rounded-[10px] bg-[var(--c-surface)] px-3 py-2">
          <p className="text-[12px] font-semibold text-[color:var(--c-ink)]">{humanize(p.purpose)}</p>
          <ol className="mt-1 flex flex-col gap-1">
            {p.steps.map((s) => (
              <li key={`${s.edge_id}-${s.to}`} className="text-[12px] text-[color:var(--c-body)]">
                {onSelect ? (
                  <button type="button" onClick={() => onSelect(s.forward ? s.to : s.from)} className={clsx("text-left hover:underline", FOCUS_RING)}>
                    {s.statement}
                  </button>
                ) : (
                  s.statement
                )}
                <span className="block text-[11px] text-[color:var(--c-muted)]">
                  {s.evidence.map((ev) => `${ev.kind.replace(/_/g, " ")}: ${ev.source}${ev.detail ? ` (${ev.detail})` : ""}`).join(" · ")}
                </span>
              </li>
            ))}
          </ol>
        </li>
      ))}
    </ol>
  );
}
