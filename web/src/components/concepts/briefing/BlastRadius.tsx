"use client";

import clsx from "clsx";
import { motion, useReducedMotion } from "motion/react";
import { createContext, Fragment, useContext, useState, type ReactNode } from "react";

import { useGraph, useIncidents, useInsight } from "@/lib/api/hooks";

import { attr, bySeverity, cap, errorText, fmtDate, listing, nodeIndex, plural, severityColor, words } from "./lib";
import type { EntityRef, IncidentImpact } from "./types";
import { Chapter, EASE, FOCUS, Fn, Kicker, MONO, Pending, Reveal, SERIF, Stamp, textWidth, Unavailable, useWidth, type Source } from "./ui";

const CH = "hurts";

type Link = { from: string; to: string; statement: string; evidence: { kind: string; source: string; detail?: string | null }[] };
type Role = "dept" | "res" | "dep";
type Placed = { ref: EntityRef; x: number; y: number; role: "incident" | "app" | Role; parent?: string };

const ROLE_LABEL: Record<Role, string> = { dept: "owned by", res: "runs on", dep: "depended on by" };
const ROLE_COLOR: Record<Placed["role"], string> = {
  incident: "var(--b-oxblood)",
  app: "var(--b-ink)",
  dept: "var(--b-teal)",
  res: "var(--b-gold)",
  dep: "var(--b-muted)",
};

/** Every edge the impact read walked, de-duplicated, with the evidence that backs it. */
function linksOf(impact: IncidentImpact): Link[] {
  const seen = new Map<string, Link>();
  for (const p of impact.paths) for (const s of p.steps) if (!seen.has(s.edge_id)) seen.set(s.edge_id, { from: s.from, to: s.to, statement: s.statement, evidence: s.evidence });
  return [...seen.values()];
}

/** Groups each affected application with the departments, resources and dependants the analysis linked to it. */
function groups(impact: IncidentImpact, links: Link[]) {
  const byId = new Map<string, EntityRef>();
  [...impact.owning_departments, ...impact.related_resources, ...impact.dependent_applications].forEach((r) => byId.set(r.id, r));
  const roleOf = (id: string): Role | null =>
    impact.owning_departments.some((r) => r.id === id) ? "dept" : impact.related_resources.some((r) => r.id === id) ? "res" : impact.dependent_applications.some((r) => r.id === id) ? "dep" : null;
  const kids = new Map<string, { ref: EntityRef; role: Role }[]>(impact.affected_applications.map((a) => [a.id, []]));
  const seen = new Set<string>();
  for (const l of links)
    for (const [app, other] of [
      [l.from, l.to],
      [l.to, l.from],
    ]) {
      const role = roleOf(other);
      if (kids.has(app) && role && byId.has(other) && !seen.has(`${app}|${other}`)) {
        seen.add(`${app}|${other}`);
        kids.get(app)!.push({ ref: byId.get(other)!, role });
      }
    }
  // Anything listed without a walked path hangs off the first application, so nothing is dropped.
  const firstApp = impact.affected_applications[0]?.id;
  if (firstApp)
    for (const r of byId.values()) if (![...kids.values()].some((k) => k.some((c) => c.ref.id === r.id))) kids.get(firstApp)!.push({ ref: r, role: roleOf(r.id)! });
  const order: Role[] = ["dept", "res", "dep"];
  return impact.affected_applications.map((app) => ({ app, kids: (kids.get(app.id) ?? []).sort((x, y) => order.indexOf(x.role) - order.indexOf(y.role)) }));
}

const WIDE = 420;
const FS = { incident: 14, app: 19, kid: 16, kidMono: 14, head: 11 } as const;

/**
 * Two layouts, both one viewBox unit per pixel so labels render at their true size.
 * Wide: a left-to-right tree (incident, applications, then their departments/resources/dependants), at least
 * as tall as the prose beside it. Narrow: an indented tree, one entity per row, readable at phone width.
 */
function layout(impact: IncidentImpact, links: Link[], W: number) {
  const gs = groups(impact, links);
  const placed: Placed[] = [];
  if (W >= WIDE) {
    const ROW = 64;
    const longestKid = Math.max(120, ...gs.flatMap((g) => g.kids.map((k) => textWidth(k.ref.label, k.role === "res" ? FS.kidMono : FS.kid, k.role === "res" ? "mono" : "serif"))));
    const kidX = W - longestKid - 30;
    const incX = 40;
    const appX = incX + (kidX - incX) * 0.52;
    let row = 0;
    const rows: { g: (typeof gs)[number]; start: number; n: number }[] = [];
    for (const g of gs) {
      const n = Math.max(1, g.kids.length);
      rows.push({ g, start: row, n });
      row += n + 1;
    }
    const content = Math.max(1, row - 1) * ROW;
    const H = Math.max(440, content + 140);
    const top = (H - content) / 2 + ROW / 2;
    for (const { g, start, n } of rows) {
      g.kids.forEach((k, i) => placed.push({ ref: k.ref, role: k.role, x: kidX, y: top + (start + i) * ROW, parent: g.app.id }));
      placed.push({ ref: g.app, role: "app", x: appX, y: top + (start + (n - 1) / 2) * ROW, parent: impact.subject.id });
    }
    const apps = placed.filter((p) => p.role === "app");
    placed.push({ ref: impact.subject, role: "incident", x: incX, y: apps.length ? apps.reduce((t, a) => t + a.y, 0) / apps.length : H / 2 });
    return { placed, H, wide: true };
  }
  const ROW = 46;
  let row = 0;
  placed.push({ ref: impact.subject, role: "incident", x: 18, y: 26 });
  for (const g of gs) {
    row++;
    placed.push({ ref: g.app, role: "app", x: 48, y: 26 + row * ROW, parent: impact.subject.id });
    for (const k of g.kids) {
      row++;
      placed.push({ ref: k.ref, role: k.role, x: 78, y: 26 + row * ROW, parent: g.app.id });
    }
  }
  return { placed, H: 26 + row * ROW + 30, wide: false };
}

const HotCtx = createContext<{ hot: string | null; setHot: (id: string | null) => void }>({ hot: null, setHot: () => {} });

/** A phrase in the prose that lights its node in the diagram, and is lit by it. */
function E({ id, children }: { id: string; children: ReactNode }) {
  const { hot, setHot } = useContext(HotCtx);
  return (
    <span
      tabIndex={0}
      onMouseEnter={() => setHot(id)}
      onMouseLeave={() => setHot(null)}
      onFocus={() => setHot(id)}
      onBlur={() => setHot(null)}
      className={clsx(
        "cursor-default rounded-[2px] px-[2px] transition-colors duration-200",
        FOCUS,
        hot === id ? "bg-[color:var(--b-highlight)]" : "bg-[color:color-mix(in_oklab,var(--b-highlight)_35%,transparent)]",
      )}
    >
      {children}
    </span>
  );
}

function Fns({ ns }: { ns: number[] }) {
  return (
    <>
      {ns.map((n) => (
        <Fn key={n} ch={CH} n={n} />
      ))}
    </>
  );
}

export function BlastRadius() {
  const incidents = useIncidents();
  const graph = useGraph(500);
  const [chosen, setChosen] = useState<string | null>(null);
  const [hot, setHot] = useState<string | null>(null);
  const reduce = useReducedMotion();

  const open = [...(incidents.data?.incidents ?? [])].filter((i) => i.unresolved).sort(bySeverity);
  const current = open.find((i) => i.incident_id === chosen) ?? open[0];
  const impactQ = useInsight<IncidentImpact>("incident", current ? `Incident:${current.incident_id}` : null);
  const impact = impactQ.data;
  const nodes = nodeIndex(graph.data);

  if (incidents.isPending)
    return (
      <Chapter id={CH} num="2" kicker="Where it hurts" title="Tracing the blast radius…">
        <Pending label="Finding the most severe open incident" />
      </Chapter>
    );
  if (incidents.isError)
    return (
      <Chapter id={CH} num="2" kicker="Where it hurts" title="The blast radius could not be traced.">
        <Unavailable what="the incident register" error={errorText(incidents.error)} />
      </Chapter>
    );
  if (!current)
    return (
      <Chapter id={CH} num="2" kicker="Where it hurts" title="Nothing hurts today.">
        <p className={clsx(SERIF, "max-w-[58ch] text-[20px] leading-[1.55]")}>No incident in the register is unresolved, so there is no blast radius to trace.</p>
      </Chapter>
    );

  const links = impact ? linksOf(impact) : [];

  // Footnotes: 1 incident register, 2 impact computation, then one per distinct evidence source.
  const evidenceNotes = new Map<string, { kind: string; source: string; details: Set<string> }>();
  for (const l of links)
    for (const e of l.evidence) {
      const k = `${e.kind}|${e.source}`;
      if (!evidenceNotes.has(k)) evidenceNotes.set(k, { kind: e.kind, source: e.source, details: new Set() });
      if (e.detail) evidenceNotes.get(k)!.details.add(e.detail);
    }
  const evKeys = [...evidenceNotes.keys()];
  const fnFor = (from: string, to: string): number[] => {
    const l = links.find((x) => (x.from === from && x.to === to) || (x.from === to && x.to === from));
    return l ? [...new Set(l.evidence.map((e) => evKeys.indexOf(`${e.kind}|${e.source}`) + 3))] : [];
  };
  const sources: Source[] = [
    { label: "Incident register and graph attributes", detail: incidents.data.provenance.objects.join(", "), queryIds: incidents.data.provenance.query_ids },
    {
      label: impact ? `Impact analysis · ${impact.semantic_metric}` : "Impact analysis",
      detail: impact ? impact.calculation.join(" ") : undefined,
      queryIds: impact?.provenance.query_ids,
      noQueryNote: "The impact read returned no Snowflake query ID; each edge below cites its row-level evidence instead.",
    },
    ...[...evidenceNotes.values()].map((e) => ({
      label: e.source,
      detail: `${cap(e.kind.replace(/_/g, " "))}${e.details.size ? ` · ${[...e.details].join(", ")}` : ""}`,
      noQueryNote: "Edge evidence recorded by the ontology layer.",
    })),
  ];

  const title = attr(nodes.get(`Incident:${current.incident_id}`), "INCIDENT_TITLE");
  const sev = (current.severity ?? "unrated").toLowerCase();

  return (
    <Chapter
      id={CH}
      num="2"
      kicker="Where it hurts"
      title={
        <>
          {current.incident_id === open[0].incident_id ? `The most severe open incident is ${sev}: ` : `In focus, a ${sev} incident: `}
          <span className="italic">{title ?? current.incident_id}</span>
        </>
      }
      sources={sources}
    >
      {open.length > 1 ? (
        <nav aria-label="Choose an open incident" className="mb-8 flex flex-wrap items-center gap-2 text-[13px]">
          <Kicker className="mr-2">Open incidents</Kicker>
          {open.map((i) => (
            <button
              key={i.incident_id}
              type="button"
              aria-pressed={i.incident_id === current.incident_id}
              onClick={() => {
                setChosen(i.incident_id);
                setHot(null);
              }}
              className={clsx(
                MONO,
                FOCUS,
                "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[12px] transition-colors",
                i.incident_id === current.incident_id
                  ? "border-[color:var(--b-ink)] bg-[color:var(--b-ink)] text-[color:var(--b-paper)]"
                  : "border-[color:var(--b-rule-strong)] text-[color:var(--b-body)] hover:border-[color:var(--b-ink)]",
              )}
            >
              <span aria-hidden="true" className="size-[7px] rounded-full" style={{ background: severityColor(i.severity) }} />
              {i.incident_id}
              <span className="sr-only">, {(i.severity ?? "unrated").toLowerCase()}</span>
            </button>
          ))}
        </nav>
      ) : null}

      <HotCtx.Provider value={{ hot, setHot }}>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.25fr)] lg:gap-12">
        <Reveal className={clsx(SERIF, "text-[19px] leading-[1.7] text-[color:var(--b-body)] md:text-[20px]")}>
          <p>
            <E id={`Incident:${current.incident_id}`}>
              <span className={MONO}>{current.incident_id}</span>
            </E>{" "}
            was opened on {fmtDate(current.opened_at)} and is rated <strong className="font-semibold" style={{ color: severityColor(current.severity) }}>{sev}</strong>; its status is{" "}
            {(current.status ?? "unrecorded").toLowerCase()}.
            <Fn ch={CH} n={1} />
          </p>
          {impactQ.isPending ? (
            <div className="mt-6">
              <Pending label="Walking the ontology from this incident" lines={2} />
            </div>
          ) : impactQ.isError || !impact ? (
            <div className="mt-6">
              <Unavailable what="the impact analysis" error={errorText(impactQ.error)} />
            </div>
          ) : (
            <>
              {impact.affected_applications.length === 0 ? (
                <p className="mt-5">The ontology records no application affected by it.</p>
              ) : (
                impact.affected_applications.map((app) => {
                  const depts = impact.owning_departments.filter((d) => fnFor(app.id, d.id).length);
                  const res = impact.related_resources.filter((r) => fnFor(app.id, r.id).length);
                  return (
                    <p key={app.id} className="mt-5">
                      It affects <E id={app.id}>{app.label}</E>
                      <Fns ns={fnFor(`Incident:${current.incident_id}`, app.id)} />
                      {depts.length ? (
                        <>
                          , an application owned by{" "}
                          {depts.map((d, i) => (
                            <Fragment key={d.id}>
                              {i ? (i === depts.length - 1 ? " and " : ", ") : null}
                              <E id={d.id}>{d.label}</E>
                              <Fns ns={fnFor(app.id, d.id)} />
                            </Fragment>
                          ))}
                        </>
                      ) : null}
                      {res.length ? (
                        <>
                          {" "}
                          that runs on{" "}
                          {res.map((r, i) => (
                            <Fragment key={r.id}>
                              {i ? (i === res.length - 1 ? " and " : ", ") : null}
                              <E id={r.id}>
                                <span className={clsx(MONO, "text-[0.86em]")}>{r.label}</span>
                              </E>
                              <Fns ns={fnFor(app.id, r.id)} />
                            </Fragment>
                          ))}
                        </>
                      ) : null}
                      .
                    </p>
                  );
                })
              )}
              <p className="mt-5">
                {impact.dependent_applications.length === 0 ? (
                  <>No other application is recorded as depending on what it touches, so the damage stays contained.</>
                ) : (
                  <>
                    {cap(words(impact.dependent_applications.length))} further {plural(impact.dependent_applications.length, "application depends", "applications depend")} on it:{" "}
                    {impact.dependent_applications.map((d, i) => (
                      <Fragment key={d.id}>
                        {i ? (i === impact.dependent_applications.length - 1 ? " and " : ", ") : null}
                        <E id={d.id}>{d.label}</E>
                      </Fragment>
                    ))}
                    .
                  </>
                )}
                <Fn ch={CH} n={2} />
              </p>
              {impact.data_gaps?.length ? (
                <p className="mt-5 border-l-2 border-[color:var(--b-gold)] pl-4 text-[15px] italic">Data gaps noted by the analysis: {listing(impact.data_gaps)}</p>
              ) : null}
              <div className="mt-6 [font-family:var(--b-font-sans)]">
                <Stamp p={impact.provenance} />
              </div>
            </>
          )}
        </Reveal>

        {impact ? <Diagram impact={impact} links={links} hot={hot} setHot={setHot} reduce={!!reduce} /> : null}
      </div>
      </HotCtx.Provider>
    </Chapter>
  );
}

function Diagram({ impact, links, hot, setHot, reduce }: { impact: IncidentImpact; links: Link[]; hot: string | null; setHot: (id: string | null) => void; reduce: boolean }) {
  const [figRef, W] = useWidth<HTMLElement>(560);
  const { placed, H, wide } = layout(impact, links, W);
  const at = new Map(placed.map((p) => [p.ref.id, p]));
  // A highlighted node lights its whole chain back to the incident.
  const lit = new Set<string>();
  if (hot) {
    let p = at.get(hot);
    while (p) {
      lit.add(p.ref.id);
      p = p.parent ? at.get(p.parent) : undefined;
    }
  }
  const dim = (id: string) => (hot && !lit.has(id) ? 0.28 : 1);
  const edges = placed.filter((p) => p.parent && at.has(p.parent));
  const heads = new Map<string, Placed>();
  if (wide) for (const p of placed) if (p.role !== "app" && p.role !== "incident" && p.parent && !heads.has(`${p.parent}|${p.role}`)) heads.set(`${p.parent}|${p.role}`, p);
  const radius = (p: Placed) => (p.role === "incident" ? (wide ? 24 : 12) : p.role === "app" ? (wide ? 13 : 9) : wide ? 8 : 6);

  return (
    <figure ref={figRef} className="min-w-0 self-center" aria-label="Blast radius diagram">
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block h-auto w-full overflow-visible" role="group" aria-label={`Blast radius of ${impact.subject.label}`}>
        {edges.map((p, i) => {
          const from = at.get(p.parent!)!;
          const mx = (from.x + p.x) / 2;
          const d = wide ? `M ${from.x} ${from.y} C ${mx} ${from.y}, ${mx} ${p.y}, ${p.x} ${p.y}` : `M ${from.x} ${from.y + radius(from)} V ${p.y} H ${p.x - radius(p)}`;
          return (
            <motion.path
              key={`${from.ref.id}-${p.ref.id}`}
              d={d}
              fill="none"
              stroke={lit.has(p.ref.id) ? "var(--b-oxblood)" : "var(--b-rule-strong)"}
              strokeWidth={lit.has(p.ref.id) ? 2.25 : 1.4}
              initial={reduce ? false : { pathLength: 0 }}
              whileInView={{ pathLength: 1 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.9, delay: 0.2 + i * 0.12, ease: EASE }}
              style={{ opacity: dim(p.ref.id), transition: "opacity .25s, stroke .25s" }}
            />
          );
        })}
        {[...heads.values()].map((p) => (
          <text key={`h-${p.parent}-${p.role}`} x={p.x + 20} y={p.y - 20} fontSize={FS.head} letterSpacing="1.4" fill="var(--b-muted)" style={{ fontFamily: "var(--b-font-sans)", textTransform: "uppercase", fontWeight: 600 }}>
            {ROLE_LABEL[p.role as Role]}
          </text>
        ))}
        {placed.map((p, i) => {
          const r = radius(p);
          const mono = p.role === "res" || p.role === "incident";
          const size = p.role === "incident" ? FS.incident : p.role === "app" ? (wide ? FS.app : 17) : mono ? FS.kidMono : wide ? FS.kid : 15;
          // Wide: incident label under its node, application label above, others to the right. Narrow: all to the right.
          const lx = !wide || (p.role !== "incident" && p.role !== "app") ? p.x + r + 12 : p.x;
          const ly = wide && p.role === "incident" ? p.y + r + 22 : wide && p.role === "app" ? p.y - r - 12 : p.y + 5;
          const anchor = wide && (p.role === "incident" || p.role === "app") ? "middle" : "start";
          return (
            <motion.g
              key={p.ref.id}
              tabIndex={0}
              role="button"
              aria-label={`${p.ref.label}, ${p.ref.class_name}${p.role !== "incident" && p.role !== "app" ? `, ${ROLE_LABEL[p.role]}` : ""}`}
              onMouseEnter={() => setHot(p.ref.id)}
              onMouseLeave={() => setHot(null)}
              onFocus={() => setHot(p.ref.id)}
              onBlur={() => setHot(null)}
              className="cursor-default outline-none"
              initial={reduce ? false : { opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.5, delay: 0.1 + i * 0.06 }}
              style={{ opacity: dim(p.ref.id) }}
            >
              <circle cx={p.x} cy={p.y} r={r + 7} fill="transparent" stroke={hot === p.ref.id ? "var(--b-oxblood)" : "transparent"} strokeWidth="1.25" strokeDasharray="2 3" />
              {p.role === "incident" ? (
                <>
                  {!reduce ? (
                    <motion.circle
                      cx={p.x}
                      cy={p.y}
                      r={r}
                      fill="none"
                      stroke="var(--b-oxblood)"
                      initial={{ scale: 1, opacity: 0.5 }}
                      animate={{ scale: 1.9, opacity: 0 }}
                      transition={{ duration: 2.4, repeat: Infinity, ease: "easeOut" }}
                      style={{ transformOrigin: `${p.x}px ${p.y}px` }}
                    />
                  ) : null}
                  <circle cx={p.x} cy={p.y} r={r} fill="var(--b-oxblood)" />
                </>
              ) : p.role === "app" ? (
                <circle cx={p.x} cy={p.y} r={r} fill="var(--b-card)" stroke="var(--b-ink)" strokeWidth="2.25" />
              ) : (
                <circle cx={p.x} cy={p.y} r={r} fill={ROLE_COLOR[p.role]} />
              )}
              <text
                x={lx}
                y={ly}
                textAnchor={anchor}
                fill="var(--b-ink)"
                style={{ fontFamily: mono ? "var(--b-font-mono)" : "var(--b-font-serif)", fontWeight: p.role === "app" ? 600 : 400, fontSize: size }}
              >
                {!wide && p.role !== "incident" && p.role !== "app" ? (
                  <tspan fill="var(--b-muted)" style={{ fontFamily: "var(--b-font-sans)", fontSize: 10, fontWeight: 600, letterSpacing: 1.2, textTransform: "uppercase" }}>
                    {ROLE_LABEL[p.role]}{" "}
                  </tspan>
                ) : null}
                {p.ref.label}
              </text>
            </motion.g>
          );
        })}
      </svg>
      <figcaption className="mt-2 text-[12.5px] italic text-[color:var(--b-muted)]">
        Hover or focus a name in the text or a point in the diagram; each lights the other. Lines follow the edges the impact analysis walked.
      </figcaption>
    </figure>
  );
}
