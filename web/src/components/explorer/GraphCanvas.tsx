"use client";

import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useOnViewportChange,
  useReactFlow,
} from "@xyflow/react";
import { useReducedMotion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, type ReactNode, type RefObject } from "react";

import type { EdgeOut, NodeOut } from "@/lib/api/types";
import { HOP_MS, type ImpactSequence } from "@/lib/graph/impact";
import type { InferredEdge } from "@/lib/graph/inferred";
import { edgeMidpoint, visibleLabels, type LabelCandidate } from "@/lib/graph/labels";
import { bandOf, COLUMN_GAP, columnOf, layoutGraph } from "@/lib/graph/layout";
import { alertText, isOpenIncident, type Alert, type GraphMode } from "@/lib/graph/modes";
import { displayName, subtitle, visualFor } from "@/lib/graph/visual";
import { cx } from "../ui/cx";

import { EntityNode, LaneNode, type EntityFlowNode, type LaneFlowNode, type NodeState } from "./EntityNode";
import { RelEdge, type EdgeTone, type RelFlowEdge } from "./RelEdge";

const nodeTypes = { entity: EntityNode, lane: LaneNode };
const edgeTypes = { rel: RelEdge };

/** Below this zoom, card text is replaced by counter-scaled labels for the entities that matter. */
export const FAR_ZOOM = 0.55;
/** Fitting never shrinks an ordinary-sized map past readable text; the rest is a pan away. */
const READABLE_ZOOM = 0.62;
const READABLE_MAX_NODES = 40;
/** Room around the drawing for the toolbar overlays (top) and the legend (bottom). */
const FIT_PADDING = { top: "64px", bottom: "120px", left: "40px", right: "56px" } as const;

function laneCopy(className: string, mode: GraphMode): { title: string; caption: string } {
  switch (className) {
    case "Department":
      return mode === "simple" ? { title: "Organisation", caption: "Departments" } : { title: "Departments", caption: "Teams that own applications" };
    case "Application":
      return { title: "Applications", caption: "Owned by a department" };
    case "CloudResource":
      return { title: "Infrastructure", caption: "What applications run on" };
    case "Incident":
      return { title: "Incidents", caption: "What is affecting applications" };
    default:
      return { title: visualFor(className).label, caption: "Other entities" };
  }
}

export interface GraphCanvasProps {
  nodes: NodeOut[];
  edges: EdgeOut[];
  /** Inferred relationships between drawn entities (only when the toggle is on). */
  inferred?: InferredEdge[];
  selectedNode: string | null;
  selectedEdge: string | null;
  highlight: Set<string>; // neighbourhood of the selection
  pathNodes: Set<string>;
  pathEdges: Set<string>;
  /** Impact propagation from an incident, drawn hop by hop. */
  impact?: ImpactSequence | null;
  /** Increments to replay the impact animation. */
  impactRun?: number;
  expanded: Set<string>;
  onSelectNode: (id: string | null) => void;
  /** Keyboard activation (Enter/Space): select and move focus into the details panel. */
  onActivateNode?: (id: string) => void;
  onSelectEdge: (id: string | null) => void;
  onExpand: (id: string) => void;
  fitKey: string; // changes when the visible set changes structurally
  /** Zoom to these entities when `key` changes (focus, impact). */
  fitTo?: { key: string; ids: string[] } | null;
  compact?: boolean; // phones: no minimap, the canvas needs every pixel
  mode: GraphMode;
  alerts: Map<string, Alert>;
  /** Overlays drawn above the canvas (legend, focus bar). Rendered after the nodes in DOM order. */
  children?: ReactNode;
}

function Inner(p: GraphCanvasProps & { wrapper: RefObject<HTMLDivElement | null>; onZoom: (zoom: number) => void }) {
  const { fitView, getZoom } = useReactFlow();
  const reduce = useReducedMotion();
  // Layout depends only on which nodes/edges are visible, so selection changes never move nodes.
  const layoutKey = p.nodes.map((n) => n.id).sort().join("|") + "#" + p.edges.map((e) => e.id).sort().join("|");
  const positions = useMemo(
    () => layoutGraph(p.nodes.map((n) => ({ id: n.id, className: n.class_name, label: n.label })), p.edges),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [layoutKey],
  );
  const impact = p.impact ?? null;
  const anySelection = Boolean(p.selectedNode || p.selectedEdge || p.pathNodes.size || impact);

  const flowNodes = useMemo(() => {
    const entities: EntityFlowNode[] = p.nodes.map((n) => {
      const hop = impact?.nodes.get(n.id);
      const state: NodeState = n.id === p.selectedNode ? "selected"
        : p.pathNodes.has(n.id) ? "path"
        : impact ? (hop !== undefined ? "default" : "dim")
        : p.highlight.has(n.id) ? "neighbour"
        : anySelection ? "dim" : "default";
      const alert = p.mode === "simple" ? p.alerts.get(n.id) : undefined;
      const delay = hop === undefined || hop === 0 ? 0 : (hop - 1) * HOP_MS + 380;
      return {
        id: n.id, type: "entity", position: positions.get(n.id) ?? { x: 0, y: 0 },
        data: {
          label: displayName(n), className: n.class_name, entityId: n.entity_id, subtitle: subtitle(n), state,
          expanded: p.expanded.has(n.id), mode: p.mode, alert,
          severity: n.class_name === "Incident" ? String(n.attributes.SEVERITY ?? "") || null : null,
          open: n.class_name === "Incident" ? isOpenIncident(n) : undefined,
          impact: hop === undefined ? undefined : hop === 0 ? "root" : "hit",
          delay, run: p.impactRun ?? 0,
        },
        selected: n.id === p.selectedNode,
        ariaLabel: `${visualFor(n.class_name).label} ${n.label}${alert ? `, ${alertText(alert)}` : ""}`,
      };
    });
    if (entities.length === 0) return entities;
    // Band headings read the hierarchy left to right; they are decoration, not entities.
    const bands = new Map<string, { className: string; col: number; top: number; count: number }>();
    for (const n of p.nodes) {
      const k = `${columnOf(n.class_name)}:${bandOf(n.class_name)}`;
      const y = positions.get(n.id)?.y ?? 0;
      const b = bands.get(k) ?? { className: n.class_name, col: columnOf(n.class_name), top: y, count: 0 };
      b.top = Math.min(b.top, y);
      b.count += 1;
      bands.set(k, b);
    }
    const lanes: LaneFlowNode[] = [...bands.entries()].sort().map(([k, b]) => ({
      id: `lane:${k}`, type: "lane", position: { x: b.col * COLUMN_GAP, y: b.top - 58 },
      data: { ...laneCopy(b.className, p.mode), count: b.count }, selectable: false, focusable: false, draggable: false,
      ariaLabel: `${laneCopy(b.className, p.mode).title} column`,
    }));
    return [...lanes, ...entities];
  }, [p.nodes, positions, p.selectedNode, p.pathNodes, p.highlight, anySelection, p.expanded, p.mode, p.alerts, impact, p.impactRun]);

  const flowEdges = useMemo(() => {
    const byId = new Map(p.nodes.map((n) => [n.id, n]));
    const cls = (id: string) => byId.get(id)?.class_name ?? "";
    const name = (id: string) => byId.get(id)?.label ?? id;
    type Pre = { id: string; source: string; target: string; label: string; kind: "asserted" | "inferred"; tone: EdgeTone; violation: boolean; forced: boolean; bow: number; delay?: number };
    const pre: Pre[] = [];
    const toneFor = (id: string, s: string, t: string): EdgeTone => {
      if (p.pathEdges.has(id)) return "path";
      if (impact?.edges.has(id)) return "impact";
      if (id === p.selectedEdge || (p.selectedNode && (s === p.selectedNode || t === p.selectedNode) && !impact)) return "active";
      return anySelection ? "dim" : "default";
    };
    for (const e of p.edges) {
      const tone = toneFor(e.id, e.source, e.target);
      pre.push({
        id: e.id, source: e.source, target: e.target, label: e.label, kind: "asserted", tone,
        violation: e.conforms === false && p.mode !== "simple", forced: tone === "active" || tone === "path" || tone === "impact",
        bow: 0, delay: tone === "impact" ? (impact!.edges.get(e.id) ?? 0) * HOP_MS : undefined,
      });
    }
    for (const e of p.inferred ?? []) {
      const tone = toneFor(e.id, e.source, e.target);
      pre.push({ id: e.id, source: e.source, target: e.target, label: e.label, kind: "inferred", tone: tone === "path" || tone === "impact" ? "default" : tone,
        violation: false, forced: tone === "active", bow: 22 });
    }
    // Label collisions: the selection's labels always show; the rest yield when they would overlap.
    const cands: LabelCandidate[] = [];
    const drawn = (x: Pre) => {
      const backwards = columnOf(cls(x.source)) > columnOf(cls(x.target));
      return backwards ? { s: x.target, t: x.source, backwards } : { s: x.source, t: x.target, backwards };
    };
    for (const x of pre) {
      const candidate = x.forced || x.kind === "inferred" || p.mode === "expert";
      if (!candidate) continue;
      const { s, t } = drawn(x);
      const a = positions.get(s);
      const b = positions.get(t);
      if (!a || !b) continue;
      const m = edgeMidpoint(a, b);
      cands.push({ id: x.id, text: x.kind === "inferred" ? `${x.label} inferred` : x.label, priority: x.forced ? 10 : x.kind === "inferred" ? 2 : 1, x: m.x, y: m.y + x.bow });
    }
    const shown = visibleLabels(cands);
    return pre.map((x): RelFlowEdge => {
      const { s, t, backwards } = drawn(x);
      const color = x.tone === "path" ? "var(--canvas-path)" : x.tone === "impact" ? "var(--danger-fill)"
        : x.kind === "inferred" ? "var(--canvas-muted)" : x.tone === "active" ? "var(--canvas-accent)" : "var(--canvas-edge)";
      const arrow = p.mode !== "simple" || x.tone !== "default" || x.kind === "inferred";
      const marker = arrow && x.tone !== "dim" ? { type: MarkerType.ArrowClosed, width: 14, height: 14, color } : undefined;
      return {
        id: x.id,
        type: "rel",
        // Drawn left to right so the hierarchy reads in one direction; the arrow keeps the
        // relationship's real direction (e.g. "owned by" points back at the department).
        source: s,
        target: t,
        className: cx(
          x.tone === "path" && "rv-edge-path",
          x.tone === "impact" && "rv-edge-impact",
          x.tone === "active" && "rv-edge-active",
          x.tone === "dim" && "rv-dim",
          x.kind === "inferred" && "rv-edge-inferred",
          x.violation && "rv-edge-violation",
        ),
        markerEnd: backwards ? undefined : marker,
        markerStart: backwards ? marker : undefined,
        zIndex: x.forced ? 1 : 0,
        data: {
          label: x.label, kind: x.kind, tone: x.tone, from: x.source, to: x.target, bow: x.bow || undefined, delay: x.delay,
          hasLabel: true, labelShown: x.forced || (x.tone !== "dim" && shown.has(x.id)),
        },
        ariaLabel: `${x.kind === "inferred" ? "Inferred relationship: " : ""}${name(x.source)} ${x.label} ${name(x.target)}`,
      };
    });
  }, [p.nodes, p.edges, p.inferred, p.pathEdges, p.selectedEdge, p.selectedNode, anySelection, p.mode, impact, positions]);

  const markZoom = p.onZoom;
  useOnViewportChange({ onChange: (vp) => markZoom(vp.zoom), onEnd: (vp) => markZoom(vp.zoom) });

  const duration = reduce ? 0 : 450;
  const fitMin = p.nodes.length <= READABLE_MAX_NODES ? READABLE_ZOOM : undefined;
  useEffect(() => {
    // Wait a frame or two so React Flow has measured a resized container (full-screen toggle).
    const t = setTimeout(() => {
      void Promise.resolve(fitView({ padding: FIT_PADDING, duration, minZoom: fitMin })).then(() => markZoom(getZoom()));
    }, 120);
    return () => clearTimeout(t);
  }, [p.fitKey, fitView, getZoom, markZoom, duration, fitMin]);

  const fitToKey = p.fitTo?.key;
  const fitToIds = p.fitTo?.ids;
  useEffect(() => {
    if (!fitToKey || !fitToIds?.length) return;
    const t = setTimeout(() => {
      void fitView({ nodes: fitToIds.map((id) => ({ id })), padding: FIT_PADDING, maxZoom: 1.15, duration: reduce ? 0 : 600 });
    }, 140);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitToKey]);

  const setHover = (selector: string, on: boolean) => {
    p.wrapper.current?.querySelectorAll(selector).forEach((el) => el.classList.toggle("is-hover", on));
  };
  const nodeLabels = (id: string) => {
    const q = CSS.escape(id);
    return `.rv-elabel[data-s="${q}"], .rv-elabel[data-t="${q}"]`;
  };

  return (
    <ReactFlow
      nodes={flowNodes}
      edges={flowEdges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onNodeClick={(_, n) => n.type === "entity" && p.onSelectNode(n.id)}
      onNodeDoubleClick={(_, n) => n.type === "entity" && p.onExpand(n.id)}
      onEdgeClick={(_, e) => p.onSelectEdge(e.id)}
      onPaneClick={() => p.onSelectNode(null)}
      onEdgeMouseEnter={(_, e) => setHover(`.rv-elabel[data-edge="${CSS.escape(e.id)}"]`, true)}
      onEdgeMouseLeave={(_, e) => setHover(`.rv-elabel[data-edge="${CSS.escape(e.id)}"]`, false)}
      onNodeMouseEnter={(_, n) => n.type === "entity" && setHover(nodeLabels(n.id), true)}
      onNodeMouseLeave={(_, n) => n.type === "entity" && setHover(nodeLabels(n.id), false)}
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable
      nodesFocusable
      edgesFocusable
      minZoom={0.15}
      maxZoom={2.5}
      fitView
      fitViewOptions={{ padding: FIT_PADDING, minZoom: fitMin }}
      proOptions={{ hideAttribution: false }}
      ariaLabelConfig={{ "node.a11yDescription.default": "Press Enter to select this entity and open its details." }}
    >
      <Background variant={BackgroundVariant.Dots} gap={22} size={1.4} color="var(--hairline-strong)" />
      <Controls showInteractive={false} position="bottom-right" aria-label="Zoom and fit controls" fitViewOptions={{ padding: FIT_PADDING, duration, minZoom: fitMin }} />
      {!p.compact && p.mode === "expert" && (
        <MiniMap pannable zoomable position="top-right" style={{ width: 132, height: 84 }}
          nodeColor={(n) => (n.type === "lane" ? "transparent" : visualFor(String((n.data as { className?: string }).className)).hue)}
          maskColor="var(--canvas-mask)" ariaLabel="Graph overview" />
      )}
      {p.children}
    </ReactFlow>
  );
}

export function GraphCanvas(props: GraphCanvasProps) {
  const wrapper = useRef<HTMLDivElement>(null);
  // Zoom is written to the DOM, not state: labels switch styles without re-rendering every node.
  const onZoom = useCallback((zoom: number) => {
    const el = wrapper.current;
    if (!el) return;
    el.style.setProperty("--rv-zoom", zoom.toFixed(3));
    el.setAttribute("data-zoom", zoom < FAR_ZOOM ? "far" : "near");
  }, []);
  return (
    <div
      ref={wrapper}
      className="rv-canvas relative h-full w-full"
      data-zoom="near"
      onKeyDown={(e) => {
        // Keyboard parity with the mouse: Enter/Space selects the focused entity, "e" expands it.
        const el = (e.target as HTMLElement).closest<HTMLElement>(".react-flow__node");
        const id = el?.dataset.id;
        if (!id || id.startsWith("lane:")) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          (props.onActivateNode ?? props.onSelectNode)(id);
        } else if (e.key.toLowerCase() === "e") {
          props.onExpand(id);
        }
      }}
    >
      <ReactFlowProvider>
        <Inner {...props} wrapper={wrapper} onZoom={onZoom} />
      </ReactFlowProvider>
    </div>
  );
}
