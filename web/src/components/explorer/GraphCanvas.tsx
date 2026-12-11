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
import { layoutGraph } from "@/lib/graph/layout";
import { visualFor } from "@/lib/graph/visual";

import { EntityNode, type EntityFlowNode } from "./EntityNode";

const nodeTypes = { entity: EntityNode };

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
  onSelectEdge: (id: string | null) => void;
  onExpand: (id: string) => void;
  fitKey: string; // changes when the visible set changes structurally
  compact?: boolean; // phones: no minimap, the canvas needs every pixel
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

  const flowNodes: EntityFlowNode[] = useMemo(
    () =>
      p.nodes.map((n) => {
        const state = n.id === p.selectedNode ? "selected"
          : p.pathNodes.has(n.id) ? "path"
          : p.highlight.has(n.id) ? "neighbour"
          : anySelection ? "dim" : "default";
        return {
          id: n.id, type: "entity", position: positions.get(n.id) ?? { x: 0, y: 0 },
          data: { label: n.label, className: n.class_name, entityId: n.entity_id, state, expanded: p.expanded.has(n.id) },
          selected: n.id === p.selectedNode,
          ariaLabel: `${visualFor(n.class_name).label} ${n.label}`,
        };
      }),
    [p.nodes, positions, p.selectedNode, p.pathNodes, p.highlight, anySelection, p.expanded],
  );

  const flowEdges: Edge[] = useMemo(
    () =>
      p.edges.map((e) => {
        const onPath = p.pathEdges.has(e.id);
        const active = e.id === p.selectedEdge || (p.selectedNode && (e.source === p.selectedNode || e.target === p.selectedNode));
        const cls = onPath ? "rv-edge-path" : active ? "rv-edge-active" : anySelection ? "rv-dim" : "";
        return {
          id: e.id, source: e.source, target: e.target, label: e.label, className: cls,
          markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: onPath ? "#2ec4b6" : active ? "#5b7cff" : "#3a4560" },
          style: e.conforms === false ? { strokeDasharray: "4 3" } : undefined,
          ariaLabel: `${e.label} from ${e.source} to ${e.target}`,
          labelBgPadding: [4, 2] as [number, number],
          labelBgBorderRadius: 4,
        };
      }),
    [p.edges, p.pathEdges, p.selectedEdge, p.selectedNode, anySelection],
  );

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
      onNodeClick={(_, n) => p.onSelectNode(n.id)}
      onNodeDoubleClick={(_, n) => p.onExpand(n.id)}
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
      <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="#1a2030" />
      <Controls showInteractive={false} position="bottom-left" aria-label="Zoom and fit controls" />
      {!p.compact && <MiniMap pannable zoomable position="bottom-right" style={{ width: 120, height: 76 }} nodeColor={(n) => visualFor(String((n.data as { className?: string }).className)).hue}
        maskColor="rgb(10 13 18 / 0.7)" ariaLabel="Graph overview" />}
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
        if (!id) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          props.onSelectNode(id);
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
