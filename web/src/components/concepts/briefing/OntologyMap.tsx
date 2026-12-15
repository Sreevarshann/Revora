"use client";

import clsx from "clsx";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useMemo, useState, type KeyboardEvent } from "react";

import { useEntity, useGraph, useOntology } from "@/lib/api/hooks";

import { attr, cap, errorText, humanize, plural, severityColor, words } from "./lib";
import type { EdgeOut, GraphOut, NodeOut } from "./types";
import { Chapter, EASE, FOCUS, Fn, Kicker, MONO, Pending, SERIF, Stamp, textWidth, Unavailable, useWidth, type Source } from "./ui";

const CH = "map";
const COLS = ["Department", "Application", "CloudResource"] as const;
const COL_TITLE = { Department: "Departments", Application: "Applications", CloudResource: "Cloud resources" } as const;
// Row height leaves room for an application's label above it and its incident pills below, clear of the next row.
const ROW = 88;
const TOP = 104;
const F = { dept: 16, app: 16, res: 13, pill: 11 } as const;

type Pos = { node: NodeOut; x: number; y: number };

/** Layered layout: departments, the applications they own, the resources those run on. Incidents annotate applications. */
function buildLayout(g: GraphOut, W: number) {
  const nodes = new Map(g.nodes.map((n) => [n.id, n]));
  const byClass = (c: string) => g.nodes.filter((n) => n.class_name === c).sort((a, b) => a.label.localeCompare(b.label));
  const longest = (c: string, px: number, kind: "serif" | "mono") => Math.max(0, ...byClass(c).map((n) => textWidth(n.label, px, kind)));
  // Gutters come from the longest label in each outer column, so nothing is clipped at the edges.
  const left = Math.max(110, longest("Department", F.dept, "serif") + 34);
  // The right gutter also holds the column header and its "a kind of …" line.
  const right = Math.max(200, longest("CloudResource", F.res, "mono") + 34);
  const COL_X = { Department: left, Application: left + (W - left - right) / 2, CloudResource: W - right } as const;
  const out = (src: string, prop: string) => g.edges.filter((e) => e.source === src && e.property === prop).map((e) => e.target);

  const depts = byClass("Department");
  const apps = byClass("Application");
  const resources = byClass("CloudResource");
  const incidents = byClass("Incident");

  const ownerOf = (app: string) => out(app, "ownedBy")[0] ?? null;
  const orderedApps = [...depts.flatMap((d) => apps.filter((a) => ownerOf(a.id) === d.id)), ...apps.filter((a) => !ownerOf(a.id) || !nodes.has(ownerOf(a.id)!))];

  const pos = new Map<string, Pos>();
  let row = 0;
  const usedRes = new Set<string>();
  for (const app of orderedApps) {
    const res = out(app.id, "runsOn").filter((r) => nodes.has(r) && !usedRes.has(r));
    const n = Math.max(1, res.length);
    res.forEach((r, i) => {
      usedRes.add(r);
      pos.set(r, { node: nodes.get(r)!, x: COL_X.CloudResource, y: TOP + (row + i) * ROW });
    });
    pos.set(app.id, { node: app, x: COL_X.Application, y: TOP + (row + (n - 1) / 2) * ROW });
    row += n;
  }
  for (const r of resources) if (!pos.has(r.id)) pos.set(r.id, { node: r, x: COL_X.CloudResource, y: TOP + row++ * ROW });

  let lastY = -Infinity;
  for (const d of depts) {
    const owned = orderedApps.filter((a) => ownerOf(a.id) === d.id).map((a) => pos.get(a.id)!.y);
    let y = owned.length ? owned.reduce((s, v) => s + v, 0) / owned.length : TOP + row++ * ROW;
    if (y - lastY < ROW * 0.8) y = lastY + ROW * 0.8;
    lastY = y;
    pos.set(d.id, { node: d, x: COL_X.Department, y });
  }
  const H = Math.max(...[...pos.values()].map((p) => p.y), TOP) + ROW * 0.9;

  const affects = new Map<string, NodeOut[]>();
  for (const inc of incidents)
    for (const t of out(inc.id, "affects")) {
      if (!affects.has(t)) affects.set(t, []);
      affects.get(t)!.push(inc);
    }

  const links = g.edges.filter((e) => e.property !== "affects" && pos.has(e.source) && pos.has(e.target));
  const unplaced = g.nodes.filter((n) => !pos.has(n.id) && n.class_name !== "Incident");
  return { pos, H, links, affects, depts, orderedApps, incidents, unplaced, nodes, COL_X };
}

const isOpen = (inc: NodeOut) => !["RESOLVED", "CLOSED"].includes((attr(inc, "STATUS") ?? "").toUpperCase());

export function OntologyMap() {
  const graph = useGraph(500);
  const ontology = useOntology();
  const [selected, setSelected] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const reduce = useReducedMotion();
  const [figRef, W] = useWidth<HTMLElement>(900);
  const L = useMemo(() => (graph.data ? buildLayout(graph.data, W) : null), [graph.data, W]);

  if (graph.isPending)
    return (
      <Chapter id={CH} num="3" kicker="The map" title="Drawing the ontology…">
        <Pending label="Reading entities and relationships" />
      </Chapter>
    );
  if (graph.isError || !graph.data || !L)
    return (
      <Chapter id={CH} num="3" kicker="The map" title="The map could not be drawn.">
        <Unavailable what="the ontology graph" error={errorText(graph.error)} />
      </Chapter>
    );

  const g = graph.data;
  const COL_X = L.COL_X;
  const focus = hover ?? selected;
  const neighbours = new Set<string>();
  if (focus) {
    neighbours.add(focus);
    for (const e of g.edges) {
      if (e.source === focus) neighbours.add(e.target);
      if (e.target === focus) neighbours.add(e.source);
    }
  }
  const dim = (id: string) => (focus && !neighbours.has(id) ? 0.25 : 1);
  const classInfo = new Map((ontology.data?.classes ?? []).map((c) => [c.name, c]));
  const count = (c: string) => g.nodes.filter((n) => n.class_name === c).length;
  const openIncidents = L.incidents.filter(isOpen).length;

  const sources: Source[] = [
    { label: "Ontology graph", detail: g.provenance.objects.join(", "), queryIds: g.provenance.query_ids },
    { label: "Class hierarchy", detail: ontology.data ? "Revora ontology classes, parents and instance counts" : undefined, noQueryNote: "Served from the ontology definition; no Snowflake query." },
    { label: "Edge evidence", detail: [...new Set(g.edges.flatMap((e) => e.evidence.map((v) => v.source)))].join(", "), noQueryNote: "Each relationship cites its source rows; open any entity for detail." },
  ];

  const pick = (id: string) => setSelected((s) => (s === id ? null : id));
  const onKey = (id: string) => (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(id);
    }
  };

  return (
    <Chapter
      id={CH}
      num="3"
      kicker="The map"
      title={
        <>
          {cap(words(g.nodes.length))} entities, {words(g.edges.length)} relationships, one picture.
          <Fn ch={CH} n={1} />
        </>
      }
      sources={sources}
    >
      <p className={clsx(SERIF, "max-w-[62ch] text-[19px] leading-[1.6] text-[color:var(--b-body)]")}>
        Read left to right: {words(count("Department"))} {plural(count("Department"), "department owns", "departments own")} {words(count("Application"))}{" "}
        {plural(count("Application"), "application", "applications")}, which run on {words(count("CloudResource"))} cloud{" "}
        {plural(count("CloudResource"), "resource", "resources")}. Incidents are pinned to the application they affect;{" "}
        {words(openIncidents)} of {words(L.incidents.length)} {plural(openIncidents, "is", "are")} still open.
        <Fn ch={CH} n={1} /> Select any entity to read its margin note.
      </p>
      <div className="mt-3">
        <Stamp p={g.provenance} />
      </div>

      <div className="mt-10 grid gap-8">
        {/* Desktop and tablet: the drawn map, one viewBox unit per rendered pixel so labels keep their true size. */}
        <figure ref={figRef} className="hidden min-w-0 md:block">
          <svg viewBox={`0 0 ${W} ${L.H}`} width={W} height={L.H} className="block h-auto w-full overflow-visible" role="group" aria-label="Ontology map. Each entity is a button that opens its margin note.">
            {COLS.map((c) => (
              <g key={c}>
                <text x={COL_X[c]} y={28} textAnchor={c === "Department" ? "end" : c === "CloudResource" ? "start" : "middle"} fontSize="11" letterSpacing="2" fill="var(--b-muted)" style={{ fontFamily: "var(--b-font-sans)", fontWeight: 600, textTransform: "uppercase" }}>
                  {COL_TITLE[c]} · {count(c)}
                </text>
                <text x={COL_X[c]} y={47} textAnchor={c === "Department" ? "end" : c === "CloudResource" ? "start" : "middle"} fontSize="13" fill="var(--b-muted)" style={{ fontFamily: "var(--b-font-serif)", fontStyle: "italic" }}>
                  {classInfo.get(c)?.ancestors?.length ? `a kind of ${classInfo.get(c)!.parents.join(", ")}` : " "}
                </text>
                <line x1={c === "Department" ? COL_X[c] - 150 : c === "CloudResource" ? COL_X[c] : COL_X[c] - 75} x2={c === "Department" ? COL_X[c] : c === "CloudResource" ? COL_X[c] + 150 : COL_X[c] + 75} y1={60} y2={60} stroke="var(--b-rule)" />
              </g>
            ))}
            {L.links.map((e: EdgeOut, i) => {
              const a = L.pos.get(e.source)!;
              const b = L.pos.get(e.target)!;
              const [l, r] = a.x < b.x ? [a, b] : [b, a];
              const mx = (l.x + r.x) / 2;
              const on = focus && (e.source === focus || e.target === focus);
              return (
                <motion.path
                  key={e.id}
                  d={`M ${l.x} ${l.y} C ${mx} ${l.y}, ${mx} ${r.y}, ${r.x} ${r.y}`}
                  fill="none"
                  stroke={on ? "var(--b-oxblood)" : "var(--b-rule-strong)"}
                  strokeWidth={on ? 2 : 1.1}
                  initial={reduce ? false : { pathLength: 0 }}
                  whileInView={{ pathLength: 1 }}
                  viewport={{ once: true }}
                  transition={{ duration: 1.1, delay: 0.1 + i * 0.05, ease: EASE }}
                  style={{ opacity: focus && !on ? 0.3 : 1, transition: "opacity .25s" }}
                />
              );
            })}
            {[...L.pos.values()].map((p) => {
              const c = p.node.class_name;
              const isSel = selected === p.node.id;
              const incs = L.affects.get(p.node.id) ?? [];
              const degraded = (attr(p.node, "STATUS") ?? "").toUpperCase() === "DEGRADED";
              return (
                <g key={p.node.id} style={{ opacity: dim(p.node.id), transition: "opacity .25s" }}>
                  <g
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSel}
                    aria-label={`${p.node.label}, ${c}${degraded ? ", degraded" : ""}${incs.length ? `, ${incs.length} ${plural(incs.length, "incident", "incidents")}` : ""}`}
                    onClick={() => pick(p.node.id)}
                    onKeyDown={onKey(p.node.id)}
                    onMouseEnter={() => setHover(p.node.id)}
                    onMouseLeave={() => setHover(null)}
                    className="group cursor-pointer outline-none"
                  >
                    <circle cx={p.x} cy={p.y} r={c === "Application" ? 22 : 18} fill="transparent" />
                    <circle cx={p.x} cy={p.y} r={c === "Application" ? 16 : 12} fill="none" stroke="var(--b-oxblood)" strokeWidth="1.5" strokeDasharray="3 3" className="opacity-0 group-focus-visible:opacity-100" />
                    {c === "Department" ? (
                      <rect x={p.x - 7} y={p.y - 7} width={14} height={14} fill={isSel ? "var(--b-oxblood)" : "var(--b-teal)"} />
                    ) : c === "Application" ? (
                      <circle cx={p.x} cy={p.y} r={9} fill={isSel ? "var(--b-oxblood)" : "var(--b-card)"} stroke={isSel ? "var(--b-oxblood)" : "var(--b-ink)"} strokeWidth="2" />
                    ) : (
                      <path d={`M ${p.x} ${p.y - 7} L ${p.x + 7} ${p.y} L ${p.x} ${p.y + 7} L ${p.x - 7} ${p.y} Z`} fill={isSel ? "var(--b-oxblood)" : degraded ? "var(--b-gold)" : "var(--b-card)"} stroke={isSel ? "var(--b-oxblood)" : "var(--b-ink)"} strokeWidth="1.4" />
                    )}
                    <text
                      x={c === "Department" ? p.x - 18 : c === "CloudResource" ? p.x + 16 : p.x}
                      y={c === "Application" ? p.y - 20 : p.y + 5}
                      textAnchor={c === "Department" ? "end" : c === "CloudResource" ? "start" : "middle"}
                      fill="var(--b-ink)"
                      fontSize={c === "CloudResource" ? F.res : F.dept}
                      style={{
                        fontFamily: c === "CloudResource" ? "var(--b-font-mono)" : "var(--b-font-serif)",
                        fontWeight: c === "Application" ? 600 : 400,
                        textDecoration: isSel ? "underline" : undefined,
                      }}
                    >
                      {p.node.label}
                    </text>
                    {degraded ? (
                      <text x={p.x + 16} y={p.y + 21} fontSize="10" letterSpacing="1" fill="var(--b-muted)" style={{ fontFamily: "var(--b-font-sans)", fontWeight: 600, textTransform: "uppercase" }}>
                        degraded
                      </text>
                    ) : null}
                  </g>
                  {/* Incident annotations hang beneath the application they affect. */}
                  {incs.map((inc, k) => {
                    const open = isOpen(inc);
                    const x = p.x - ((incs.length - 1) * 70) / 2 + k * 70;
                    return (
                      <g
                        key={inc.id}
                        role="button"
                        tabIndex={0}
                        aria-pressed={selected === inc.id}
                        aria-label={`${inc.label}, ${(attr(inc, "SEVERITY") ?? "").toLowerCase()} incident, ${open ? "open" : "resolved"}`}
                        onClick={() => pick(inc.id)}
                        onKeyDown={onKey(inc.id)}
                        onMouseEnter={() => setHover(inc.id)}
                        onMouseLeave={() => setHover(null)}
                        className="group cursor-pointer outline-none"
                        style={{ opacity: focus && !neighbours.has(inc.id) && focus !== p.node.id ? 0.3 : 1 }}
                      >
                        <line x1={p.x} y1={p.y + 9} x2={x} y2={p.y + 22} stroke="var(--b-rule-strong)" strokeDasharray="2 2" />
                        <rect
                          x={x - 33}
                          y={p.y + 22}
                          width={66}
                          height={21}
                          rx={10.5}
                          fill={open ? severityColor(attr(inc, "SEVERITY")) : "var(--b-paper-2)"}
                          stroke={selected === inc.id ? "var(--b-ink)" : "transparent"}
                          strokeWidth="1.5"
                          className="group-focus-visible:stroke-[color:var(--b-ink)]"
                        />
                        <text x={x} y={p.y + 36.5} textAnchor="middle" fontSize={F.pill + 1} fill={open ? "var(--b-card)" : "var(--b-muted)"} style={{ fontFamily: "var(--b-font-mono)", textDecoration: open ? undefined : "line-through" }}>
                          {inc.label}
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </svg>
          <figcaption className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[12px] text-[color:var(--b-muted)]">
            <span>■ department</span>
            <span>● application</span>
            <span>◆ cloud resource (gold when degraded)</span>
            <span>pills: incidents, coloured by severity; struck through when resolved</span>
          </figcaption>
          {L.unplaced.length ? (
            <p className="mt-2 text-[12px] italic text-[color:var(--b-muted)]">
              Not drawn (outside the three layers): {L.unplaced.map((n) => `${n.label} (${n.class_name})`).join(", ")}.
            </p>
          ) : null}
        </figure>

        {/* Mobile: the same map as an outline, which is also the accessible reading order. */}
        <nav aria-label="Ontology outline" className="md:hidden">
          <ol className="space-y-6">
            {L.depts.map((d) => (
              <li key={d.id}>
                <OutlineButton node={d} selected={selected} onPick={pick} className={clsx(SERIF, "text-[19px] font-medium")} />
                <ol className="mt-2 space-y-3 border-l border-[color:var(--b-rule-strong)] pl-4">
                  {L.orderedApps
                    .filter((a) => g.edges.some((e) => e.source === a.id && e.property === "ownedBy" && e.target === d.id))
                    .map((a) => (
                      <li key={a.id}>
                        <OutlineButton node={a} selected={selected} onPick={pick} className="font-semibold" />
                        <div className="mt-1 flex flex-wrap gap-2">
                          {g.edges
                            .filter((e) => e.source === a.id && e.property === "runsOn")
                            .map((e) => L.nodes.get(e.target))
                            .filter((n): n is NodeOut => !!n)
                            .map((r) => (
                              <OutlineButton key={r.id} node={r} selected={selected} onPick={pick} className={clsx(MONO, "text-[12px]")} />
                            ))}
                          {(L.affects.get(a.id) ?? []).map((inc) => (
                            <OutlineButton key={inc.id} node={inc} selected={selected} onPick={pick} className={clsx(MONO, "text-[12px]")} dot={isOpen(inc) ? severityColor(attr(inc, "SEVERITY")) : "var(--b-rule-strong)"} />
                          ))}
                        </div>
                      </li>
                    ))}
                </ol>
              </li>
            ))}
          </ol>
        </nav>

        <aside aria-label="Margin note" aria-live="polite" className={clsx("w-full max-w-[560px] justify-self-end", selected && "md:sticky md:bottom-4 md:z-10")}>
          <AnimatePresence mode="wait">
            {selected ? (
              <motion.div
                key={selected}
                initial={reduce ? false : { opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduce ? undefined : { opacity: 0, x: 12 }}
                transition={{ duration: 0.35, ease: EASE }}
              >
                <MarginNote id={selected} onClose={() => setSelected(null)} onPick={pick} />
              </motion.div>
            ) : (
              <motion.div key="empty" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} className="border-l border-[color:var(--b-rule-strong)] pl-5">
                <Kicker>Margin note</Kicker>
                <p className={clsx(SERIF, "mt-2 text-[16px] italic leading-[1.55] text-[color:var(--b-muted)]")}>
                  Select a department, application, resource or incident. Its attributes, relationships and evidence appear here, pinned to the foot of the screen while you read the map.
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </aside>
      </div>
    </Chapter>
  );
}

function OutlineButton({ node, selected, onPick, className, dot }: { node: NodeOut; selected: string | null; onPick: (id: string) => void; className?: string; dot?: string }) {
  const on = selected === node.id;
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onPick(node.id)}
      className={clsx(
        FOCUS,
        "inline-flex items-center gap-1.5 text-left text-[color:var(--b-ink)] underline-offset-4",
        on ? "underline decoration-[color:var(--b-oxblood)] decoration-2" : "hover:underline",
        className,
      )}
    >
      {dot ? <span aria-hidden="true" className="size-[7px] rounded-full" style={{ background: dot }} /> : null}
      {node.label}
    </button>
  );
}

function MarginNote({ id, onClose, onPick }: { id: string; onClose: () => void; onPick: (id: string) => void }) {
  const q = useEntity(id);
  return (
    <div className="max-h-[46vh] overflow-y-auto border-l-2 border-[color:var(--b-oxblood)] bg-[color:var(--b-card)] py-5 pl-5 pr-4 shadow-[0_1px_0_var(--b-rule),0_18px_40px_-16px_var(--b-shadow)]">
      <div className="flex items-start justify-between gap-3">
        <Kicker>Margin note</Kicker>
        <button type="button" onClick={onClose} className={clsx(FOCUS, "text-[12px] text-[color:var(--b-muted)] underline-offset-2 hover:underline")}>
          Close
        </button>
      </div>
      {q.isPending ? (
        <div className="mt-3">
          <Pending label="Reading the entity" lines={2} />
        </div>
      ) : q.isError || !q.data ? (
        <div className="mt-3">
          <Unavailable what="this entity" error={errorText(q.error)} />
        </div>
      ) : (
        <>
          <h3 className={clsx(SERIF, "mt-2 text-[24px] font-medium leading-tight text-[color:var(--b-ink)]")}>{q.data.node.label}</h3>
          <p className="mt-1 text-[12px] text-[color:var(--b-muted)]">
            {[...q.data.node.ancestors].reverse().join(" › ")} › <span className="font-semibold text-[color:var(--b-body)]">{q.data.node.class_name}</span>
          </p>
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
            {Object.entries(q.data.node.attributes).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-[color:var(--b-muted)]">{humanize(k.toLowerCase())}</dt>
                <dd className={clsx("min-w-0 break-words text-[color:var(--b-ink)]", /_ID$/.test(k) && MONO)}>{v === null || v === "" ? "—" : String(v)}</dd>
              </div>
            ))}
          </dl>
          {q.data.edges.length ? (
            <>
              <Kicker className="mt-5">Relationships</Kicker>
              <ul className="mt-2 space-y-2 text-[13px] leading-snug">
                {q.data.edges.map((e) => {
                  const otherId = e.source === id ? e.target : e.source;
                  const other = q.data.neighbours.find((n) => n.id === otherId);
                  return (
                    <li key={e.id}>
                      <span className="italic text-[color:var(--b-muted)]">{e.source === id ? e.label : `${e.label} (inverse)`}</span>{" "}
                      <button type="button" onClick={() => onPick(otherId)} className={clsx(FOCUS, "font-medium text-[color:var(--b-ink)] underline decoration-[color:var(--b-rule-strong)] underline-offset-2 hover:decoration-[color:var(--b-oxblood)]")}>
                        {other?.label ?? otherId}
                      </button>
                      <span className="block text-[11.5px] text-[color:var(--b-muted)]">
                        {e.evidence.map((v) => `${v.source}${v.detail ? ` (${v.detail})` : ""}`).join("; ")}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : null}
          <p className={clsx(MONO, "mt-5 break-all text-[11px] text-[color:var(--b-teal)]")}>{q.data.node.source_table}</p>
          <div className="mt-2">
            <Stamp p={q.data.provenance} />
          </div>
        </>
      )}
    </div>
  );
}
