"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { memo } from "react";

import { shapePath, visualFor } from "@/lib/graph/visual";

export type EntityNodeData = {
  label: string;
  className: string;
  entityId: string;
  state: "default" | "selected" | "neighbour" | "dim" | "path";
  expanded: boolean;
};
export type EntityFlowNode = Node<EntityNodeData, "entity">;

const SIZE = 30;

function EntityNodeImpl({ data }: NodeProps<EntityFlowNode>) {
  const v = visualFor(data.className);
  const stroke =
    data.state === "selected" ? "var(--canvas-accent)" : data.state === "path" ? "var(--canvas-verified)" : v.hue;
  const fill = data.state === "selected" ? "rgb(91 124 255 / 0.22)" : data.state === "path" ? "rgb(46 196 182 / 0.18)" : "var(--canvas-1)";
  return (
    <div
      className="flex w-[210px] items-center gap-2.5 rounded-lg px-1.5 py-1 transition-opacity duration-150"
      style={{ opacity: data.state === "dim" ? 0.28 : 1 }}
      title={`${v.label}: ${data.label} (${data.entityId})`}
    >
      <Handle type="target" position={Position.Left} className="!h-1 !w-1 !border-0 !bg-transparent" isConnectable={false} />
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden className="shrink-0">
        <path d={shapePath(v.shape, SIZE)} fill={fill} stroke={stroke} strokeWidth={data.state === "default" || data.state === "dim" ? 1.5 : 2.5} />
        {data.expanded && <circle cx={SIZE - 4} cy={4} r={3} fill="var(--canvas-accent)" />}
      </svg>
      <div className="min-w-0 leading-tight">
        <div className={`truncate text-[12.5px] ${data.state === "selected" ? "font-semibold text-white" : "text-[var(--canvas-text)]"}`}>{data.label}</div>
        <div className="truncate text-[10.5px] uppercase tracking-[0.06em] text-[var(--canvas-muted)]">
          {v.label} · <span className="font-mono normal-case tracking-normal">{data.entityId}</span>
        </div>
      </div>
      <Handle type="source" position={Position.Right} className="!h-1 !w-1 !border-0 !bg-transparent" isConnectable={false} />
    </div>
  );
}

export const EntityNode = memo(EntityNodeImpl);
