"use client";

import { motion } from "motion/react";
import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { useExperience } from "@/lib/experience";
import { visualFor } from "@/lib/graph/visual";

import { severityFill, severityInk, useMotionPresets } from "../ui/canvas";
import { cx } from "../ui/cx";
import { chainTo, columns, depthFirst, edgePath, LABEL_ZONE, layoutColumns, localId, type Trace, type TraceEdge, type TraceNode } from "./trace";

/** Seconds between one ring of the propagation and the next. */
const HOP = 0.55;
const DRAW = 0.45;

const nodeDelay = (hop: number) => (hop === 0 ? 0 : hop * HOP + 0.05);
const edgeDelay = (hop: number) => (hop - 1) * HOP + 0.12;

function relationText(e: TraceEdge) {
  return e.source === e.parent ? `${e.label} →` : `← ${e.label}`;
}

/** Spoken name of a node: what it is and how it connects to its parent. */
function nodeName(t: Trace, n: TraceNode): string {
  const kind = visualFor(n.className).label;
  if (!n.via) return `${n.label}, ${kind}, the subject being investigated`;
  const e = t.edges.get(n.via)!;
  const parent = t.nodes.get(e.parent)!;
  const rel = e.source === e.parent ? `${parent.label} ${e.label} it` : `${e.label} ${parent.label}`;
  const sev = n.severity ? `, ${n.severity.toLowerCase()} severity` : "";
  return `${n.label}, ${kind}${sev}: ${rel}`;
}

function Glyph({ n, size = 28 }: { n: TraceNode; size?: number }) {
  const v = visualFor(n.className);
  const hue = n.className === "Incident" && n.severity ? severityFill(n.severity) : v.hue;
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-[9px] text-[13px]"
      style={{
        width: size,
        height: size,
        color: hue,
        background: `color-mix(in oklab, ${hue} 14%, transparent)`,
      }}
    >
      {v.glyph}
    </span>
  );
}

function NodeCard({
  t,
  n,
  selected,
  dim,
  onSelect,
  compact,
}: {
  t: Trace;
  n: TraceNode;
  selected: boolean;
  dim: boolean;
  onSelect: (id: string | null) => void;
  compact?: boolean;
}) {
  const { expert } = useExperience();
  const v = visualFor(n.className);
  const subject = !n.via;
  const describedBy = useId();
  return (
    <>
      <span id={describedBy} className="sr-only">
        {nodeName(t, n)}
      </span>
      <button
        type="button"
        data-node={n.id}
        aria-pressed={selected}
        // The visible text is the name (WCAG 2.5.3); how it connects is read as the description.
        aria-describedby={describedBy}
        title={n.label}
        onClick={() => onSelect(selected ? null : n.id)}
        className={cx(
          "group relative flex h-full w-full min-w-0 items-center gap-2.5 rounded-[14px] border bg-panel px-2.5 text-left shadow-[var(--shadow-1)] transition-[opacity,box-shadow,border-color,transform] duration-200 hover:-translate-y-px hover:shadow-[var(--shadow-2)]",
          compact ? "min-h-11 py-2" : "py-2",
          selected
            ? "border-accent-fill ring-2 ring-accent-fill/30"
            : subject
              ? "border-hairline-strong"
              : "border-hairline hover:border-hairline-strong",
          dim && "opacity-45",
        )}
      >
        {subject && <span aria-hidden className="absolute inset-x-3 top-0 h-[2px] rounded-full bg-accent-fill" />}
        <Glyph n={n} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium leading-tight text-ink">{n.label}</span>
          <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11.5px] leading-tight text-muted">
            {expert ? (
              <span className="truncate font-mono">
                {n.className}:{localId(n.id)}
              </span>
            ) : (
              <span className="truncate">{subject ? `${v.label} · start` : v.label}</span>
            )}
            {n.severity && (
              <span className="inline-flex shrink-0 items-center gap-1 font-medium" style={{ color: severityInk(n.severity) }}>
                <span aria-hidden className="size-1.5 rounded-full" style={{ background: severityFill(n.severity) }} />
                {n.severity.toLowerCase()}
              </span>
            )}
          </span>
        </span>
      </button>
    </>
  );
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/**
 * The impact propagation view: the subject on the left, each further hop one column to the
 * right, relationship arrows labelled with the recorded property in its recorded direction.
 * Rings appear hop by hop and the paths draw along their route; `run` restarts it.
 * Narrow screens get the same trace as an indented, stacked list.
 */
export function ImpactDiagram({
  trace,
  selected,
  onSelect,
  run,
  width: forced,
}: {
  trace: Trace;
  selected: string | null;
  onSelect: (id: string | null) => void;
  run: number;
  /** Test hook: lay out for this width instead of measuring. */
  width?: number;
}) {
  const [ref, measured] = useWidth();
  const width = forced ?? measured;
  const cols = useMemo(() => columns(trace), [trace]);
  const layout = useMemo(() => (width == null ? null : layoutColumns(cols, width)), [cols, width]);
  const lit = useMemo(() => {
    if (!selected) return null;
    const chain = chainTo(trace, selected);
    return {
      edges: new Set(chain.map((e) => e.id)),
      nodes: new Set([trace.subject.id, selected, ...chain.map((e) => e.parent)]),
    };
  }, [trace, selected]);
  const { reduce } = useMotionPresets();

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && selected) {
      e.stopPropagation();
      onSelect(null);
    }
  };

  const edges = [...trace.edges.values()].filter((e) => trace.nodes.get(e.child)?.via === e.id);

  return (
    <div ref={ref} onKeyDown={onKey} className="relative w-full min-w-0">
      {width == null ? (
        <div aria-hidden className="rv-skeleton h-56 w-full rounded-[14px]" />
      ) : layout ? (
        <div key={run} className="relative" style={{ height: layout.height + 8 }}>
          <svg aria-hidden width={layout.width} height={layout.height + 8} className="absolute left-0 overflow-visible" style={{ top: 4 }}>
            {edges.map((e) => {
              const p = layout.boxes.get(e.parent)!;
              const c = layout.boxes.get(e.child)!;
              const hop = trace.nodes.get(e.child)!.hop;
              const on = lit?.edges.has(e.id) ?? false;
              const off = lit != null && !on;
              const stroke = on ? "var(--accent-fill)" : "var(--hairline-strong)";
              const d = edgePath(p, c);
              const forward = e.source === e.parent;
              const ax = forward ? c.x : p.x + p.w;
              const ay = forward ? c.y + c.h / 2 : p.y + p.h / 2;
              const s = forward ? -1 : 1;
              const arrow = `M${ax + s * 7},${ay - 4.5} L${ax},${ay} L${ax + s * 7},${ay + 4.5} Z`;
              const dashed = e.origin === "map";
              return (
                <g key={e.id} opacity={off ? 0.35 : 1} style={{ transition: "opacity 200ms" }}>
                  {dashed ? (
                    <motion.path
                      d={d}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={on ? 2 : 1.5}
                      strokeDasharray="5 5"
                      initial={reduce ? false : { opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={reduce ? { duration: 0 } : { delay: edgeDelay(hop), duration: DRAW }}
                    />
                  ) : (
                    <motion.path
                      d={d}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={on ? 2 : 1.5}
                      strokeLinecap="round"
                      initial={reduce ? false : { pathLength: 0, opacity: 0.2 }}
                      animate={{ pathLength: 1, opacity: 1 }}
                      transition={
                        reduce
                          ? { duration: 0 }
                          : {
                              delay: edgeDelay(hop),
                              duration: DRAW,
                              ease: [0.16, 1, 0.3, 1],
                            }
                      }
                    />
                  )}
                  {on && !reduce && (
                    <motion.path
                      d={d}
                      fill="none"
                      stroke="var(--accent-fill)"
                      strokeWidth={2.5}
                      strokeLinecap="round"
                      strokeDasharray="2 10"
                      initial={{ strokeDashoffset: 24 }}
                      animate={{ strokeDashoffset: 0 }}
                      transition={{
                        duration: 0.8,
                        repeat: Infinity,
                        ease: "linear",
                      }}
                      opacity={0.9}
                    />
                  )}
                  <motion.path
                    d={arrow}
                    fill={stroke}
                    initial={reduce ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={reduce ? { duration: 0 } : { delay: edgeDelay(hop) + DRAW * 0.8, duration: 0.2 }}
                  />
                </g>
              );
            })}
          </svg>
          {edges.map((e) => {
            const c = layout.boxes.get(e.child)!;
            const hop = trace.nodes.get(e.child)!.hop;
            const on = lit?.edges.has(e.id) ?? false;
            return (
              <motion.span
                key={`l-${e.id}`}
                aria-hidden
                title={e.statement}
                initial={reduce ? false : { opacity: 0 }}
                animate={{ opacity: lit && !on ? 0.4 : 1 }}
                transition={
                  reduce
                    ? { duration: 0 }
                    : {
                        delay: lit ? 0 : edgeDelay(hop) + DRAW * 0.6,
                        duration: 0.2,
                      }
                }
                className={cx(
                  "absolute truncate rounded-full border px-1.5 text-center text-[10.5px] font-medium leading-[18px]",
                  on ? "border-transparent bg-accent-soft text-accent" : "border-hairline bg-panel text-muted",
                )}
                style={{
                  left: c.x - LABEL_ZONE + 6,
                  top: 4 + c.y + c.h / 2 - 10,
                  width: LABEL_ZONE - 16,
                  height: 20,
                }}
              >
                {relationText(e)}
              </motion.span>
            );
          })}
          <ol aria-label="Connected entities, nearest first" className="absolute inset-0 m-0 list-none p-0">
            {cols.flat().map((n) => {
              const b = layout.boxes.get(n.id)!;
              return (
                <motion.li
                  key={n.id}
                  className="absolute"
                  style={{ left: b.x, top: 4 + b.y, width: b.w, height: b.h }}
                  initial={reduce ? false : { opacity: 0, scale: 0.92, x: -8 }}
                  animate={{ opacity: 1, scale: 1, x: 0 }}
                  transition={
                    reduce
                      ? { duration: 0 }
                      : {
                          delay: nodeDelay(n.hop),
                          type: "spring",
                          stiffness: 380,
                          damping: 30,
                        }
                  }
                >
                  <NodeCard t={trace} n={n} selected={selected === n.id} dim={lit != null && !lit.nodes.has(n.id)} onSelect={onSelect} />
                </motion.li>
              );
            })}
          </ol>
        </div>
      ) : (
        <Stacked key={run} trace={trace} selected={selected} onSelect={onSelect} lit={lit} />
      )}
    </div>
  );
}

function Stacked({
  trace,
  selected,
  onSelect,
  lit,
}: {
  trace: Trace;
  selected: string | null;
  onSelect: (id: string | null) => void;
  lit: { edges: Set<string>; nodes: Set<string> } | null;
}) {
  const order = useMemo(() => depthFirst(trace), [trace]);
  const { reduce } = useMotionPresets();
  return (
    <ol aria-label="Connected entities, nearest first" className="space-y-1.5">
      {order.map((n, i) => {
        const e = n.via ? trace.edges.get(n.via)! : null;
        // A sibling branch does not hang off the card above it, so its connector names its parent.
        const parent =
          e && order[i - 1]?.id !== e.parent ? (trace.nodes.get(e.parent) ?? (trace.subject.id === e.parent ? trace.subject : undefined)) : undefined;
        const indent = Math.min(n.hop, 4) * 14;
        const on = e ? (lit?.edges.has(e.id) ?? false) : false;
        return (
          <motion.li
            key={n.id}
            style={{ paddingLeft: indent }}
            initial={reduce ? false : { opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={reduce ? { duration: 0 } : { delay: nodeDelay(n.hop) * 0.7, duration: 0.3 }}
          >
            {e && (
              <span
                aria-hidden
                className={cx(
                  "mb-1 ml-3 flex items-center gap-1.5 border-l-2 pl-2.5 text-[11px] font-medium",
                  on ? "border-accent-fill text-accent" : "border-hairline-strong text-muted",
                  e.origin === "map" && "border-dashed",
                )}
              >
                {parent && <span className="max-w-[45%] truncate text-ink">{parent.label}</span>}
                {relationText(e)}
              </span>
            )}
            <NodeCard t={trace} n={n} compact selected={selected === n.id} dim={lit != null && !lit.nodes.has(n.id)} onSelect={onSelect} />
          </motion.li>
        );
      })}
    </ol>
  );
}
