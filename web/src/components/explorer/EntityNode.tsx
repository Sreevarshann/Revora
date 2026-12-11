"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { TriangleAlert } from "lucide-react";
import { memo } from "react";

import type { Alert, GraphMode } from "@/lib/graph/modes";
import { shapePath, visualFor } from "@/lib/graph/visual";

export type EntityNodeData = {
  label: string;
  className: string;
  entityId: string;
  state: "default" | "selected" | "neighbour" | "dim" | "path";
  expanded: boolean;
  mode: GraphMode;
  alert?: Alert;
};
export type EntityFlowNode = Node<EntityNodeData, "entity">;

export type LaneNodeData = { title: string; caption: string };
export type LaneFlowNode = Node<LaneNodeData, "lane">;

const SIZE = 28;

function EntityNodeImpl({ data }: NodeProps<EntityFlowNode>) {
  const v = visualFor(data.className);
  const selected = data.state === "selected";
  const onPath = data.state === "path";
  const stroke = selected ? "var(--canvas-accent)" : onPath ? "var(--canvas-path)" : v.hue;
  const fill = selected ? "var(--canvas-selected-fill)" : onPath ? "var(--canvas-path-fill)" : "var(--canvas-1)";
  const a = data.alert;
  return (
    <div
      className="flex w-[210px] items-center gap-2.5 rounded-lg px-1.5 py-1 transition-opacity duration-150"
      style={{ opacity: data.state === "dim" ? 0.3 : 1 }}
      title={`${v.label}: ${data.label} (${data.entityId})`}
    >
      <Handle type="target" position={Position.Left} className="!h-1 !w-1 !border-0 !bg-transparent" isConnectable={false} />
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden className="shrink-0">
        <path d={shapePath(v.shape, SIZE)} fill={fill} style={{ stroke }} strokeWidth={selected || onPath ? 2.5 : 1.5} />
        {data.expanded && <circle cx={SIZE - 4} cy={4} r={3} style={{ fill: "var(--canvas-accent)" }} />}
      </svg>
      <div className="min-w-0 flex-1 leading-tight">
        <div className={`truncate text-[12.5px] text-[var(--canvas-text)] ${selected ? "font-semibold" : "font-medium"}`}>{data.label}</div>
        <div className="truncate text-[11px] text-[var(--canvas-muted)]">
          {v.label}
          {data.mode === "expert" && <> · <span className="font-mono">{data.entityId}</span></>}
        </div>
      </div>
      {a && a.open > 0 && (
        <span
          className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold ${
            a.critical ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning"
          }`}
          title={`${a.open} open incident${a.open === 1 ? "" : "s"}${a.critical ? `, ${a.critical} critical` : ""}`}
        >
          <TriangleAlert size={11} aria-hidden />
          <span className="tnum">{a.open}</span>
        </span>
      )}
      <Handle type="source" position={Position.Right} className="!h-1 !w-1 !border-0 !bg-transparent" isConnectable={false} />
    </div>
  );
}

function LaneNodeImpl({ data }: NodeProps<LaneFlowNode>) {
  return (
    <div className="pointer-events-none w-[210px] select-none px-1.5">
      <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--canvas-muted)]">{data.title}</div>
      <div className="text-[11px] text-[var(--canvas-muted)] opacity-80">{data.caption}</div>
    </div>
  );
}

export const EntityNode = memo(EntityNodeImpl);
export const LaneNode = memo(LaneNodeImpl);
