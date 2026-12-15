"use client";

import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from "d3-force";
import { animate, motion } from "motion/react";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type KeyboardEvent,
} from "react";

import type { EdgeOut, NodeOut } from "@/lib/api/types";

import {
  labelWidth,
  isUnresolved,
  nodeColor,
  severityOf,
  toneOf,
  type Camera,
  type ImpactEdge,
  type Pos,
} from "./model";

type SimNode = SimulationNodeDatum & { id: string; r: number; cls: string };

export const nodeRadius = (n: NodeOut) =>
  n.class_name === "Department"
    ? 11
    : n.class_name === "Application"
      ? 9 + Math.min(n.degree, 6)
      : n.class_name === "Incident"
        ? 6.5
        : 5;

const isMonoLabel = (n: NodeOut) =>
  n.class_name === "Incident" || n.class_name === "CloudResource";

type Box = { x1: number; y1: number; x2: number; y2: number };
const overlaps = (a: Box, b: Box) =>
  a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;

/** Footprint of a node's label (rendered centred, just below the dot). */
export function labelBox(n: NodeOut, p: Pos): Box {
  const r = nodeRadius(n);
  const hw = labelWidth(n.label, isMonoLabel(n)) / 2 + 3;
  return { x1: p.x - hw, x2: p.x + hw, y1: p.y + r + 5, y2: p.y + r + 20 };
}

/** Footprint of dot and label together, used to keep labels from colliding. */
function nodeBox(n: NodeOut, p: Pos): Box {
  const r = nodeRadius(n);
  const l = labelBox(n, p);
  return {
    x1: Math.min(l.x1, p.x - r - 4),
    x2: Math.max(l.x2, p.x + r + 4),
    y1: p.y - r - 4,
    y2: l.y2,
  };
}

/** Settle a light force layout synchronously (20 nodes: a few ms), so nothing simulates while the user looks. */
export function useLayout(
  nodes: NodeOut[],
  edges: EdgeOut[],
): Map<string, Pos> {
  return useMemo(() => {
    const simNodes: SimNode[] = nodes.map((n) => ({
      id: n.id,
      // collision radius covers the label, not just the dot
      r: Math.max(
        nodeRadius(n) + 24,
        labelWidth(n.label, isMonoLabel(n)) / 2 + 10,
      ),
      cls: n.class_name,
    }));
    const ids = new Set(simNodes.map((n) => n.id));
    const links: SimulationLinkDatum<SimNode>[] = edges
      .filter((e) => ids.has(e.source) && ids.has(e.target))
      .map((e) => ({ source: e.source, target: e.target }));
    const sim = forceSimulation(simNodes)
      .force(
        "link",
        forceLink<SimNode, SimulationLinkDatum<SimNode>>(links)
          .id((d) => d.id)
          .distance((l) => {
            const s = l.source as SimNode;
            const t = l.target as SimNode;
            return s.cls === "Department" || t.cls === "Department" ? 120 : 78;
          })
          .strength(0.8),
      )
      .force("charge", forceManyBody<SimNode>().strength(-300))
      .force("collide", forceCollide<SimNode>((d) => d.r).strength(0.9))
      .force("x", forceX<SimNode>(0).strength(0.035))
      .force("y", forceY<SimNode>(0).strength(0.085))
      .stop();
    for (let i = 0; i < 340; i++) sim.tick();
    // final pass: separate any label boxes that still overlap, along the axis of least overlap
    const pos = simNodes.map((n) => ({ x: n.x ?? 0, y: n.y ?? 0 }));
    for (let pass = 0; pass < 80; pass++) {
      let moved = false;
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodeBox(nodes[i], pos[i]);
          const b = nodeBox(nodes[j], pos[j]);
          if (!overlaps(a, b)) continue;
          moved = true;
          const ox = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
          const oy = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
          if (ox < oy) {
            const d = (ox / 2 + 2) * (pos[i].x <= pos[j].x ? -1 : 1);
            pos[i].x += d;
            pos[j].x -= d;
          } else {
            const d = (oy / 2 + 2) * (pos[i].y <= pos[j].y ? -1 : 1);
            pos[i].y += d;
            pos[j].y -= d;
          }
        }
      }
      if (!moved) break;
    }
    return new Map(simNodes.map((n, i) => [n.id, pos[i]]));
  }, [nodes, edges]);
}

type Props = {
  nodes: NodeOut[];
  edges: EdgeOut[];
  positions: Map<string, Pos>;
  width: number;
  height: number;
  camera: Camera;
  highlight: Set<string> | null;
  impact: ImpactEdge[];
  impactTone: string;
  playKey: string;
  selectedId: string | null;
  hoverId: string | null;
  reduced: boolean;
  onSelect: (id: string | null) => void;
  onHover: (id: string | null) => void;
};

const STEP = 0.75; // seconds per hop of the blast-radius light

export function Constellation(p: Props) {
  const camRef = useRef<SVGGElement>(null);
  const current = useRef<Camera>(p.camera);

  const apply = (c: Camera) => {
    current.current = c;
    camRef.current?.setAttribute(
      "transform",
      `translate(${c.x.toFixed(2)} ${c.y.toFixed(2)}) scale(${c.k.toFixed(4)})`,
    );
  };

  useLayoutEffect(() => {
    apply(current.current);
  }, []);

  // Camera moves between chapters: an eased glide, or a cut when motion is reduced.
  useEffect(() => {
    const from = current.current;
    const to = p.camera;
    if (p.reduced) {
      apply(to);
      return;
    }
    const controls = animate(0, 1, {
      duration: 1.5,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (t) =>
        apply({
          x: from.x + (to.x - from.x) * t,
          y: from.y + (to.y - from.y) * t,
          k: from.k + (to.k - from.k) * t,
        }),
    });
    return () => controls.stop();
  }, [p.camera, p.reduced]);

  const impactIds = useMemo(
    () => new Set(p.impact.map((e) => e.edgeId)),
    [p.impact],
  );
  const maxOrder = p.impact.reduce((m, e) => Math.max(m, e.order), 0);

  /* edge labels for the lit trace: perpendicular to the edge, dropped if they would cover a node or its label */
  const edgeLabels = useMemo(() => {
    const obstacles: Box[] = [];
    for (const n of p.nodes) {
      const pos = p.positions.get(n.id);
      if (!pos) continue;
      const r = nodeRadius(n);
      obstacles.push(labelBox(n, pos), {
        x1: pos.x - r - 3,
        x2: pos.x + r + 3,
        y1: pos.y - r - 3,
        y2: pos.y + r + 3,
      });
    }
    const out = new Map<
      string,
      { x: number; y: number; w: number; text: string }
    >();
    for (const e of p.impact) {
      const s = p.positions.get(e.from);
      const t = p.positions.get(e.to);
      const edge = p.edges.find((x) => x.id === e.edgeId);
      if (!s || !t || !edge) continue;
      const dx = t.x - s.x;
      const dy = t.y - s.y;
      const len = Math.hypot(dx, dy);
      const text = edge.property ?? edge.label;
      const w = labelWidth(text, true) + 12;
      if (len < w + 30) continue; // too short to label cleanly
      const nx = -dy / len;
      const ny = dx / len;
      for (const off of [11, -11]) {
        const x = (s.x + t.x) / 2 + nx * off;
        const y = (s.y + t.y) / 2 + ny * off;
        const box = { x1: x - w / 2, x2: x + w / 2, y1: y - 7.5, y2: y + 7.5 };
        if (obstacles.some((o) => overlaps(o, box))) continue;
        obstacles.push(box);
        out.set(e.edgeId, { x, y, w, text });
        break;
      }
    }
    return out;
  }, [p.impact, p.nodes, p.positions, p.edges]);

  const hoverSet = useMemo(() => {
    if (!p.hoverId) return null;
    const s = new Set([p.hoverId]);
    for (const e of p.edges) {
      if (e.source === p.hoverId) s.add(e.target);
      if (e.target === p.hoverId) s.add(e.source);
    }
    return s;
  }, [p.hoverId, p.edges]);

  // a selection's lit set wins over hover, so focusing the clicked node never hides its blast radius
  const lit = (id: string) =>
    p.selectedId && p.highlight
      ? p.highlight.has(id)
      : hoverSet
        ? hoverSet.has(id)
        : p.highlight
          ? p.highlight.has(id)
          : true;

  // Counter-scale labels when the camera zooms out (narrow screens) so they stay readable.
  const labelScale = 1 / Math.min(1, Math.max(p.camera.k, 0.45));
  const compact = p.camera.k < 0.7;

  // Greedy label placement: higher-priority labels claim space first; a label whose box
  // would overlap one already placed is hidden (it still appears on hover/selection).
  const hiddenLabels = useMemo(() => {
    const rank = (n: (typeof p.nodes)[number]) => {
      if (n.id === p.selectedId) return 0;
      if (p.highlight?.has(n.id)) return 1;
      return (
        { Department: 2, Application: 3, Incident: 4, CloudResource: 5 }[
          n.class_name
        ] ?? 6
      );
    };
    const boxes: { x0: number; x1: number; y0: number; y1: number }[] = [];
    const hidden = new Set<string>();
    for (const n of [...p.nodes].sort((a, b) => rank(a) - rank(b))) {
      const pos = p.positions.get(n.id);
      if (!pos) continue;
      const mono = isMonoLabel(n);
      const fs = (mono ? 9.5 : 11) * labelScale;
      const w = n.label.length * fs * (mono ? 0.62 : 0.56);
      const y = pos.y + nodeRadius(n) + 6 + 10 * labelScale;
      const b = {
        x0: pos.x - w / 2,
        x1: pos.x + w / 2,
        y0: y - fs * 0.8,
        y1: y + fs * 0.3,
      };
      const hit = boxes.some(
        (o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0,
      );
      if (hit) hidden.add(n.id);
      else boxes.push(b);
    }
    return hidden;
  }, [p.nodes, p.positions, p.selectedId, p.highlight, labelScale]);

  const onKey = (e: KeyboardEvent, id: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      p.onSelect(id);
    }
  };

  return (
    <svg
      className="absolute inset-0 h-full w-full touch-manipulation select-none"
      viewBox={`${-p.width / 2} ${-p.height / 2} ${p.width} ${p.height}`}
      role="group"
      aria-label="Ontology constellation. Each entity is a focusable point; press Enter to inspect it."
    >
      <defs>
        <filter id="o-glow" x="-200%" y="-200%" width="500%" height="500%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
        <filter id="o-thread-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2.4" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* click empty space to clear the selection */}
      <rect
        x={-p.width / 2}
        y={-p.height / 2}
        width={p.width}
        height={p.height}
        fill="transparent"
        onClick={() => p.onSelect(null)}
      />

      <g ref={camRef}>
        <motion.g
          animate={
            p.reduced ? undefined : { x: [0, 5, -3, 0], y: [0, -6, 4, 0] }
          }
          transition={{ duration: 26, repeat: Infinity, ease: "easeInOut" }}
        >
          {/* threads */}
          <g aria-hidden="true">
            {p.edges.map((e, i) => {
              const s = p.positions.get(e.source);
              const t = p.positions.get(e.target);
              if (!s || !t) return null;
              const on = lit(e.source) && lit(e.target);
              const inImpact = impactIds.has(e.id);
              return (
                <motion.line
                  key={e.id}
                  x1={s.x}
                  y1={s.y}
                  x2={t.x}
                  y2={t.y}
                  stroke={
                    inImpact
                      ? "color-mix(in oklab, var(--o-ink) 40%, transparent)"
                      : "var(--o-line-strong)"
                  }
                  strokeWidth={inImpact ? 1.3 : 0.9}
                  initial={p.reduced ? false : { pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: on ? 1 : 0.12 }}
                  transition={{
                    pathLength: { duration: 1.2, delay: 0.4 + i * 0.04 },
                    opacity: { duration: 0.6 },
                  }}
                />
              );
            })}
          </g>

          {/* blast radius: light travels hop by hop along the live impact paths */}
          <g key={p.playKey} aria-hidden="true">
            {p.impact.map((e) => {
              const s = p.positions.get(e.from);
              const t = p.positions.get(e.to);
              if (!s || !t) return null;
              const delay = 0.35 + e.order * STEP;
              return (
                <g key={e.edgeId}>
                  <motion.line
                    x1={s.x}
                    y1={s.y}
                    x2={t.x}
                    y2={t.y}
                    stroke={p.impactTone}
                    strokeWidth={2}
                    strokeLinecap="round"
                    filter="url(#o-thread-glow)"
                    initial={p.reduced ? false : { pathLength: 0, opacity: 0 }}
                    animate={{ pathLength: 1, opacity: 0.95 }}
                    transition={{ duration: STEP, delay, ease: "easeOut" }}
                  />
                  {!p.reduced && (
                    <motion.circle
                      r={3.2}
                      fill="var(--o-ink)"
                      filter="url(#o-thread-glow)"
                      initial={{ cx: s.x, cy: s.y, opacity: 0 }}
                      animate={{
                        cx: [s.x, t.x],
                        cy: [s.y, t.y],
                        opacity: [0, 1, 1, 0],
                      }}
                      transition={{
                        duration: STEP,
                        delay,
                        ease: "easeInOut",
                        repeat: Infinity,
                        repeatDelay: (maxOrder + 1) * STEP + 1.6,
                      }}
                    />
                  )}
                  {edgeLabels.get(e.edgeId) && (
                    <motion.g
                      transform={`translate(${edgeLabels.get(e.edgeId)!.x.toFixed(1)} ${edgeLabels.get(e.edgeId)!.y.toFixed(1)})`}
                      initial={p.reduced ? false : { opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: delay + STEP * 0.6 }}
                    >
                      <rect
                        x={-edgeLabels.get(e.edgeId)!.w / 2}
                        y={-7.5}
                        width={edgeLabels.get(e.edgeId)!.w}
                        height={15}
                        rx={7.5}
                        fill="color-mix(in oklab, var(--o-bg) 84%, transparent)"
                        stroke="var(--o-line-strong)"
                        strokeWidth={0.75}
                      />
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={9.5}
                        className="font-(family-name:--font-o-mono)"
                        fill="var(--o-body)"
                      >
                        {edgeLabels.get(e.edgeId)!.text}
                      </text>
                    </motion.g>
                  )}
                </g>
              );
            })}
          </g>

          {/* stars: one per live entity */}
          <g>
            {p.nodes.map((n, i) => {
              const pos = p.positions.get(n.id);
              if (!pos) return null;
              const r = nodeRadius(n);
              const color = nodeColor(n);
              const sev = severityOf(n);
              const open = n.class_name === "Incident" && isUnresolved(n);
              const selected = p.selectedId === n.id;
              const on = lit(n.id);
              const mono = isMonoLabel(n);
              const label = `${toneOf(n.class_name).label} ${n.label}${sev ? `, ${sev.toLowerCase()} severity` : ""}${open ? ", unresolved" : ""}, ${n.degree} relationship${n.degree === 1 ? "" : "s"}`;
              return (
                <g
                  key={n.id}
                  transform={`translate(${pos.x.toFixed(1)} ${pos.y.toFixed(1)})`}
                  role="button"
                  tabIndex={0}
                  aria-label={label}
                  aria-pressed={selected}
                  className="group cursor-pointer outline-none transition-opacity duration-500"
                  style={{ opacity: on ? 1 : 0.2 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    p.onSelect(n.id);
                  }}
                  onKeyDown={(e) => onKey(e, n.id)}
                  onMouseEnter={() => p.onHover(n.id)}
                  onMouseLeave={() => p.onHover(null)}
                  onFocus={() => p.onHover(n.id)}
                  onBlur={() => p.onHover(null)}
                >
                  <motion.g
                    initial={p.reduced ? false : { opacity: 0, scale: 0.4 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{
                      duration: 0.8,
                      delay: 0.15 + i * 0.035,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                  >
                    <circle
                      r={r * 2.4}
                      fill={color}
                      opacity={selected ? 0.55 : 0.28}
                      filter="url(#o-glow)"
                    />
                    {open && !p.reduced && (
                      <motion.circle
                        r={r}
                        fill="none"
                        stroke={color}
                        strokeWidth={1.2}
                        vectorEffect="non-scaling-stroke"
                        animate={{ r: [r, r * 3.6], opacity: [0.8, 0] }}
                        transition={{
                          duration: sev === "CRITICAL" ? 1.7 : 2.8,
                          repeat: Infinity,
                          ease: "easeOut",
                          delay: i * 0.13,
                        }}
                      />
                    )}
                    {open && p.reduced && (
                      <circle
                        r={r * 2}
                        fill="none"
                        stroke={color}
                        strokeWidth={1}
                        opacity={0.6}
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    <circle r={r} fill={color} />
                    <circle r={r * 0.42} fill="var(--o-ink)" opacity={0.85} />
                    {/* hit area for touch */}
                    <circle r={Math.max(r + 8, 16)} fill="transparent" />
                    {selected && (
                      <circle
                        r={r + 6}
                        fill="none"
                        stroke="var(--o-ink)"
                        strokeWidth={1.2}
                        strokeDasharray="2 3"
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    <circle
                      r={r + 9}
                      fill="none"
                      stroke="var(--o-cyan)"
                      strokeWidth={2}
                      vectorEffect="non-scaling-stroke"
                      className="opacity-0 group-focus-visible:opacity-100"
                    />
                    <text
                      y={r + 6 + 10 * labelScale}
                      textAnchor="middle"
                      fontSize={(mono ? 9.5 : 11) * labelScale}
                      visibility={
                        !selected &&
                        p.hoverId !== n.id &&
                        (hiddenLabels.has(n.id) ||
                          (compact &&
                            mono &&
                            !(p.highlight && p.highlight.has(n.id))))
                          ? "hidden"
                          : undefined
                      }
                      fill={
                        selected || p.hoverId === n.id
                          ? "var(--o-ink)"
                          : n.class_name === "CloudResource"
                            ? "var(--o-muted)"
                            : "var(--o-body)"
                      }
                      className={
                        mono
                          ? "font-(family-name:--font-o-mono)"
                          : "font-(family-name:--font-o-ui)"
                      }
                      style={{
                        letterSpacing: mono ? "0.02em" : "0.01em",
                        paintOrder: "stroke",
                        stroke: "var(--o-bg)",
                        strokeWidth: 3,
                      }}
                    >
                      {n.label}
                    </text>
                  </motion.g>
                </g>
              );
            })}
          </g>
        </motion.g>
      </g>
    </svg>
  );
}

/** Deterministic, decorative starfield (no data meaning). */
export function Starfield({ reduced }: { reduced: boolean }) {
  const stars = useMemo(() => {
    const seed = { s: 7 };
    const rnd = () => {
      seed.s = (seed.s * 16807) % 2147483647;
      return seed.s / 2147483647;
    };
    return Array.from({ length: 110 }, () => ({
      x: rnd() * 100,
      y: rnd() * 100,
      r: rnd() * 0.9 + 0.2,
      o: rnd() * 0.5 + 0.1,
      d: rnd() * 6 + 4,
    }));
  }, []);
  return (
    <svg
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-hidden="true"
      preserveAspectRatio="none"
    >
      {stars.map((st, i) =>
        reduced || i % 3 ? (
          <circle
            key={i}
            cx={`${st.x}%`}
            cy={`${st.y}%`}
            r={st.r}
            fill="var(--o-body)"
            opacity={st.o}
          />
        ) : (
          <motion.circle
            key={i}
            cx={`${st.x}%`}
            cy={`${st.y}%`}
            r={st.r}
            fill="var(--o-body)"
            animate={{ opacity: [st.o, st.o * 0.2, st.o] }}
            transition={{ duration: st.d, repeat: Infinity, ease: "easeInOut" }}
          />
        ),
      )}
    </svg>
  );
}
