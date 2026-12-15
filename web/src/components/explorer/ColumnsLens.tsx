"use client";

import { motion } from "motion/react";
import { useMemo, useState, type KeyboardEvent } from "react";

import type { EdgeOut, NodeOut } from "@/lib/api/types";
import { chainOf, columnLinks, indexGraph, LENS_PIVOTS, neighboursOfClass, orderColumns, type LensPivot } from "@/lib/graph/lens";
import { alertText, isOpenIncident, type Alert } from "@/lib/graph/modes";
import { displayName, subtitle, visualFor } from "@/lib/graph/visual";

import { Segmented, severityFill, useMotionPresets } from "../ui/canvas";
import { cx } from "../ui/cx";
import { ClassBadge } from "./ClassBadge";
import { curve, useAnchors } from "./useAnchors";

const COLUMN_TITLE: Record<string, string> = {
  Department: "Departments",
  Application: "Applications",
  CloudResource: "Cloud resources",
  Incident: "Incidents",
};

/**
 * The Columns lens: the same live graph as three pivotable columns. Selecting a card lights its
 * connected chain across the columns (owning department, application, resources and incidents).
 * Arrow keys move between cards; Enter selects; Escape clears.
 */
export function ColumnsLens({ nodes, edges, selected, onSelect, alerts, expert }: {
  nodes: NodeOut[];
  edges: EdgeOut[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  alerts: Map<string, Alert>;
  expert: boolean;
}) {
  const [pivot, setPivot] = useState<LensPivot>("ownership");
  const ix = useMemo(() => indexGraph(nodes, edges), [nodes, edges]);
  const classes = LENS_PIVOTS.find((p) => p.id === pivot)!.classes;
  const cols = useMemo(() => orderColumns(ix, classes), [ix, classes]);
  const links = useMemo(() => columnLinks(ix, cols), [ix, cols]);
  const chain = useMemo(() => chainOf(ix, selected), [ix, selected]);
  const { containerRef, register, m } = useAnchors(cols);
  const { spring, reduce } = useMotionPresets();
  const has = chain.size > 0;
  const showBadges = !(classes as readonly string[]).includes("Incident");

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    if (t.dataset.col === undefined) return;
    if (e.key === "Escape" && selected) {
      e.stopPropagation();
      onSelect(null);
      return;
    }
    const c = Number(t.dataset.col);
    const r = Number(t.dataset.row);
    let nc = c;
    let nr = r;
    if (e.key === "ArrowDown") nr = r + 1;
    else if (e.key === "ArrowUp") nr = r - 1;
    else if (e.key === "ArrowRight") nc = c + 1;
    else if (e.key === "ArrowLeft") nc = c - 1;
    else return;
    e.preventDefault();
    nc = Math.max(0, Math.min(cols.length - 1, nc));
    if (!cols[nc].length) return;
    nr = Math.max(0, Math.min(cols[nc].length - 1, nr));
    containerRef.current?.querySelector<HTMLElement>(`[data-col="${nc}"][data-row="${nr}"]`)?.focus();
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-hairline px-4 py-2.5">
        <Segmented label="Columns pivot" size="sm" value={pivot} onChange={setPivot}
          options={LENS_PIVOTS.map((p) => ({ value: p.id, label: p.label, title: p.hint }))} />
        <p className="min-w-0 text-[12.5px] text-muted">{LENS_PIVOTS.find((p) => p.id === pivot)!.hint}.</p>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-4 py-4">
        <div ref={containerRef} className="relative grid min-w-[680px] grid-cols-3 gap-x-14" onKeyDown={onKeyDown}>
          {m && (
            <svg aria-hidden className="pointer-events-none absolute inset-0" width={m.w} height={m.h} viewBox={`0 0 ${m.w} ${m.h}`}>
              <defs>
                <linearGradient id="rv-lens-grad" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={m.w} y2="0">
                  <stop offset="0%" style={{ stopColor: "var(--indigo)" }} />
                  <stop offset="55%" style={{ stopColor: "var(--magenta)" }} />
                  <stop offset="100%" style={{ stopColor: "var(--amber)" }} />
                </linearGradient>
              </defs>
              {links.map((l) => {
                const a = m.at[l.from];
                const b = m.at[l.to];
                if (!a || !b) return null;
                const hot = has && chain.has(l.from) && chain.has(l.to);
                return <path key={l.id} d={curve(a, b)} fill="none" style={{ stroke: "var(--hairline-strong)" }} strokeWidth={1.25} opacity={has && !hot ? 0.3 : 1} />;
              })}
              {has && links.map((l) => {
                const a = m.at[l.from];
                const b = m.at[l.to];
                if (!a || !b || !(chain.has(l.from) && chain.has(l.to))) return null;
                return (
                  <motion.path
                    key={`${l.id}-${selected}`}
                    d={curve(a, b)}
                    fill="none"
                    stroke="url(#rv-lens-grad)"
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
            <section key={classes[ci]} aria-label={COLUMN_TITLE[classes[ci]] ?? classes[ci]} className="relative flex flex-col gap-2.5">
              <header className="mb-1 flex items-center gap-2">
                <ClassBadge cls={classes[ci]} size={18} />
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{COLUMN_TITLE[classes[ci]] ?? classes[ci]}</h2>
                <span className="tnum ml-auto text-[11.5px] text-muted">{col.length}</span>
              </header>
              {col.map((n, ri) => {
                const isSel = n.id === selected;
                const dim = has && !chain.has(n.id);
                const incidents = showBadges && n.class_name === "Application"
                  ? neighboursOfClass(ix, n.id, "Incident").map((id) => ix.byId.get(id)!).filter(Boolean)
                  : [];
                const sub = subtitle(n);
                const alert = alerts.get(n.id);
                return (
                  <motion.div
                    key={n.id}
                    ref={register(n.id)}
                    initial={false}
                    animate={{ opacity: dim ? 0.4 : 1, scale: isSel ? 1.015 : 1 }}
                    transition={spring}
                    className={cx(
                      "relative rounded-[14px] border bg-panel transition-[border-color,box-shadow] duration-200",
                      isSel ? "border-accent-fill shadow-[0_0_0_3px_var(--accent-soft),var(--shadow-2)]" : "border-hairline shadow-[var(--shadow-1)] hover:border-hairline-strong",
                    )}
                  >
                    <button
                      type="button"
                      data-col={ci}
                      data-row={ri}
                      aria-pressed={isSel}
                      aria-label={`${visualFor(n.class_name).label} ${n.label}${alert ? `, ${alertText(alert)}` : ""}`}
                      onClick={() => onSelect(isSel ? null : n.id)}
                      className="flex w-full items-center gap-2.5 rounded-[14px] px-3 py-2.5 text-left"
                    >
                      <ClassBadge cls={n.class_name} size={28}
                        severity={n.class_name === "Incident" ? String(n.attributes.SEVERITY ?? "") || null : null}
                        open={n.class_name === "Incident" ? isOpenIncident(n) : undefined} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-semibold text-ink">{displayName(n)}</span>
                        <span className="mt-0.5 block truncate text-[12px] text-muted">
                          {expert && <span className="font-mono text-[11px]">{n.entity_id} · </span>}
                          {sub ?? visualFor(n.class_name).label}
                        </span>
                      </span>
                    </button>
                    {incidents.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 px-3 pb-2.5 pl-[50px]">
                        {incidents.map((inc) => {
                          const sev = String(inc.attributes.SEVERITY ?? "");
                          const open = isOpenIncident(inc);
                          const on = inc.id === selected;
                          const c = severityFill(sev);
                          return (
                            <button
                              key={inc.id}
                              type="button"
                              aria-pressed={on}
                              aria-label={`Incident ${inc.label}, ${sev.toLowerCase() || "unknown severity"}, ${String(inc.attributes.STATUS ?? "unknown status").toLowerCase()}`}
                              onClick={() => onSelect(on ? null : inc.id)}
                              className={cx("inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-ink", !open && "opacity-60")}
                              style={{
                                background: `color-mix(in oklab, ${c} ${on ? 26 : 12}%, var(--panel))`,
                                boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${c} ${on ? 70 : 35}%, transparent)`,
                              }}
                            >
                              <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: c }} />
                              <span className="truncate">{displayName(inc)}</span>
                              {!open && <span className="font-normal">resolved</span>}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </motion.div>
                );
              })}
              {col.length === 0 && <p className="text-[13px] text-muted">None loaded.</p>}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
