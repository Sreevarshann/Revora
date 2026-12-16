"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { TriangleAlert } from "lucide-react";
import { memo, type CSSProperties } from "react";

import type { Alert, GraphMode } from "@/lib/graph/modes";
import { visualFor } from "@/lib/graph/visual";

import { ClassBadge } from "./ClassBadge";

export type NodeState = "default" | "selected" | "neighbour" | "dim" | "path";

export type EntityNodeData = {
  label: string;
  className: string;
  entityId: string;
  /** Short secondary line from real attributes (severity and status, resource type …). */
  subtitle: string | null;
  state: NodeState;
  expanded: boolean;
  mode: GraphMode;
  alert?: Alert;
  severity?: string | null;
  open?: boolean;
  /** Impact propagation: "root" for the incident, "hit" for reached entities. */
  impact?: "root" | "hit";
  /** Animation delay (ms) for the impact ring. */
  delay?: number;
  /** Changes to replay the impact animation (remounts the card). */
  run?: number;
};
export type EntityFlowNode = Node<EntityNodeData, "entity">;

export type LaneNodeData = { title: string; caption: string; count: number };
export type LaneFlowNode = Node<LaneNodeData, "lane">;

const HANDLE = "!h-1 !w-1 !min-w-0 !border-0 !bg-transparent";

function EntityNodeImpl({ data }: NodeProps<EntityFlowNode>) {
  const v = visualFor(data.className);
  const a = data.alert;
  const isIncident = data.className === "Incident";
  const base = data.subtitle ?? v.label;
  const sub = data.mode === "expert" && !base.startsWith(data.entityId) ? `${data.entityId} · ${base}` : base;
  return (
    <div
      className="rv-node"
      data-state={data.state}
      data-cls={data.className}
      data-impact={data.impact}
      style={{ ["--rv-hue" as string]: v.hue, ["--rv-delay" as string]: `${data.delay ?? 0}ms` } as CSSProperties}
      title={`${v.label}: ${data.label} (${data.entityId})`}
    >
      <Handle type="target" position={Position.Left} className={HANDLE} isConnectable={false} />
      <ClassBadge
        cls={data.className}
        severity={isIncident ? data.severity : null}
        open={data.open}
        pulse={isIncident && data.open && String(data.severity).toUpperCase() === "CRITICAL"}
      />
      <span className="rv-node-text min-w-0 flex-1">
        <span className="rv-node-title">{data.label}</span>
        <span className={`rv-node-sub ${data.mode === "expert" ? "font-mono" : ""}`}>{sub}</span>
      </span>
      {a && a.open > 0 && (
        <span className="rv-alert tnum" data-critical={a.critical ? "true" : "false"}
          title={`${a.open} open incident${a.open === 1 ? "" : "s"}${a.critical ? `, ${a.critical} critical` : ""}`}>
          <TriangleAlert size={11} aria-hidden />
          {a.open}
        </span>
      )}
      {data.impact && <span key={data.run ?? 0} className="rv-impact-ring" aria-hidden />}
      {data.expanded && <span className="rv-expanded-dot" aria-hidden title="Neighbours shown" />}
      <span className="rv-node-float" aria-hidden>{data.label}</span>
      <Handle type="source" position={Position.Right} className={HANDLE} isConnectable={false} />
    </div>
  );
}

function LaneNodeImpl({ data }: NodeProps<LaneFlowNode>) {
  return (
    <div className="rv-lane">
      <div className="flex items-baseline gap-2">
        <span className="rv-lane-title">{data.title}</span>
        <span className="tnum text-[11px] text-[var(--canvas-muted)]">{data.count}</span>
      </div>
      <div className="rv-lane-caption">{data.caption}</div>
    </div>
  );
}

export const EntityNode = memo(EntityNodeImpl);
export const LaneNode = memo(LaneNodeImpl);
