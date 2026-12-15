"use client";

import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationLinkDatum, type SimulationNodeDatum } from "d3-force";
import { motion } from "motion/react";
import { useMemo, type KeyboardEvent } from "react";

import { displayName, type GraphIndex } from "./data";
import { classColor, useCanvasMotion } from "./ui";

const W = 920;
const H = 560;
const PAD = 36;

type SimNode = SimulationNodeDatum & { id: string; cls: string; label: string };
type SimLink = SimulationLinkDatum<SimNode> & { id: string; label: string };

/** Compact force-directed view of the same live graph (layout settled up front, deterministic). */
export function ForceView({ ix, selected, chain, onSelect }: { ix: GraphIndex; selected: string | null; chain: Set<string>; onSelect: (id: string | null) => void }) {
  const { spring, reduce } = useCanvasMotion();

  const layout = useMemo(() => {
    const nodes: SimNode[] = [...ix.byId.values()].map((n) => ({ id: n.id, cls: n.class_name, label: displayName(n) }));
    const links: SimLink[] = ix.edges.map((e) => ({ id: e.id, source: e.source, target: e.target, label: e.label }));
    const sim = forceSimulation(nodes)
      .force("link", forceLink<SimNode, SimLink>(links).id((d) => d.id).distance(78).strength(0.9))
      .force("charge", forceManyBody().strength(-340))
      .force("collide", forceCollide(30))
      .force("x", forceX(W / 2).strength(0.06))
      .force("y", forceY(H / 2).strength(0.09))
      .force("center", forceCenter(W / 2, H / 2))
      .stop();
    for (let i = 0; i < 320; i++) sim.tick();
    for (const n of nodes) {
      n.x = Math.max(PAD, Math.min(W - PAD, n.x ?? W / 2));
      n.y = Math.max(PAD, Math.min(H - PAD, n.y ?? H / 2));
    }
    return { nodes, links: links as (SimLink & { source: SimNode; target: SimNode })[] };
  }, [ix]);

  const has = chain.size > 0;
  const onKey = (e: KeyboardEvent<SVGGElement>, id: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(selected === id ? null : id);
    }
  };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="group" aria-label="Force graph of the live ontology instances">
      <defs>
        <linearGradient id="cv-force-grad" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={W} y2={H}>
          <stop offset="0%" style={{ stopColor: "var(--c-indigo)" }} />
          <stop offset="60%" style={{ stopColor: "var(--c-magenta)" }} />
          <stop offset="100%" style={{ stopColor: "var(--c-amber)" }} />
        </linearGradient>
      </defs>
      <g aria-hidden>
        {layout.links.map((l) => {
          const hot = has && chain.has(l.source.id) && chain.has(l.target.id);
          return (
            <motion.line
              key={l.id}
              x1={l.source.x}
              y1={l.source.y}
              x2={l.target.x}
              y2={l.target.y}
              stroke={hot ? "url(#cv-force-grad)" : "var(--c-line-strong)"}
              strokeLinecap="round"
              initial={false}
              animate={{ strokeWidth: hot ? 2.6 : 1.2, opacity: has && !hot ? 0.35 : 1 }}
              transition={spring}
            />
          );
        })}
      </g>
      {layout.nodes.map((n) => {
        const isSel = n.id === selected;
        const dim = has && !chain.has(n.id);
        const c = classColor(n.cls);
        const r = n.cls === "Department" ? 15 : n.cls === "Application" ? 13 : 10;
        return (
          <motion.g
            key={n.id}
            role="button"
            tabIndex={0}
            aria-pressed={isSel}
            aria-label={`${n.cls} ${n.label}`}
            onClick={() => onSelect(isSel ? null : n.id)}
            onKeyDown={(e) => onKey(e, n.id)}
            className="cursor-pointer outline-none [&:focus-visible>circle:first-child]:stroke-[color:var(--c-indigo)] [&:focus-visible>circle:first-child]:[stroke-width:3]"
            initial={reduce ? false : { opacity: 0, scale: 0.6 }}
            animate={{ opacity: dim ? 0.35 : 1, scale: 1 }}
            transition={spring}
            style={{ transformOrigin: `${n.x}px ${n.y}px` }}
          >
            <circle cx={n.x} cy={n.y} r={r + 6} fill="transparent" stroke={isSel ? "url(#cv-force-grad)" : "transparent"} strokeWidth={2.5} />
            <circle cx={n.x} cy={n.y} r={r} fill={`color-mix(in oklab, ${c} 14%, var(--c-surface))`} stroke={c} strokeWidth={1.6} />
            <text x={n.x} y={(n.y ?? 0) + r + 14} textAnchor="middle" fontSize={11} fill="var(--c-body)" className="pointer-events-none select-none">
              {n.label.length > 22 ? `${n.label.slice(0, 21)}…` : n.label}
            </text>
          </motion.g>
        );
      })}
    </svg>
  );
}
