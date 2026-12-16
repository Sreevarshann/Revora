"use client";

import { BaseEdge, EdgeLabelRenderer, getBezierPath, type Edge, type EdgeProps } from "@xyflow/react";
import { useReducedMotion } from "motion/react";
import { memo, type CSSProperties } from "react";

export type EdgeTone = "default" | "active" | "path" | "impact" | "dim";

export type RelEdgeData = {
  label: string;
  /** Asserted edges come from a source row; inferred ones from an ontology rule. */
  kind: "asserted" | "inferred";
  tone: EdgeTone;
  /** False hides the label unless the edge or one of its ends is hovered. */
  labelShown: boolean;
  /** Draws the label at all (the label element exists only when it can ever be shown). */
  hasLabel: boolean;
  /** Real source and target, for hover lookups (the drawn direction may be reversed). */
  from: string;
  to: string;
  /** Perpendicular bow, so an inferred inverse doesn't sit on top of its asserted edge. */
  bow?: number;
  /** Delay before the route draws (impact propagation), in ms. */
  delay?: number;
};
export type RelFlowEdge = Edge<RelEdgeData, "rel">;

/** Cubic curve between the handles, bowed sideways by `bow` pixels at its middle. */
function bowedPath(sx: number, sy: number, tx: number, ty: number, bow: number): [string, number, number] {
  const dx = Math.max(40, Math.abs(tx - sx) * 0.5);
  const c1x = sx + dx;
  const c2x = tx - dx;
  // The midpoint of a cubic with these controls moves by 0.75 × the control offset.
  const off = bow / 0.75;
  const c1y = sy + off;
  const c2y = ty + off;
  const mx = 0.125 * sx + 0.375 * c1x + 0.375 * c2x + 0.125 * tx;
  const my = 0.125 * sy + 0.375 * c1y + 0.375 * c2y + 0.125 * ty;
  return [`M ${sx},${sy} C ${c1x},${c1y} ${c2x},${c2y} ${tx},${ty}`, mx, my];
}

function RelEdgeImpl(p: EdgeProps<RelFlowEdge>) {
  const reduce = useReducedMotion();
  const d = p.data!;
  const [path, lx, ly] = d.bow
    ? bowedPath(p.sourceX, p.sourceY, p.targetX, p.targetY, d.bow)
    : getBezierPath({ sourceX: p.sourceX, sourceY: p.sourceY, targetX: p.targetX, targetY: p.targetY, sourcePosition: p.sourcePosition, targetPosition: p.targetPosition });
  const drawn = d.tone === "path" || d.tone === "impact";
  return (
    <>
      <BaseEdge id={p.id} path={path} markerEnd={p.markerEnd} markerStart={p.markerStart} style={p.style} interactionWidth={18} />
      {drawn && (
        <path
          key={`${d.tone}-${d.delay ?? 0}`}
          d={path}
          pathLength={1}
          className="rv-edge-draw"
          data-tone={d.tone}
          style={{ ["--rv-delay" as string]: `${d.delay ?? 0}ms` } as CSSProperties}
        />
      )}
      {d.tone === "impact" && !reduce && (
        <circle r={3.5} className="rv-edge-pulse" opacity={0}>
          <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.1;0.85;1" dur="1.6s" begin={`${(d.delay ?? 0) / 1000}s`} repeatCount="indefinite" />
          <animateMotion dur="1.6s" begin={`${(d.delay ?? 0) / 1000}s`} repeatCount="indefinite" path={path} />
        </circle>
      )}
      {d.hasLabel && (
        <EdgeLabelRenderer>
          <div
            aria-hidden
            className={`rv-elabel nodrag nopan${d.labelShown ? "" : " is-collapsed"}`}
            data-edge={p.id}
            data-s={d.from}
            data-t={d.to}
            data-tone={d.tone}
            data-kind={d.kind}
            style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }}
          >
            {d.label}
            {d.kind === "inferred" && <span className="rv-elabel-tag">inferred</span>}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export const RelEdge = memo(RelEdgeImpl);
