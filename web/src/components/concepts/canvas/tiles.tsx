"use client";

import clsx from "clsx";
import { ArrowRight, ArrowUpRight, Check, CircleAlert, Database, GitBranch, Layers, ShieldCheck } from "lucide-react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { useGraph, useIncidents, useIncidentSummary, useInsight, useModelLibrary, useNativeSummary, useSemanticViews } from "@/lib/api/hooks";
import type { IncidentImpact, IncidentList, Provenance } from "@/lib/api/types";

import { attr, displayName, formatTime, humanize, indexGraph, orderColumns, SEVERITIES, SEVERITY_RANK, type GraphIndex } from "./data";
import { PathList } from "./OntologyLens";
import { curve, useAnchors } from "./useAnchors";
import { classColor, ErrorNote, Eyebrow, FOCUS_RING, GRADIENT, GradientText, INK_GREEN, INK_RED, LoadingBlock, Mono, SeverityPill, severityColor, Skeleton, SourceChip, useCanvasMotion } from "./ui";

type IncidentRow = IncidentList["incidents"][number];

/* ── Shared hooks ──────────────────────────────────────────────────────── */

function useNative() {
  const summary = useIncidentSummary();
  const live = summary.data?.provenance.source === "snowflake";
  const native = useNativeSummary(live);
  return { summary, native, live };
}

function useGraphIndex() {
  const graph = useGraph(500);
  const ix = useMemo(() => (graph.data ? indexGraph(graph.data) : null), [graph.data]);
  return { graph, ix };
}

/** Open incidents, most severe first, then the longest-open. */
function useOpenIncidents() {
  const incidents = useIncidents();
  const open = useMemo(
    () =>
      (incidents.data?.incidents ?? [])
        .filter((i) => i.unresolved)
        .sort((a, b) => (SEVERITY_RANK[(a.severity ?? "").toUpperCase()] ?? 9) - (SEVERITY_RANK[(b.severity ?? "").toUpperCase()] ?? 9) || (a.opened_at ?? "").localeCompare(b.opened_at ?? "")),
    [incidents.data],
  );
  return { incidents, open };
}

/* ── Count-up number ───────────────────────────────────────────────────── */

function CountUp({ value }: { value: number }) {
  const { reduce } = useCanvasMotion();
  const mv = useMotionValue(reduce ? value : 0);
  const rounded = useTransform(mv, (v) => Math.round(v).toString());
  useEffect(() => {
    if (reduce) {
      mv.set(value);
      return;
    }
    const controls = animate(mv, value, { type: "spring", stiffness: 90, damping: 18 });
    return () => controls.stop();
  }, [mv, value, reduce]);
  return <motion.span>{rounded}</motion.span>;
}

/* ── Severity micro-visual ─────────────────────────────────────────────── */

function SeverityBar({ metrics, tall = false }: { metrics: Record<string, number>; tall?: boolean }) {
  const { spring, reduce } = useCanvasMotion();
  const counts = SEVERITIES.map((s) => ({ s, n: metrics[`${s.toLowerCase()}_incidents`] ?? 0 }));
  const total = counts.reduce((a, c) => a + c.n, 0) || 1;
  return (
    <div>
      <div className={clsx("flex w-full gap-1", tall ? "h-3" : "h-2")} role="img" aria-label={`Severity mix: ${counts.map((c) => `${c.n} ${c.s.toLowerCase()}`).join(", ")}`}>
        {counts
          .filter((c) => c.n > 0)
          .map((c, i) => (
            <span key={c.s} className="flex h-full min-w-[6px]" style={{ flexGrow: c.n / total, flexBasis: 0 }}>
              <motion.span
                className="block h-full w-full rounded-full"
                style={{ background: severityColor(c.s), originX: 0 }}
                initial={reduce ? false : { scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={reduce ? spring : { ...spring, delay: 0.08 * i }}
              />
            </span>
          ))}
      </div>
      <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[color:var(--c-body)]">
        {counts.map((c) => (
          <li key={c.s} className="flex items-center gap-1.5">
            <span aria-hidden className="size-2 rounded-full" style={{ background: severityColor(c.s) }} />
            <span className="capitalize">{c.s.toLowerCase()}</span>
            <span className="font-semibold tabular-nums text-[color:var(--c-ink)]">{c.n}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ── Tile chrome ───────────────────────────────────────────────────────── */

function TileHead({ icon, title, right }: { icon: ReactNode; title: string; right?: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-[8px] bg-[var(--c-surface-2)] text-[color:var(--c-ink)]">
        {icon}
      </span>
      <span className="min-w-0 leading-tight text-[13px] font-semibold text-[color:var(--c-ink)]">{title}</span>
      <span className="ml-auto shrink-0">{right}</span>
    </div>
  );
}

function OpenHint() {
  return (
    <span aria-hidden className="grid size-6 place-items-center rounded-full text-[color:var(--c-muted)] opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
      <ArrowUpRight className="size-4" />
    </span>
  );
}

/* ═══ Posture ═════════════════════════════════════════════════════════ */

export function PostureTile() {
  const summary = useIncidentSummary();
  const m = summary.data?.metrics;
  return (
    <div className="flex h-full flex-col">
      <TileHead icon={<CircleAlert className="size-3.5" />} title="Posture" right={<OpenHint />} />
      {summary.isPending && (
        <div className="mt-6 flex flex-col gap-3">
          <Skeleton className="h-28 w-40" />
          <Skeleton className="h-2 w-full" />
        </div>
      )}
      {summary.isError && (
        <div className="mt-4">
          <ErrorNote error={summary.error} title="Incident summary unavailable" />
        </div>
      )}
      {m && (
        <>
          <div className="mt-auto pt-4">
            <p className="font-[family-name:var(--cv-font-display)] text-[112px] font-semibold leading-[0.9] tracking-[-0.04em] tabular-nums md:text-[136px]">
              <GradientText>
                <CountUp value={m.unresolved_incidents ?? 0} />
              </GradientText>
            </p>
            <p className="mt-2 text-[15px] font-medium text-[color:var(--c-ink)]">unresolved incidents</p>
            <p className="mt-0.5 text-[13px] text-[color:var(--c-body)]">
              <span className="font-semibold" style={{ color: INK_RED }}>
                {m.unresolved_critical_incidents ?? 0} critical
              </span>{" "}
              still open · {m.total_incidents ?? 0} total · {m.resolved_incidents ?? 0} resolved
            </p>
          </div>
          <div className="mt-5">
            <p className="mb-2 text-[11px] text-[color:var(--c-muted)]">Severity mix · all {m.total_incidents ?? 0} incidents</p>
            <SeverityBar metrics={m} />
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <SourceChip provenance={summary.data!.provenance} />
            <span className="truncate text-[11px] text-[color:var(--c-muted)]">SERVICE_HEALTH_V2 · CORE SQL</span>
          </div>
        </>
      )}
    </div>
  );
}

export function PostureDetail() {
  const summary = useIncidentSummary();
  const { incidents } = useOpenIncidents();
  const { ix } = useGraphIndex();
  const m = summary.data?.metrics;
  const rows = useMemo(
    () => [...(incidents.data?.incidents ?? [])].sort((a, b) => Number(b.unresolved) - Number(a.unresolved) || (SEVERITY_RANK[(a.severity ?? "").toUpperCase()] ?? 9) - (SEVERITY_RANK[(b.severity ?? "").toUpperCase()] ?? 9)),
    [incidents.data],
  );
  return (
    <div className="grid gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
      <div className="flex flex-col gap-5">
        <Panel>
          {summary.isPending && <LoadingBlock />}
          {summary.isError && <ErrorNote error={summary.error} onRetry={() => void summary.refetch()} />}
          {m && summary.data && (
            <>
              <p className="font-[family-name:var(--cv-font-display)] text-[128px] font-semibold leading-[0.9] tracking-[-0.04em] tabular-nums">
                <GradientText>
                  <CountUp value={m.unresolved_incidents ?? 0} />
                </GradientText>
              </p>
              <p className="mt-2 text-[16px] font-medium text-[color:var(--c-ink)]">unresolved incidents</p>
              <div className="mt-6">
                <SeverityBar metrics={m} tall />
              </div>
              <dl className="mt-6 grid grid-cols-2 gap-2">
                {Object.entries(m).map(([k, v]) => (
                  <div key={k} className="flex flex-col-reverse rounded-[12px] bg-[var(--c-surface-2)] px-3 py-2">
                    <dt className="text-[11px] text-[color:var(--c-muted)]">{humanize(k)}</dt>
                    <dd className="font-[family-name:var(--cv-font-display)] text-[20px] font-semibold tabular-nums text-[color:var(--c-ink)]">{v}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </Panel>
        {summary.data && (
          <Panel>
            <Eyebrow>How it&rsquo;s computed</Eyebrow>
            <p className="mt-2 text-[13px] text-[color:var(--c-body)]">{summary.data.computed_by}</p>
            <p className="mt-2 text-[12px] text-[color:var(--c-muted)]">
              Model: <Mono>{summary.data.semantic_model}</Mono>
            </p>
            <QueryIds provenance={summary.data.provenance} />
          </Panel>
        )}
      </div>
      <div className="flex flex-col gap-5">
        <Panel>
          <Eyebrow className="mb-3">Incidents · CORE.INCIDENTS</Eyebrow>
          {incidents.isPending && <LoadingBlock />}
          {incidents.isError && <ErrorNote error={incidents.error} onRetry={() => void incidents.refetch()} />}
          {incidents.data && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-[13px]">
                <thead className="text-[11px] uppercase tracking-[0.1em] text-[color:var(--c-muted)]">
                  <tr>
                    <th scope="col" className="py-2 pr-3 font-semibold">Incident</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Application</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Severity</th>
                    <th scope="col" className="py-2 pr-3 font-semibold">Status</th>
                    <th scope="col" className="py-2 font-semibold">Opened</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const node = ix?.byId.get(`Incident:${r.incident_id}`);
                    const app = r.application_id ? ix?.byId.get(`Application:${r.application_id}`) : undefined;
                    return (
                      <tr key={r.incident_id} className={clsx("border-t border-[color:var(--c-line)]", !r.unresolved && "opacity-60")}>
                        <td className="py-2.5 pr-3">
                          <Mono className="text-[color:var(--c-muted)]">{r.incident_id}</Mono>
                          {node && <span className="block font-medium text-[color:var(--c-ink)]">{attr(node, "INCIDENT_TITLE")}</span>}
                        </td>
                        <td className="py-2.5 pr-3 text-[color:var(--c-ink)]">{app?.label ?? r.application_id ?? "—"}</td>
                        <td className="py-2.5 pr-3">
                          <SeverityPill severity={r.severity} />
                        </td>
                        <td className="py-2.5 pr-3 capitalize text-[color:var(--c-body)]">{(r.status ?? "unknown").toLowerCase()}</td>
                        <td className="py-2.5 tabular-nums text-[color:var(--c-body)]">{r.opened_at ?? "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {incidents.data && <div className="mt-3"><SourceChip provenance={incidents.data.provenance} /></div>}
        </Panel>
        {summary.data && (
          <Panel>
            <Eyebrow className="mb-2">Metric definitions</Eyebrow>
            <dl className="grid gap-2 text-[12px]">
              {Object.entries(summary.data.definitions).map(([k, v]) => (
                <div key={k} className="grid gap-1 md:grid-cols-[200px_1fr]">
                  <dt className="font-medium text-[color:var(--c-ink)]">{k}</dt>
                  <dd>
                    <Mono className="break-all text-[color:var(--c-body)]">{String(v)}</Mono>
                  </dd>
                </div>
              ))}
            </dl>
          </Panel>
        )}
      </div>
    </div>
  );
}

/* ═══ Blast radius ════════════════════════════════════════════════════ */

/** Impact paths as readable chains: pill —relationship→ pill, one row per maximal path. */
function PathChain({ impact, ix, onTrace, max }: { impact: IncidentImpact; ix: GraphIndex | null; onTrace?: (id: string) => void; max?: number }) {
  const { spring, reduce } = useCanvasMotion();
  const sig = (steps: IncidentImpact["paths"][number]["steps"]) => steps.map((st) => st.edge_id).join(">");
  const seen = new Set<string>();
  const maximal = impact.paths.filter((p) => {
    const k = sig(p.steps);
    if (!p.steps.length || seen.has(k)) return false;
    seen.add(k);
    return !impact.paths.some((q) => q !== p && q.steps.length > p.steps.length && sig(q.steps).startsWith(`${k}>`));
  });
  const rows = max ? maximal.slice(0, max) : maximal;
  const refs = [impact.subject, ...impact.affected_applications, ...impact.related_resources, ...impact.owning_departments, ...impact.dependent_applications];
  const labelOf = (id: string) => ix?.byId.get(id)?.label ?? refs.find((r) => r.id === id)?.label ?? id.split(":").pop() ?? id;
  const relOf = (edgeId: string, statement: string) => ix?.edges.find((e) => e.id === edgeId)?.label ?? statement.match(/—(.+?)→/)?.[1] ?? "related to";

  const pill = (id: string) => {
    const inner = (
      <>
        <span aria-hidden className="size-1.5 rounded-full" style={{ background: id.startsWith("Incident:") ? severityColor(String(impact.facts.severity ?? "")) : classColor(id.split(":")[0]) }} />
        {labelOf(id)}
      </>
    );
    const cls = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--c-surface)] px-2.5 py-1 text-[12px] font-medium text-[color:var(--c-ink)] shadow-[0_0_0_1px_var(--c-line)]";
    return onTrace ? (
      <button type="button" onClick={() => onTrace(id)} className={clsx(cls, "hover:shadow-[0_0_0_1px_var(--c-line-strong)]", FOCUS_RING)}>
        {inner}
      </button>
    ) : (
      <span className={cls}>{inner}</span>
    );
  };

  if (rows.length === 0) return <p className="text-[12px] text-[color:var(--c-muted)]">No impact paths returned.</p>;
  return (
    <ol className="flex flex-col divide-y divide-[color:var(--c-line)]" aria-label="Impact chain">
      {rows.map((p, ri) => {
        const ids = [p.steps[0].from, ...p.steps.map((st) => st.to)];
        return (
          <motion.li
            key={sig(p.steps)}
            title={humanize(p.purpose)}
            className="flex flex-wrap items-center gap-y-1 py-1.5 first:pt-0 last:pb-0"
            initial={reduce ? false : { opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={reduce ? spring : { ...spring, delay: 0.07 * ri }}
          >
            {ids.map((id, i) => (
              <span key={`${id}-${i}`} className="flex items-center">
                {i > 0 && <RelArrow label={relOf(p.steps[i - 1].edge_id, p.steps[i - 1].statement)} forward={p.steps[i - 1].forward} />}
                {pill(id)}
              </span>
            ))}
          </motion.li>
        );
      })}
      {max && maximal.length > max && <li className="text-[11px] text-[color:var(--c-muted)]">+{maximal.length - max} more paths</li>}
    </ol>
  );
}

function RelArrow({ label, forward }: { label: string; forward: boolean }) {
  return (
    <span className="mx-1 flex flex-col items-center gap-0.5">
      <span className="whitespace-nowrap text-[10.5px] font-semibold leading-none text-[color:var(--c-muted)]">
        {label}
        {!forward && <span className="sr-only"> (reverse direction)</span>}
      </span>
      <span aria-hidden className={clsx("flex items-center", !forward && "rotate-180")}>
        <span className="h-[2px] w-9 rounded-full" style={{ background: "linear-gradient(90deg, var(--c-indigo), var(--c-magenta))" }} />
        <svg width="7" height="8" viewBox="0 0 7 8" className="-ml-px">
          <path d="M0 0 L7 4 L0 8 Z" fill="var(--c-magenta)" />
        </svg>
      </span>
    </span>
  );
}

export function BlastTile() {
  const { incidents, open } = useOpenIncidents();
  const { ix } = useGraphIndex();
  const top = open[0] ?? null;
  const impact = useInsight<IncidentImpact>(top ? "incident" : null, top ? `Incident:${top.incident_id}` : null);
  const node = top ? ix?.byId.get(`Incident:${top.incident_id}`) : undefined;
  return (
    <div className="flex h-full flex-col">
      <TileHead icon={<Layers className="size-3.5" />} title="Blast radius" right={<OpenHint />} />
      {(incidents.isPending || (top && impact.isPending)) && (
        <div className="mt-4">
          <LoadingBlock label="Tracing the most severe incident" />
        </div>
      )}
      {incidents.isError && <div className="mt-3"><ErrorNote error={incidents.error} title="Incidents unavailable" /></div>}
      {incidents.data && !top && <p className="mt-4 text-[14px] text-[color:var(--c-body)]">No unresolved incidents in the live data.</p>}
      {top && (
        <div className="mt-3 flex min-h-0 flex-1 flex-col">
          <div className="flex items-center gap-2">
            <SeverityPill severity={top.severity} />
            <Mono className="text-[color:var(--c-muted)]">{top.incident_id}</Mono>
            <span className="truncate text-[12px] text-[color:var(--c-muted)]">
              · <span className="capitalize">{(top.status ?? "").toLowerCase()}</span> · opened {top.opened_at ?? "—"}
            </span>
          </div>
          <p className="mt-1.5 line-clamp-1 text-[17px] font-semibold text-[color:var(--c-ink)]" title="Most severe open incident (longest open first on a tie)">
            {node ? displayName(node) : top.incident_id}
          </p>
          {impact.isError && <div className="mt-2"><ErrorNote error={impact.error} title="Impact unavailable" /></div>}
          {impact.data && (
            <div className="mt-auto pt-3">
              <PathChain impact={impact.data} ix={ix} max={2} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function BlastDetail({ onTrace }: { onTrace: (id: string) => void }) {
  const { incidents, open } = useOpenIncidents();
  const { ix } = useGraphIndex();
  const [chosen, setChosen] = useState<string | null>(null);
  const current: IncidentRow | null = open.find((i) => i.incident_id === chosen) ?? open[0] ?? null;
  const id = current ? `Incident:${current.incident_id}` : null;
  const impact = useInsight<IncidentImpact>(current ? "incident" : null, id);
  const { spring } = useCanvasMotion();

  return (
    <div className="flex flex-col gap-5">
      {incidents.isPending && <LoadingBlock />}
      {incidents.isError && <ErrorNote error={incidents.error} onRetry={() => void incidents.refetch()} />}
      {incidents.data && open.length === 0 && <Panel>No unresolved incidents in the live data.</Panel>}
      {open.length > 0 && (
        <div role="group" aria-label="Open incidents" className="flex flex-wrap gap-2">
          {open.map((i) => {
            const on = i.incident_id === current?.incident_id;
            const n = ix?.byId.get(`Incident:${i.incident_id}`);
            return (
              <button
                key={i.incident_id}
                type="button"
                aria-pressed={on}
                onClick={() => setChosen(i.incident_id)}
                className={clsx("relative rounded-[14px] px-3.5 py-2.5 text-left", FOCUS_RING)}
              >
                {on && (
                  <motion.span layoutId="cv-blast-pick" transition={spring} className="absolute inset-0 rounded-[14px] bg-[var(--c-surface)]" style={{ boxShadow: "0 0 0 2px var(--c-indigo), 0 8px 20px -10px var(--c-shadow-strong)" }} />
                )}
                <span className="relative flex items-center gap-2">
                  <span aria-hidden className="size-2 rounded-full" style={{ background: severityColor(i.severity) }} />
                  <Mono className="text-[color:var(--c-ink)]">{i.incident_id}</Mono>
                  <span className="text-[13px] text-[color:var(--c-body)]">{n ? attr(n, "INCIDENT_TITLE") : ""}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
      {current && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <Panel>
            <div className="flex flex-wrap items-center gap-2">
              <SeverityPill severity={current.severity} />
              <Mono className="text-[color:var(--c-muted)]">{current.incident_id}</Mono>
              <span className="text-[12px] capitalize text-[color:var(--c-muted)]">{(current.status ?? "").toLowerCase()} · opened {current.opened_at ?? "—"}</span>
              <button
                type="button"
                onClick={() => id && onTrace(id)}
                className={clsx("ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold text-[color:var(--c-surface)]", FOCUS_RING)}
                style={{ background: "linear-gradient(100deg, var(--c-indigo), color-mix(in oklab, var(--c-magenta) 80%, var(--c-ink)))" }}
              >
                Trace in ontology lens <ArrowRight className="size-3.5" aria-hidden />
              </button>
            </div>
            <h3 className="mt-2 text-[22px] font-semibold text-[color:var(--c-ink)]">{ix?.byId.get(id!) ? displayName(ix.byId.get(id!)!) : current.incident_id}</h3>
            {impact.isPending && <div className="mt-4"><LoadingBlock /></div>}
            {impact.isError && <div className="mt-4"><ErrorNote error={impact.error} onRetry={() => void impact.refetch()} /></div>}
            {impact.data && (
              <>
                <div className="mt-4">
                  <PathChain impact={impact.data} ix={ix} onTrace={onTrace} />
                </div>
                <dl className="mt-5 grid grid-cols-2 gap-2 md:grid-cols-4">
                  {[
                    ["Affected apps", impact.data.affected_applications.length],
                    ["Resources", impact.data.related_resources.length],
                    ["Departments", impact.data.owning_departments.length],
                    ["Dependent apps", impact.data.dependent_applications.length],
                  ].map(([k, v]) => (
                    <div key={k} className="flex flex-col-reverse rounded-[12px] bg-[var(--c-surface-2)] px-3 py-2">
                      <dt className="text-[11px] text-[color:var(--c-muted)]">{k}</dt>
                      <dd className="font-[family-name:var(--cv-font-display)] text-[22px] font-semibold tabular-nums text-[color:var(--c-ink)]">{v}</dd>
                    </div>
                  ))}
                </dl>
                <Eyebrow className="mb-2 mt-6">Impact paths with evidence</Eyebrow>
                <div className="rounded-[14px] p-2" style={{ background: "linear-gradient(160deg, var(--c-indigo-soft), var(--c-magenta-soft))" }}>
                  <PathList paths={impact.data.paths} onSelect={onTrace} />
                </div>
              </>
            )}
          </Panel>
          {impact.data && (
            <Panel>
              <Eyebrow>Calculation</Eyebrow>
              <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-4 text-[12px] text-[color:var(--c-body)]">
                {impact.data.calculation.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
              <p className="mt-3 text-[12px] text-[color:var(--c-muted)]">Metric: {impact.data.semantic_metric}</p>
              {(impact.data.data_gaps?.length ?? 0) > 0 && (
                <div className="mt-3 text-[12px]" style={{ color: INK_RED }}>
                  Data gaps: {impact.data.data_gaps!.join("; ")}
                </div>
              )}
              <div className="mt-4">
                <SourceChip provenance={impact.data.provenance} />
              </div>
            </Panel>
          )}
        </div>
      )}
    </div>
  );
}

/* ═══ Ontology lens preview ═══════════════════════════════════════════ */

const PREVIEW_CLASSES = ["Department", "Application", "CloudResource"];

export function OntologyTile() {
  const { graph, ix } = useGraphIndex();
  const { reduce } = useCanvasMotion();
  const cols = useMemo(() => (ix ? orderColumns(ix, PREVIEW_CLASSES) : []), [ix]);
  const { containerRef, register, m } = useAnchors(cols);
  const preview = useMemo(() => {
    if (!ix) return null;
    const colOf = new Map<string, number>();
    cols.forEach((col, ci) => col.forEach((n) => colOf.set(n.id, ci)));
    // Only adjacent-column edges, oriented left → right whatever the edge direction.
    const links = ix.edges
      .filter((e) => colOf.has(e.source) && colOf.has(e.target) && Math.abs(colOf.get(e.source)! - colOf.get(e.target)!) === 1)
      .map((e) => (colOf.get(e.source)! < colOf.get(e.target)! ? { id: e.id, from: e.source, to: e.target } : { id: e.id, from: e.target, to: e.source }));
    const incidentApps = new Set(ix.edges.filter((e) => e.property === "affects").map((e) => e.target));
    return { links, incidentApps };
  }, [ix, cols]);

  return (
    <div className="flex h-full min-w-0 flex-col">
      <TileHead icon={<GitBranch className="size-3.5" />} title="Ontology lens" right={<OpenHint />} />
      {graph.isPending && <div className="mt-4"><LoadingBlock label="Loading the live graph" /></div>}
      {graph.isError && <div className="mt-4"><ErrorNote error={graph.error} title="The live graph is unavailable" /></div>}
      {ix && preview && (
        <>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-[color:var(--c-body)]">
            {["Department", "Application", "CloudResource", "Incident"].map((c) => (
              <span key={c} className="flex items-center gap-1.5">
                <span aria-hidden className="size-2 rounded-full" style={{ background: classColor(c) }} />
                <span className="font-semibold tabular-nums text-[color:var(--c-ink)]">{ix.byClass.get(c)?.length ?? 0}</span>
                {c === "CloudResource" ? "resources" : `${c.toLowerCase()}s`}
              </span>
            ))}
            <span className="text-[color:var(--c-muted)]">· {ix.edges.length} relationships</span>
          </div>
          <div ref={containerRef} aria-hidden className="relative mt-3 grid min-h-0 flex-1 grid-cols-3 gap-x-4 sm:gap-x-7 md:gap-x-12">
            {m && (
              <svg className="pointer-events-none absolute inset-0" width={m.w} height={m.h} viewBox={`0 0 ${m.w} ${m.h}`}>
                <defs>
                  <linearGradient id="cv-preview-grad" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={m.w} y2="0">
                    <stop offset="0%" style={{ stopColor: "var(--c-indigo)" }} />
                    <stop offset="55%" style={{ stopColor: "var(--c-magenta)" }} />
                    <stop offset="100%" style={{ stopColor: "var(--c-amber)" }} />
                  </linearGradient>
                </defs>
                {preview.links.map((l, i) => {
                  const a = m.at[l.from];
                  const b = m.at[l.to];
                  if (!a || !b) return null;
                  return (
                    <motion.path
                      key={l.id}
                      d={curve(a, b)}
                      fill="none"
                      stroke="url(#cv-preview-grad)"
                      strokeOpacity={0.9}
                      strokeWidth={1.75}
                      strokeLinecap="round"
                      initial={reduce ? false : { pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={reduce ? { duration: 0 } : { duration: 0.9, delay: 0.03 * i, ease: [0.16, 1, 0.3, 1] }}
                    />
                  );
                })}
              </svg>
            )}
            {cols.map((col, ci) => (
              <div key={PREVIEW_CLASSES[ci]} className="relative flex min-w-0 flex-col justify-around gap-1.5">
                {col.map((n) => (
                  <span
                    key={n.id}
                    ref={register(n.id)}
                    className="relative flex items-start gap-1.5 rounded-[10px] border border-[color:var(--c-line)] bg-[var(--c-surface)] px-1.5 py-1 text-[10.5px] font-medium leading-tight text-[color:var(--c-ink)] sm:px-2 sm:text-[11.5px] shadow-[0_1px_2px_var(--c-shadow)]"
                  >
                    <span className="mt-[3px] size-[7px] shrink-0 rounded-full" style={{ background: classColor(n.class_name) }} />
                    <span className="min-w-0 break-words">{n.label}</span>
                    {preview.incidentApps.has(n.id) && (
                      <span className="absolute -right-1 -top-1 size-2.5 rounded-full" style={{ background: "var(--c-red)", boxShadow: "0 0 0 2px var(--c-surface)" }} />
                    )}
                  </span>
                ))}
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <SourceChip provenance={graph.data!.provenance} compact />
            <span className="text-[11px] text-[color:var(--c-muted)]">Department → Application → Cloud resource · red dot: incident</span>
          </div>
        </>
      )}
    </div>
  );
}

/* ═══ Governed metrics ════════════════════════════════════════════════ */

export function GovernedTile() {
  const { summary, native, live } = useNative();
  const keys = native.data ? Object.keys(native.data.metrics) : [];
  const agree = native.data ? keys.filter((k) => native.data!.reconciliation.core_metrics[k] === native.data!.metrics[k]).length : 0;
  return (
    <div className="flex h-full flex-col">
      <TileHead icon={<ShieldCheck className="size-3.5" />} title="Governed metrics" right={<OpenHint />} />
      {summary.isPending && <div className="mt-3"><LoadingBlock /></div>}
      {summary.isError && <div className="mt-3"><ErrorNote error={summary.error} title="Summary unavailable" /></div>}
      {summary.data && !live && <p className="mt-3 text-[13px] text-[color:var(--c-body)]">Running on fixture data, so the native Snowflake semantic view is not queried. No agreement check to show.</p>}
      {live && native.isPending && <div className="mt-3"><LoadingBlock label="Querying the native semantic view" /></div>}
      {native.isError && <div className="mt-3"><ErrorNote error={native.error} title="Native semantic view unavailable" /></div>}
      {native.data && (
        <div className="mt-auto">
          <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
            <p className="font-[family-name:var(--cv-font-display)] text-[40px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-[color:var(--c-ink)]">
              {agree}
              <span className="text-[color:var(--c-faint)]">/{keys.length}</span>
            </p>
            <span
              className="mb-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold"
              style={native.data.reconciliation.equal ? { color: INK_GREEN, background: "color-mix(in oklab, var(--c-green) 12%, var(--c-surface))" } : { color: INK_RED, background: "color-mix(in oklab, var(--c-red) 10%, var(--c-surface))" }}
            >
              {native.data.reconciliation.equal ? <Check className="size-3.5" aria-hidden /> : <CircleAlert className="size-3.5" aria-hidden />}
              {native.data.reconciliation.equal ? "agree" : "differ"}
            </span>
          </div>
          <p className="mt-1.5 text-[12px] leading-snug text-[color:var(--c-body)]">
            metrics equal: native view <Mono className="text-[11px] text-[color:var(--c-ink)]">{native.data.semantic_view.split(".").pop()}</Mono> vs CORE SQL
          </p>
          <Mono className="mt-2 block break-all text-[10.5px] leading-snug text-[color:var(--c-muted)]" title={`Native query ID: ${native.data.query_id ?? "none"}`}>
            {native.data.query_id ?? "no query ID"}
          </Mono>
        </div>
      )}
    </div>
  );
}

export function GovernedDetail() {
  const { summary, native, live } = useNative();
  return (
    <div className="flex flex-col gap-5">
      {summary.isPending && <LoadingBlock />}
      {summary.isError && <ErrorNote error={summary.error} onRetry={() => void summary.refetch()} />}
      {summary.data && !live && (
        <Panel>
          <p className="text-[14px] text-[color:var(--c-body)]">
            The summary is computed on fixture data, so the native <Mono>SERVICE_HEALTH_V2</Mono> semantic view isn&rsquo;t queried and no reconciliation exists.
          </p>
          <div className="mt-3"><SourceChip provenance={summary.data.provenance} /></div>
        </Panel>
      )}
      {native.isPending && live && <LoadingBlock label="Querying the native semantic view" />}
      {native.isError && <ErrorNote error={native.error} onRetry={() => void native.refetch()} />}
      {native.data && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
          <Panel>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <Eyebrow>Native semantic view vs CORE SQL</Eyebrow>
              <span className="ml-auto"><SourceChip provenance={native.data.provenance} /></span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-left text-[13px]">
                <thead className="text-[11px] uppercase tracking-[0.1em] text-[color:var(--c-muted)]">
                  <tr>
                    <th scope="col" className="py-2 pr-3 font-semibold">Metric</th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">Native view</th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">CORE SQL</th>
                    <th scope="col" className="py-2 text-right font-semibold">Match</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(native.data.metrics).map(([k, v]) => {
                    const core = native.data!.reconciliation.core_metrics[k];
                    const ok = core === v;
                    return (
                      <tr key={k} className="border-t border-[color:var(--c-line)]">
                        <th scope="row" className="py-2.5 pr-3 font-medium text-[color:var(--c-ink)]">{humanize(k)}</th>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-[color:var(--c-ink)]">{v}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-[color:var(--c-ink)]">{core ?? "—"}</td>
                        <td className="py-2.5 text-right">
                          <span className="inline-flex items-center gap-1 text-[12px] font-semibold" style={{ color: ok ? INK_GREEN : INK_RED }}>
                            {ok ? <Check className="size-3.5" aria-hidden /> : <CircleAlert className="size-3.5" aria-hidden />}
                            {ok ? "equal" : "differs"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel>
            <Eyebrow>Statement</Eyebrow>
            <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words rounded-[12px] bg-[var(--c-surface-2)] p-3 font-[family-name:var(--cv-font-mono)] text-[11.5px] leading-relaxed text-[color:var(--c-ink)]">
              {native.data.statement}
            </pre>
            <dl className="mt-4 grid gap-2 text-[12px]">
              <div>
                <dt className="text-[color:var(--c-muted)]">Semantic view</dt>
                <dd><Mono className="text-[color:var(--c-ink)]">{native.data.semantic_view}</Mono></dd>
              </div>
              <div>
                <dt className="text-[color:var(--c-muted)]">Native query ID</dt>
                <dd><Mono className="break-all text-[color:var(--c-ink)]">{native.data.query_id ?? "—"}</Mono></dd>
              </div>
              <div>
                <dt className="text-[color:var(--c-muted)]">CORE query ID</dt>
                <dd><Mono className="break-all text-[color:var(--c-ink)]">{native.data.reconciliation.core_query_id ?? "—"}</Mono></dd>
              </div>
            </dl>
          </Panel>
        </div>
      )}
    </div>
  );
}

/* ═══ Model health ════════════════════════════════════════════════════ */

const ORIGIN_LABEL: Record<string, string> = { git: "Git", capture: "Snowflake capture", snowflake_registry: "Registry" };

export function ModelsTile() {
  const lib = useModelLibrary();
  const views = useSemanticViews();
  const entries = lib.data?.models ?? [];
  const pass = entries.filter((e) => e.validation?.status === "pass").length;
  const origins = entries.reduce<Record<string, number>>((acc, e) => ({ ...acc, [e.origin]: (acc[e.origin] ?? 0) + 1 }), {});
  return (
    <div className="flex h-full flex-col">
      <TileHead icon={<Database className="size-3.5" />} title="Model health" right={<OpenHint />} />
      {lib.isPending && <div className="mt-3"><LoadingBlock /></div>}
      {lib.isError && <div className="mt-3"><ErrorNote error={lib.error} title="Model library unavailable" /></div>}
      {lib.data && (
        <div className="mt-auto">
          <p className="font-[family-name:var(--cv-font-display)] text-[40px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-[color:var(--c-ink)]">
            {pass}
            <span className="text-[color:var(--c-faint)]">/{entries.length}</span>
          </p>
          <p className="mt-1 text-[12px] text-[color:var(--c-body)]">Ossie model entries pass validation</p>
          <div className="mt-2 flex h-1.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>
            {entries.map((e) => (
              <span key={e.id} className="h-full flex-1" style={{ background: e.validation?.status === "pass" ? "var(--c-green)" : e.validation ? "var(--c-red)" : "var(--c-line-strong)" }} />
            ))}
          </div>
          <p className="mt-2 text-[11px] leading-snug text-[color:var(--c-muted)]">
            {Object.entries(origins)
              .map(([o, n]) => `${n} ${ORIGIN_LABEL[o] ?? o}`)
              .join(" · ")}
            {views.data && ` · ${views.data.views.length} semantic views`}
          </p>
        </div>
      )}
    </div>
  );
}

export function ModelsDetail() {
  const lib = useModelLibrary();
  const views = useSemanticViews();
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
      <Panel>
        <div className="mb-3 flex items-center gap-2">
          <Eyebrow>Apache Ossie model library</Eyebrow>
          {lib.data && <span className="ml-auto text-[12px] text-[color:var(--c-muted)]">Registry: {lib.data.registry_status}</span>}
        </div>
        {lib.isPending && <LoadingBlock />}
        {lib.isError && <ErrorNote error={lib.error} onRetry={() => void lib.refetch()} />}
        {lib.data && (
          <ul className="flex flex-col gap-2">
            {lib.data.models.map((e) => {
              const ok = e.validation?.status === "pass";
              return (
                <li key={e.id} className="rounded-[14px] border border-[color:var(--c-line)] p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[14px] font-semibold text-[color:var(--c-ink)]">{e.models.map((x) => x.name).join(", ") || e.location}</span>
                    <span className="rounded-full bg-[var(--c-surface-2)] px-2 py-0.5 text-[11px] text-[color:var(--c-body)]">{ORIGIN_LABEL[e.origin] ?? e.origin}</span>
                    {e.revision && <Mono className="text-[color:var(--c-muted)]">{e.revision}</Mono>}
                    <span className="ml-auto inline-flex items-center gap-1 text-[12px] font-semibold" style={{ color: ok ? INK_GREEN : e.validation ? INK_RED : "var(--c-muted)" }}>
                      {ok ? <Check className="size-3.5" aria-hidden /> : <CircleAlert className="size-3.5" aria-hidden />}
                      {e.validation ? `${e.validation.status} · ${e.validation.error_count} errors · ${e.validation.warning_count} warnings` : "not validated"}
                    </span>
                  </div>
                  <Mono className="mt-1 block truncate text-[11px] text-[color:var(--c-muted)]">{e.location}</Mono>
                  {e.models.map((x) => (
                    <p key={x.name ?? "model"} className="mt-1.5 text-[12px] text-[color:var(--c-body)]">
                      {x.datasets} datasets · {x.fields} fields · {x.relationships} relationships · {x.metrics} metrics · {x.dialects.join(", ")} · Ossie {e.ossie_version ?? "?"} ·{" "}
                      <Mono title={e.sha256}>sha {e.sha256.slice(0, 10)}</Mono>
                    </p>
                  ))}
                </li>
              );
            })}
          </ul>
        )}
        {lib.data?.notes.map((n) => (
          <p key={n} className="mt-2 text-[12px] text-[color:var(--c-muted)]">{n}</p>
        ))}
      </Panel>
      <Panel>
        <div className="mb-3 flex items-center gap-2">
          <Eyebrow>Snowflake semantic views</Eyebrow>
          {views.data && <span className="ml-auto"><SourceChip provenance={views.data.provenance} compact /></span>}
        </div>
        {views.isPending && <LoadingBlock />}
        {views.isError && <ErrorNote error={views.error} onRetry={() => void views.refetch()} />}
        {views.data && (
          <ul className="flex flex-col divide-y divide-[color:var(--c-line)]">
            {views.data.views.map((v) => (
              <li key={`${v.schema_name}.${v.name}`} className="py-2">
                <div className="flex items-center gap-2">
                  <Mono className="text-[color:var(--c-ink)]">
                    {v.schema_name}.{v.name}
                  </Mono>
                  {v.protected && <span className="rounded-full bg-[var(--c-indigo-soft)] px-2 py-0.5 text-[10px] font-semibold uppercase text-[color:var(--c-indigo)]">protected</span>}
                </div>
                {v.comment && <p className="mt-0.5 text-[12px] text-[color:var(--c-body)]">{v.comment}</p>}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

/* ═══ Data source ═════════════════════════════════════════════════════ */

export function SourceTile() {
  const summary = useIncidentSummary();
  const p = summary.data?.provenance;
  return (
    <div className="flex h-full flex-col">
      <TileHead icon={<Database className="size-3.5" />} title="Data source" right={<OpenHint />} />
      {summary.isPending && <div className="mt-3"><LoadingBlock /></div>}
      {summary.isError && <div className="mt-3"><ErrorNote error={summary.error} title="Data source unreachable" /></div>}
      {p && (
        <div className="mt-auto">
          <p className="font-[family-name:var(--cv-font-display)] text-[26px] font-semibold tracking-[-0.02em] text-[color:var(--c-ink)]">{p.source === "snowflake" ? "Live · Snowflake" : "Fixture data"}</p>
          <p className="mt-0.5 text-[12px] text-[color:var(--c-muted)]">
            Read-only · generated {formatTime(p.generated_at)} · {p.objects.length} object{p.objects.length === 1 ? "" : "s"}
          </p>
          <Mono className="mt-2 block break-all text-[11px] leading-snug text-[color:var(--c-body)]" title={`Summary query ID: ${(p.query_ids ?? [])[0] ?? "none"}`}>
            {(p.query_ids ?? [])[0] ?? "no query ID reported"}
          </Mono>
        </div>
      )}
    </div>
  );
}

export function SourceDetail() {
  const { summary, native } = useNative();
  const { graph } = useGraphIndex();
  const incidents = useIncidents();
  const views = useSemanticViews();
  const rows: { name: string; endpoint: string; q: { data?: { provenance: Provenance }; isPending: boolean; isError: boolean; error: unknown } ; skipped?: string }[] = [
    { name: "Incident summary", endpoint: "/api/v1/incidents/summary", q: summary },
    { name: "Native semantic view", endpoint: "/api/v1/incidents/summary/native", q: native, skipped: summary.data && summary.data.provenance.source !== "snowflake" ? "Not queried on fixture data" : undefined },
    { name: "Incidents", endpoint: "/api/v1/incidents", q: incidents },
    { name: "Ontology graph", endpoint: "/api/v1/graph?limit=500", q: graph },
    { name: "Semantic views", endpoint: "/api/v1/semantic/views", q: views },
  ];
  return (
    <div className="flex flex-col gap-3">
      {rows.map((r) => {
        const p = r.q.data?.provenance;
        return (
          <Panel key={r.name}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[15px] font-semibold text-[color:var(--c-ink)]">{r.name}</span>
              <Mono className="text-[color:var(--c-muted)]">{r.endpoint}</Mono>
              <span className="ml-auto">{p ? <SourceChip provenance={p} /> : r.skipped ? <span className="text-[12px] text-[color:var(--c-muted)]">{r.skipped}</span> : null}</span>
            </div>
            {r.q.isPending && !r.skipped && <div className="mt-2"><Skeleton className="h-3 w-1/2" /></div>}
            {r.q.isError && <div className="mt-2"><ErrorNote error={r.q.error} /></div>}
            {p && (
              <dl className="mt-3 grid gap-3 text-[12px] md:grid-cols-3">
                <div>
                  <dt className="text-[color:var(--c-muted)]">Objects read</dt>
                  <dd className="mt-0.5 flex flex-col">{p.objects.map((o) => <Mono key={o} className="break-all text-[color:var(--c-ink)]">{o}</Mono>)}</dd>
                </div>
                <div>
                  <dt className="text-[color:var(--c-muted)]">Query IDs</dt>
                  <dd className="mt-0.5 flex flex-col">
                    {(p.query_ids ?? []).length ? p.query_ids!.map((q) => <Mono key={q} className="break-all text-[color:var(--c-ink)]">{q}</Mono>) : <span className="text-[color:var(--c-body)]">None reported by this endpoint</span>}
                  </dd>
                </div>
                <div>
                  <dt className="text-[color:var(--c-muted)]">Generated · truncated</dt>
                  <dd className="mt-0.5 text-[color:var(--c-ink)]">
                    {formatTime(p.generated_at)} · {p.truncated ? "yes" : "no"}
                  </dd>
                  {(p.notes ?? []).map((n) => <dd key={n} className="mt-1 text-[color:var(--c-body)]">{n}</dd>)}
                </div>
              </dl>
            )}
          </Panel>
        );
      })}
    </div>
  );
}

function QueryIds({ provenance }: { provenance: Provenance }) {
  const ids = provenance.query_ids ?? [];
  return (
    <div className="mt-3 flex flex-col gap-1">
      <SourceChip provenance={provenance} />
      {ids.length ? (
        ids.map((q) => (
          <Mono key={q} className="break-all text-[11px] text-[color:var(--c-body)]" title="Snowflake query ID">
            {q}
          </Mono>
        ))
      ) : (
        <span className="text-[12px] text-[color:var(--c-muted)]">No query ID reported</span>
      )}
    </div>
  );
}

/* ── Panel ─────────────────────────────────────────────────────────────── */

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={clsx("rounded-[20px] border border-[color:var(--c-line)] bg-[var(--c-surface)] p-5", className)}>{children}</div>;
}
