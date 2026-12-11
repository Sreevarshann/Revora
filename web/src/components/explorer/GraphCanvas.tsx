"use client";

import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
} from "@xyflow/react";
import { useEffect, useMemo } from "react";

import type { EdgeOut, NodeOut } from "@/lib/api/types";
import { COLUMN_GAP, columnOf, layoutGraph } from "@/lib/graph/layout";
import { alertText, type Alert, type GraphMode } from "@/lib/graph/modes";
import { visualFor } from "@/lib/graph/visual";

import { EntityNode, LaneNode, type EntityFlowNode, type LaneFlowNode } from "./EntityNode";

const nodeTypes = { entity: EntityNode, lane: LaneNode };

const LANES: Record<number, { title: string; caption: string; classes: string[] }> = {
  0: { title: "Organisation", caption: "Departments", classes: ["Department"] },
  1: { title: "Applications", caption: "Owned by a department", classes: ["Application"] },
  2: { title: "Infrastructure", caption: "What applications run on", classes: ["CloudResource"] },
};

export interface GraphCanvasProps {
  nodes: NodeOut[];
  edges: EdgeOut[];
  selectedNode: string | null;
  selectedEdge: string | null;
  highlight: Set<string>; // neighbourhood of the selection
  pathNodes: Set<string>;
  pathEdges: Set<string>;
  expanded: Set<string>;
  onSelectNode: (id: string | null) => void;
  /** Keyboard activation (Enter/Space): select and move focus into the details panel. */
  onActivateNode?: (id: string) => void;
  onSelectEdge: (id: string | null) => void;
  onExpand: (id: string) => void;
  fitKey: string; // changes when the visible set changes structurally
  compact?: boolean; // phones: no minimap, the canvas needs every pixel
  mode: GraphMode;
  alerts: Map<string, Alert>;
}

function Inner(p: GraphCanvasProps) {
  const { fitView } = useReactFlow();
  // Layout depends only on which nodes/edges are visible, so selection changes never move nodes.
  const layoutKey = p.nodes.map((n) => n.id).sort().join("|") + "#" + p.edges.map((e) => e.id).sort().join("|");
  const positions = useMemo(
    () => layoutGraph(p.nodes.map((n) => ({ id: n.id, className: n.class_name, label: n.label })), p.edges),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [layoutKey],
  );
  const anySelection = Boolean(p.selectedNode || p.selectedEdge || p.pathNodes.size);

  const flowNodes = useMemo(() => {
    const entities: EntityFlowNode[] = p.nodes.map((n) => {
      const state = n.id === p.selectedNode ? "selected"
        : p.pathNodes.has(n.id) ? "path"
        : p.highlight.has(n.id) ? "neighbour"
        : anySelection ? "dim" : "default";
      const alert = p.mode === "simple" ? p.alerts.get(n.id) : undefined;
      return {
        id: n.id, type: "entity", position: positions.get(n.id) ?? { x: 0, y: 0 },
        data: { label: n.label, className: n.class_name, entityId: n.entity_id, state, expanded: p.expanded.has(n.id), mode: p.mode, alert },
        selected: n.id === p.selectedNode,
        ariaLabel: `${visualFor(n.class_name).label} ${n.label}${alert ? `, ${alertText(alert)}` : ""}`,
      };
    });
    if (p.mode !== "simple" || entities.length === 0) return entities;
    // Column headings read the hierarchy left to right; they are decoration, not entities.
    const top = Math.min(...entities.map((n) => n.position.y));
    const cols = new Set(p.nodes.map((n) => columnOf(n.class_name)));
    const lanes: LaneFlowNode[] = Object.entries(LANES)
      .filter(([c]) => cols.has(Number(c)))
      .map(([c, l]) => ({
        id: `lane:${c}`, type: "lane", position: { x: Number(c) * COLUMN_GAP, y: top - 64 },
        data: { title: l.title, caption: l.caption }, selectable: false, focusable: false, draggable: false,
        ariaLabel: `${l.title} column`,
      }));
    return [...lanes, ...entities];
  }, [p.nodes, positions, p.selectedNode, p.pathNodes, p.highlight, anySelection, p.expanded, p.mode, p.alerts]);

  const flowEdges: Edge[] = useMemo(() => {
    const cls = new Map(p.nodes.map((n) => [n.id, n.class_name]));
    return p.edges.map((e) => {
      const onPath = p.pathEdges.has(e.id);
      const active = e.id === p.selectedEdge || Boolean(p.selectedNode && (e.source === p.selectedNode || e.target === p.selectedNode));
      const klass = onPath ? "rv-edge-path" : active ? "rv-edge-active" : anySelection ? "rv-dim" : "";
      // Draw every edge left to right so the hierarchy reads in one direction; the arrow
      // keeps the relationship's real direction (e.g. "owned by" points back at the department).
      const backwards = columnOf(cls.get(e.source) ?? "") > columnOf(cls.get(e.target) ?? "");
      const color = onPath ? "var(--canvas-path)" : active ? "var(--canvas-accent)" : "var(--canvas-edge)";
      const marker = p.mode === "simple" && !active && !onPath ? undefined : { type: MarkerType.ArrowClosed, width: 14, height: 14, color };
      const showLabel = p.mode === "expert" || ((p.mode === "explore" || p.mode === "simple") && (active || onPath));
      return {
        id: e.id,
        source: backwards ? e.target : e.source,
        target: backwards ? e.source : e.target,
        label: showLabel ? e.label : undefined,
        className: klass,
        markerEnd: backwards ? undefined : marker,
        markerStart: backwards ? marker : undefined,
        style: e.conforms === false && p.mode !== "simple" ? { strokeDasharray: "4 3" } : undefined,
        ariaLabel: `${e.label} from ${e.source} to ${e.target}`,
        labelBgPadding: [4, 2] as [number, number],
        labelBgBorderRadius: 4,
      };
    });
  }, [p.nodes, p.edges, p.pathEdges, p.selectedEdge, p.selectedNode, anySelection, p.mode]);

  useEffect(() => {
    // Wait a frame or two so React Flow has measured a resized container (full-screen toggle).
    const t = setTimeout(() => void fitView({ padding: 0.15, duration: 300 }), 120);
    return () => clearTimeout(t);
  }, [p.fitKey, fitView]);

  return (
    <ReactFlow
      nodes={flowNodes}
      edges={flowEdges}
      nodeTypes={nodeTypes}
      onNodeClick={(_, n) => n.type === "entity" && p.onSelectNode(n.id)}
      onNodeDoubleClick={(_, n) => n.type === "entity" && p.onExpand(n.id)}
      onEdgeClick={(_, e) => p.onSelectEdge(e.id)}
      onPaneClick={() => p.onSelectNode(null)}
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable
      nodesFocusable
      edgesFocusable
      minZoom={0.2}
      maxZoom={2.5}
      fitView
      proOptions={{ hideAttribution: false }}
      ariaLabelConfig={{ "node.a11yDescription.default": "Press Enter to select this entity and open its details." }}
    >
      <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="var(--canvas-grid)" />
      <Controls showInteractive={false} position="bottom-left" aria-label="Zoom and fit controls" />
      {!p.compact && p.mode !== "simple" && <MiniMap pannable zoomable position="bottom-right" style={{ width: 120, height: 76 }} nodeColor={(n) => (n.type === "lane" ? "transparent" : visualFor(String((n.data as { className?: string }).className)).hue)}
        maskColor="var(--canvas-mask)" ariaLabel="Graph overview" />}
    </ReactFlow>
  );
}

export function GraphCanvas(props: GraphCanvasProps) {
  return (
    <div
      className="rv-canvas h-full w-full bg-[var(--canvas-0)]"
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
        <Inner {...props} />
      </ReactFlowProvider>
    </div>
  );
}
