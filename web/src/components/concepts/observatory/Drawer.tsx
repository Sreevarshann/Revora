"use client";

import clsx from "clsx";
import {
  ArrowUpRight,
  Check,
  GitBranch,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import type { ReactNode } from "react";

import {
  insightKind,
  useEntity,
  useIncidents,
  useInsight,
  useModelLibrary,
  useSemanticViews,
} from "@/lib/api/hooks";
import type {
  ApplicationHealth,
  DepartmentExposure,
  EntityRef,
  IncidentImpact,
  IncidentSummary,
  NativeMetrics,
  NodeOut,
} from "@/lib/api/types";

import { Kicker, Mono, ProvenanceMark } from "./Chrome";
import {
  SEVERITY_COLOR,
  isUnresolved,
  nodeColor,
  severityOf,
  toneOf,
} from "./model";

const errText = (e: unknown) =>
  e instanceof Error ? e.message : "The request failed.";

export function Loading({ label }: { label: string }) {
  return (
    <div
      className="flex items-center gap-3 py-6 text-[13px] text-[color:var(--o-muted)]"
      role="status"
    >
      <span className="relative flex size-2.5">
        <span className="absolute inset-0 animate-ping rounded-full bg-[var(--o-cyan)] opacity-60 motion-reduce:animate-none" />
        <span className="relative size-2.5 rounded-full bg-[var(--o-cyan)]" />
      </span>
      {label}
    </div>
  );
}

export function Failure({ title, error }: { title: string; error: unknown }) {
  return (
    <div
      role="alert"
      className="rounded-[12px] border p-3 text-[12.5px]"
      style={{
        borderColor: "color-mix(in oklab, var(--o-rose) 35%, transparent)",
        background: "color-mix(in oklab, var(--o-rose) 7%, transparent)",
      }}
    >
      <p className="font-medium text-[color:var(--o-rose)]">{title}</p>
      <p className="mt-1 text-[color:var(--o-body)]">{errText(error)}</p>
    </div>
  );
}

const Title = ({ children, id }: { children: ReactNode; id?: string }) => (
  <h2
    id={id}
    className="text-[30px] leading-[1.05] text-[color:var(--o-ink)] font-(family-name:--font-o-display)"
  >
    {children}
  </h2>
);

const Section = ({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) => (
  <section className="mt-6">
    <Kicker className="mb-2.5">{label}</Kicker>
    {children}
  </section>
);

function EntityChip({
  e,
  onSelect,
}: {
  e: EntityRef | NodeOut;
  onSelect: (id: string) => void;
}) {
  const color = "attributes" in e ? nodeColor(e) : toneOf(e.class_name).color;
  return (
    <button
      type="button"
      onClick={() => onSelect(e.id)}
      className="inline-flex items-center gap-2 rounded-full border border-[color:var(--o-line)] px-2.5 py-1 text-[12px] text-[color:var(--o-ink)] outline-none transition-colors hover:border-[color:var(--o-line-strong)] focus-visible:ring-2 focus-visible:ring-[color:var(--o-cyan)]"
    >
      <span
        className="size-1.5 rounded-full"
        style={{ background: color, boxShadow: `0 0 6px ${color}` }}
        aria-hidden="true"
      />
      {e.label}
    </button>
  );
}

const Chips = ({
  items,
  onSelect,
  empty,
}: {
  items: (EntityRef | NodeOut)[];
  onSelect: (id: string) => void;
  empty: string;
}) =>
  items.length ? (
    <div className="flex flex-wrap gap-1.5">
      {items.map((e) => (
        <EntityChip key={e.id} e={e} onSelect={onSelect} />
      ))}
    </div>
  ) : (
    <p className="text-[12.5px] text-[color:var(--o-faint)]">{empty}</p>
  );

function Stat({
  value,
  label,
  color,
}: {
  value: ReactNode;
  label: string;
  color?: string;
}) {
  return (
    <div className="rounded-[12px] border border-[color:var(--o-line)] px-3 py-2.5">
      <div
        className="text-[26px] leading-none text-[color:var(--o-ink)] font-(family-name:--font-o-display)"
        style={color ? { color } : undefined}
      >
        {value}
      </div>
      <div className="mt-1.5 text-[11px] text-[color:var(--o-muted)]">
        {label}
      </div>
    </div>
  );
}

/* ───────────────────────── chapter briefs (nothing selected) ───────────────────────── */

export function PostureBrief({
  summary,
  nodes,
  onSelect,
}: {
  summary?: IncidentSummary;
  nodes: NodeOut[];
  onSelect: (id: string) => void;
}) {
  const incidents = useIncidents();
  const m = summary?.metrics;
  const levels = ["critical", "high", "medium", "low"] as const;
  const max = m
    ? Math.max(1, ...levels.map((l) => m[`${l}_incidents`] ?? 0))
    : 1;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return (
    <div>
      <Kicker>Chapter 01 · Posture</Kicker>
      <Title>The estate, tonight</Title>
      <p className="mt-3 text-[13.5px] leading-relaxed text-[color:var(--o-body)]">
        Every point is a live entity from the IT-operations ontology. Open
        incidents pulse; critical ones pulse faster, in rose. Select any point,
        or step to the next chapter to follow a critical incident through the
        estate.
      </p>
      {m && (
        <Section label="Incidents by severity · all statuses">
          <ul className="space-y-2">
            {levels.map((l) => {
              const v = m[`${l}_incidents`] ?? 0;
              const color = SEVERITY_COLOR[l.toUpperCase()];
              return (
                <li
                  key={l}
                  className="grid grid-cols-[64px_1fr_24px] items-center gap-3"
                >
                  <span className="text-[12px] capitalize text-[color:var(--o-body)]">
                    {l}
                  </span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-[color:color-mix(in_oklab,var(--o-ink)_6%,transparent)]">
                    <motion.span
                      className="block h-full rounded-full"
                      style={{
                        background: color,
                        boxShadow: `0 0 10px ${color}`,
                      }}
                      initial={{ width: 0 }}
                      animate={{ width: `${(v / max) * 100}%` }}
                      transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </span>
                  <Mono className="text-right text-[color:var(--o-ink)]">
                    {v}
                  </Mono>
                </li>
              );
            })}
          </ul>
        </Section>
      )}
      <Section label="Open incidents">
        {incidents.isPending && <Loading label="Reading CORE.INCIDENTS…" />}
        {incidents.isError && (
          <Failure title="Incident list unavailable" error={incidents.error} />
        )}
        {incidents.data && (
          <ul className="space-y-1">
            {incidents.data.incidents
              .filter((i) => i.unresolved)
              .map((i) => {
                const node = byId.get(`Incident:${i.incident_id}`);
                const color =
                  SEVERITY_COLOR[(i.severity ?? "").toUpperCase()] ??
                  "var(--o-muted)";
                const title =
                  typeof node?.attributes?.INCIDENT_TITLE === "string"
                    ? node.attributes.INCIDENT_TITLE
                    : null;
                return (
                  <li key={i.incident_id}>
                    <button
                      type="button"
                      onClick={() => onSelect(`Incident:${i.incident_id}`)}
                      className="flex w-full items-center gap-3 rounded-[10px] px-2 py-2 text-left outline-none hover:bg-[color:color-mix(in_oklab,var(--o-ink)_5%,transparent)] focus-visible:ring-2 focus-visible:ring-[color:var(--o-cyan)]"
                    >
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{
                          background: color,
                          boxShadow: `0 0 8px ${color}`,
                        }}
                        aria-hidden="true"
                      />
                      <Mono className="text-[color:var(--o-ink)]">
                        {i.incident_id}
                      </Mono>
                      <span className="min-w-0 flex-1 truncate text-[12.5px] text-[color:var(--o-body)]">
                        {title ?? i.status}
                      </span>
                      <span
                        className="text-[10.5px] uppercase tracking-[0.12em]"
                        style={{ color }}
                      >
                        {i.severity}
                      </span>
                    </button>
                  </li>
                );
              })}
          </ul>
        )}
      </Section>
      <div className="mt-6">
        <ProvenanceMark provenance={incidents.data?.provenance} />
      </div>
    </div>
  );
}

export function BlastBrief({ hasTarget }: { hasTarget: boolean | null }) {
  return (
    <div>
      <Kicker>Chapter 02 · Blast radius</Kicker>
      <Title>Following the light</Title>
      {hasTarget === null && (
        <Loading label="Finding the oldest open critical incident…" />
      )}
      {hasTarget === false && (
        <p className="mt-3 text-[13.5px] text-[color:var(--o-body)]">
          There is no unresolved critical incident in the live data, so there is
          nothing to trace. Select any incident on the graph to trace its
          impact.
        </p>
      )}
    </div>
  );
}

export function MetricsBrief({
  summary,
  native,
  nativeEnabled,
}: {
  summary?: IncidentSummary;
  native: {
    data?: NativeMetrics;
    isPending: boolean;
    isError: boolean;
    error: unknown;
  };
  nativeEnabled: boolean;
}) {
  const keys = summary ? Object.keys(summary.metrics) : [];
  const n = native.data;
  return (
    <div>
      <Kicker>Chapter 03 · Governed metrics</Kicker>
      <Title>
        One definition,{" "}
        <em className="text-[color:var(--o-cyan)]">two engines</em>
      </Title>
      <p className="mt-3 text-[13.5px] leading-relaxed text-[color:var(--o-body)]">
        The headline numbers come from the{" "}
        {summary?.semantic_model ?? "governed semantic model"}. Revora computes
        them on CORE and asks the Snowflake semantic view for the same metrics,
        then reconciles the two.
      </p>
      {!nativeEnabled && summary && (
        <p className="mt-3 rounded-[10px] border border-[color:var(--o-line)] p-3 text-[12.5px] text-[color:var(--o-amber)]">
          The summary is fixture-sourced, so the native Snowflake semantic view
          was not queried.
        </p>
      )}
      {nativeEnabled && native.isPending && (
        <Loading label="Querying the semantic view…" />
      )}
      {nativeEnabled && native.isError && (
        <Failure
          title="Native semantic view unavailable"
          error={native.error}
        />
      )}
      {summary && (
        <Section label={n ? `${n.semantic_view} vs CORE SQL` : "CORE SQL"}>
          {n && (
            <p
              className="mb-3 inline-flex items-center gap-1.5 text-[12px]"
              style={{
                color: n.reconciliation.equal
                  ? "var(--o-mint)"
                  : "var(--o-rose)",
              }}
            >
              {n.reconciliation.equal ? (
                <Check className="size-3.5" aria-hidden="true" />
              ) : (
                <X className="size-3.5" aria-hidden="true" />
              )}
              {n.reconciliation.equal
                ? "Reconciled: every metric matches"
                : `${Object.keys(n.reconciliation.differences ?? {}).length} metric(s) differ`}
            </p>
          )}
          <table className="w-full text-[12.5px]">
            <caption className="sr-only">
              Governed incident metrics by engine
            </caption>
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-[0.14em] text-[color:var(--o-faint)]">
                <th scope="col" className="pb-1.5 font-medium">
                  Metric
                </th>
                <th scope="col" className="pb-1.5 text-right font-medium">
                  Semantic view
                </th>
                <th scope="col" className="pb-1.5 text-right font-medium">
                  CORE
                </th>
              </tr>
            </thead>
            <tbody>
              {keys.map((k) => (
                <tr key={k} className="border-t border-[color:var(--o-line)]">
                  <th scope="row" className="py-1.5 text-left font-normal">
                    <Mono className="text-[color:var(--o-body)]">{k}</Mono>
                  </th>
                  <td className="py-1.5 text-right">
                    <Mono className="text-[color:var(--o-ink)]">
                      {n ? (n.metrics[k] ?? "—") : "—"}
                    </Mono>
                  </td>
                  <td className="py-1.5 text-right">
                    <Mono className="text-[color:var(--o-ink)]">
                      {summary.metrics[k]}
                    </Mono>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}
      {n && (
        <Section label="Statement sent to Snowflake">
          <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-[10px] border border-[color:var(--o-line)] bg-[color:color-mix(in_oklab,var(--o-bg)_60%,transparent)] p-3 font-(family-name:--font-o-mono) text-[10.5px] leading-relaxed text-[color:var(--o-body)]">
            {n.statement}
          </pre>
        </Section>
      )}
      <div className="mt-6">
        <ProvenanceMark provenance={n?.provenance ?? summary?.provenance} />
      </div>
    </div>
  );
}

const ORIGIN_LABEL: Record<string, string> = {
  git: "Git source",
  capture: "Snowflake export",
  snowflake_registry: "Registry",
};

export function LineageBrief() {
  const lib = useModelLibrary();
  const views = useSemanticViews();
  const groups = new Map<
    string,
    {
      origin: string;
      location: string;
      sha: string;
      status?: string;
      version: string | null;
    }[]
  >();
  for (const entry of lib.data?.models ?? []) {
    for (const m of entry.models) {
      const name = m.name ?? entry.location;
      const list = groups.get(name) ?? [];
      list.push({
        origin: entry.origin,
        location: entry.location,
        sha: entry.sha256,
        status: entry.validation?.status,
        version: entry.ossie_version,
      });
      groups.set(name, list);
    }
  }
  return (
    <div>
      <Kicker>Chapter 04 · Model lineage</Kicker>
      <Title>Where the definition lives</Title>
      <p className="mt-3 text-[13.5px] leading-relaxed text-[color:var(--o-body)]">
        Each governed model is a portable Apache Ossie file, traced from Git
        through the Snowflake export to the registry. The highlighted points are
        the entities its dataset reads.
      </p>
      <Section label="Ossie models · by origin">
        {lib.isPending && <Loading label="Reading the model library…" />}
        {lib.isError && (
          <Failure title="Model library unavailable" error={lib.error} />
        )}
        <div className="space-y-4">
          {[...groups.entries()].map(([name, list]) => (
            <div key={name}>
              <p className="flex items-center gap-2 text-[13px] font-medium text-[color:var(--o-ink)]">
                <GitBranch
                  className="size-3.5 text-[color:var(--o-violet)]"
                  aria-hidden="true"
                />
                <Mono className="text-[12px]">{name}</Mono>
              </p>
              <ol className="ml-[6px] mt-2 border-l border-[color:var(--o-line-strong)] pl-4">
                {list.map((x) => (
                  <li
                    key={`${x.origin}:${x.location}`}
                    className="relative pb-2.5 last:pb-0"
                  >
                    <span
                      className="absolute -left-[20.5px] top-1.5 size-2 rounded-full bg-[var(--o-violet)]"
                      style={{ boxShadow: "0 0 8px var(--o-glow-violet)" }}
                      aria-hidden="true"
                    />
                    <span className="flex items-center gap-2 text-[12px] text-[color:var(--o-body)]">
                      {ORIGIN_LABEL[x.origin] ?? x.origin}
                      {x.status && (
                        <span
                          className="text-[10px] uppercase tracking-[0.12em]"
                          style={{
                            color:
                              x.status === "pass"
                                ? "var(--o-mint)"
                                : "var(--o-amber)",
                          }}
                        >
                          {x.status}
                        </span>
                      )}
                    </span>
                    <Mono
                      className="block truncate text-[color:var(--o-muted)]"
                      title={x.location}
                    >
                      {x.location}
                    </Mono>
                    <Mono className="text-[color:var(--o-faint)]">
                      sha {x.sha.slice(0, 10)}
                      {x.version ? ` · ossie ${x.version}` : ""}
                    </Mono>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
        {lib.data && lib.data.registry_status !== "ok" && (
          <p className="mt-2 text-[12px] text-[color:var(--o-amber)]">
            Registry: {lib.data.registry_status}
          </p>
        )}
      </Section>
      <Section label="Snowflake semantic views">
        {views.isPending && <Loading label="SHOW SEMANTIC VIEWS…" />}
        {views.isError && (
          <Failure title="Semantic views unavailable" error={views.error} />
        )}
        <ul className="space-y-1">
          {views.data?.views.map((v) => (
            <li
              key={`${v.schema_name}.${v.name}`}
              className="flex items-center gap-2"
            >
              {v.protected ? (
                <ShieldCheck
                  className="size-3.5 shrink-0 text-[color:var(--o-mint)]"
                  aria-label="Protected"
                />
              ) : (
                <span className="size-3.5 shrink-0" aria-hidden="true" />
              )}
              <Mono className="truncate text-[color:var(--o-body)]">
                {v.schema_name}.
                <span className="text-[color:var(--o-ink)]">{v.name}</span>
              </Mono>
            </li>
          ))}
        </ul>
        {views.data && (
          <div className="mt-4">
            <ProvenanceMark provenance={views.data.provenance} />
          </div>
        )}
      </Section>
      <Link
        href="/studio"
        className="mt-6 inline-flex items-center gap-1 text-[12.5px] text-[color:var(--o-cyan)] outline-none hover:underline focus-visible:ring-2 focus-visible:ring-[color:var(--o-cyan)]"
      >
        Open the model studio{" "}
        <ArrowUpRight className="size-3.5" aria-hidden="true" />
      </Link>
    </div>
  );
}

/* ───────────────────────── entity detail (something selected) ───────────────────────── */

const HIDDEN_ATTRS = new Set(["INCIDENT_TITLE"]);

export function EntityDetail({
  node,
  onSelect,
  onClose,
  onReplay,
}: {
  node: NodeOut;
  onSelect: (id: string) => void;
  onClose: () => void;
  onReplay: () => void;
}) {
  const entity = useEntity(node.id);
  const kind = insightKind(node.class_name);
  const insight = useInsight<
    IncidentImpact | ApplicationHealth | DepartmentExposure
  >(kind, node.id);
  const tone = toneOf(node.class_name);
  const color = nodeColor(node);
  const sev = severityOf(node);
  const title =
    typeof node.attributes.INCIDENT_TITLE === "string"
      ? node.attributes.INCIDENT_TITLE
      : null;
  const attrs = Object.entries(node.attributes).filter(
    ([k, v]) => !HIDDEN_ATTRS.has(k) && v !== null && v !== "",
  );

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <span
          className="inline-flex items-center gap-2 text-[10.5px] font-medium uppercase tracking-[0.2em]"
          style={{ color }}
        >
          <span
            className="size-2 rounded-full"
            style={{ background: color, boxShadow: `0 0 10px ${color}` }}
            aria-hidden="true"
          />
          {tone.label}
          {sev && ` · ${sev}`}
          {node.class_name === "Incident" &&
            !isUnresolved(node) &&
            " · resolved"}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close entity detail"
          className="-mr-1 -mt-1 rounded-full p-1.5 text-[color:var(--o-muted)] outline-none hover:text-[color:var(--o-ink)] focus-visible:ring-2 focus-visible:ring-[color:var(--o-cyan)]"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <h2 className="mt-2 text-[32px] leading-[1.02] text-[color:var(--o-ink)] font-(family-name:--font-o-display)">
        {title ?? node.label}
      </h2>
      <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        <Mono className="text-[color:var(--o-muted)]">{node.id}</Mono>
        <Mono className="text-[color:var(--o-faint)]">
          {node.ancestors.join(" › ")}
        </Mono>
      </p>

      {kind && (
        <Section
          label={
            kind === "incident"
              ? "Blast radius"
              : kind === "application"
                ? "Application health"
                : "Department exposure"
          }
        >
          {insight.isPending && <Loading label="Tracing the impact paths…" />}
          {insight.isError && (
            <Failure title="Insight unavailable" error={insight.error} />
          )}
          {insight.data && kind === "incident" && (
            <ImpactView
              d={insight.data as IncidentImpact}
              onSelect={onSelect}
              onReplay={onReplay}
            />
          )}
          {insight.data && kind === "application" && (
            <HealthView
              d={insight.data as ApplicationHealth}
              onSelect={onSelect}
            />
          )}
          {insight.data && kind === "department" && (
            <ExposureView
              d={insight.data as DepartmentExposure}
              onSelect={onSelect}
            />
          )}
        </Section>
      )}

      <Section label="Attributes">
        <dl className="grid grid-cols-[minmax(0,auto)_1fr] gap-x-4 gap-y-1.5">
          {attrs.map(([k, v]) => (
            <div key={k} className="contents">
              <dt>
                <Mono className="text-[color:var(--o-faint)]">{k}</Mono>
              </dt>
              <dd className="truncate text-right text-[12.5px] text-[color:var(--o-ink)]">
                {String(v)}
              </dd>
            </div>
          ))}
        </dl>
        <Mono className="mt-2 block text-[color:var(--o-faint)]">
          source {node.source_table}
        </Mono>
      </Section>

      <Section label="Relationships · with evidence">
        {entity.isPending && <Loading label="Reading relationships…" />}
        {entity.isError && (
          <Failure title="Relationships unavailable" error={entity.error} />
        )}
        <ul className="space-y-2">
          {entity.data?.edges.map((e) => {
            const out = e.source === node.id;
            const other = entity.data.neighbours.find(
              (nb) => nb.id === (out ? e.target : e.source),
            );
            return (
              <li
                key={e.id}
                className="rounded-[10px] border border-[color:var(--o-line)] px-3 py-2"
              >
                <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-[color:var(--o-body)]">
                  <span className="text-[color:var(--o-muted)]">
                    {out ? e.label : `← ${e.label}`}
                  </span>
                  {other ? (
                    <EntityChip e={other} onSelect={onSelect} />
                  ) : (
                    <Mono>{out ? e.target : e.source}</Mono>
                  )}
                  {e.conforms && (
                    <Check
                      className="ml-auto size-3.5 text-[color:var(--o-mint)]"
                      aria-label="Conforms to the ontology"
                    />
                  )}
                </div>
                <ul className="mt-1.5 space-y-0.5">
                  {e.evidence.map((ev, i) => (
                    <li key={i}>
                      <Mono className="text-[color:var(--o-faint)]">
                        {ev.kind.replace(/_/g, " ")} · {ev.source}
                        {ev.detail ? ` · ${ev.detail}` : ""}
                      </Mono>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      </Section>
      <div className="mt-6">
        <ProvenanceMark
          provenance={insight.data?.provenance ?? entity.data?.provenance}
        />
      </div>
    </div>
  );
}

function Gaps({ gaps }: { gaps?: string[] }) {
  if (!gaps?.length) return null;
  return (
    <ul className="mt-3 space-y-1 text-[12px] text-[color:var(--o-amber)]">
      {gaps.map((g) => (
        <li key={g}>Data gap: {g}</li>
      ))}
    </ul>
  );
}

function Steps({ paths }: { paths: IncidentImpact["paths"] }) {
  return (
    <ol className="mt-4 space-y-2">
      {paths.map((p, i) => (
        <li key={i} className="text-[12px]">
          <span className="text-[10px] uppercase tracking-[0.14em] text-[color:var(--o-faint)]">
            {p.purpose}
          </span>
          {p.steps.map((s, j) => (
            <p
              key={j}
              className={clsx("text-[color:var(--o-body)]", j > 0 && "pl-3")}
            >
              {s.statement}
            </p>
          ))}
        </li>
      ))}
    </ol>
  );
}

function ImpactView({
  d,
  onSelect,
  onReplay,
}: {
  d: IncidentImpact;
  onSelect: (id: string) => void;
  onReplay: () => void;
}) {
  const reach =
    d.affected_applications.length +
    d.related_resources.length +
    d.owning_departments.length +
    d.dependent_applications.length;
  return (
    <div>
      <p className="text-[14px] leading-relaxed text-[color:var(--o-body)]">
        <span className="text-[color:var(--o-ink)]">{d.subject.label}</span>{" "}
        reaches <span className="text-[color:var(--o-ink)]">{reach}</span> entit
        {reach === 1 ? "y" : "ies"} across {d.paths.length} traced path
        {d.paths.length === 1 ? "" : "s"}.
      </p>
      <div className="mt-3 space-y-3">
        <div>
          <Kicker className="mb-1.5">Affected applications</Kicker>
          <Chips
            items={d.affected_applications}
            onSelect={onSelect}
            empty="None recorded"
          />
        </div>
        <div>
          <Kicker className="mb-1.5">Runs on</Kicker>
          <Chips
            items={d.related_resources}
            onSelect={onSelect}
            empty="No resources recorded"
          />
        </div>
        <div>
          <Kicker className="mb-1.5">Owning departments</Kicker>
          <Chips
            items={d.owning_departments}
            onSelect={onSelect}
            empty="No owner recorded"
          />
        </div>
        <div>
          <Kicker className="mb-1.5">Dependent applications</Kicker>
          <Chips
            items={d.dependent_applications}
            onSelect={onSelect}
            empty="No dependsOn edges in the live graph"
          />
        </div>
      </div>
      <button
        type="button"
        onClick={onReplay}
        className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-[color:var(--o-line-strong)] px-3 py-1 text-[12px] text-[color:var(--o-ink)] outline-none hover:border-[color:var(--o-rose)] focus-visible:ring-2 focus-visible:ring-[color:var(--o-cyan)]"
      >
        <RotateCcw className="size-3.5" aria-hidden="true" /> Replay the trace
      </button>
      <Steps paths={d.paths} />
      <Mono className="mt-3 block text-[color:var(--o-faint)]">
        metric {d.semantic_metric}
      </Mono>
      <Gaps gaps={d.data_gaps} />
    </div>
  );
}

const MetricGrid = ({ metrics }: { metrics: Record<string, number> }) => (
  <div className="grid grid-cols-2 gap-2">
    {Object.entries(metrics).map(([k, v]) => (
      <Stat
        key={k}
        value={v}
        label={k.replace(/_/g, " ")}
        color={k.includes("critical") && v > 0 ? "var(--o-rose)" : undefined}
      />
    ))}
  </div>
);

function HealthView({
  d,
  onSelect,
}: {
  d: ApplicationHealth;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="space-y-3">
      <MetricGrid metrics={d.metrics} />
      <div>
        <Kicker className="mb-1.5">Incidents</Kicker>
        <Chips
          items={d.incidents}
          onSelect={onSelect}
          empty="No incidents recorded"
        />
      </div>
      <div>
        <Kicker className="mb-1.5">Owners</Kicker>
        <Chips
          items={d.owning_departments}
          onSelect={onSelect}
          empty="No owner recorded"
        />
      </div>
      <Gaps gaps={d.data_gaps} />
    </div>
  );
}

function ExposureView({
  d,
  onSelect,
}: {
  d: DepartmentExposure;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="space-y-3">
      <MetricGrid metrics={d.metrics} />
      <div>
        <Kicker className="mb-1.5">Owned applications</Kicker>
        <Chips
          items={d.applications}
          onSelect={onSelect}
          empty="No applications recorded"
        />
      </div>
      <div>
        <Kicker className="mb-1.5">Resources</Kicker>
        <Chips
          items={d.resources}
          onSelect={onSelect}
          empty="No resources recorded"
        />
      </div>
      <Gaps gaps={d.data_gaps} />
    </div>
  );
}
