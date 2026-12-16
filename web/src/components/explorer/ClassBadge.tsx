"use client";

import { AppWindow, Building2, CircleDot, Server, Zap, type LucideIcon } from "lucide-react";

import { shapePath, visualFor } from "@/lib/graph/visual";

import { severityFill } from "../ui/canvas";
import { cx } from "../ui/cx";

const ICONS: Record<string, LucideIcon> = {
  Department: Building2,
  Application: AppWindow,
  CloudResource: Server,
  Incident: Zap,
};

/**
 * The visual signature of an ontology class: a shape (hexagon, diamond, square, triangle),
 * an icon and the class colour token. Shape and icon carry the class too, so colour is never
 * the only signal. Incidents can carry a severity ring (dashed once resolved).
 */
export function ClassBadge({ cls, size = 34, severity, open, pulse, title }: {
  cls: string;
  size?: number;
  severity?: string | null;
  open?: boolean;
  pulse?: boolean;
  title?: string;
}) {
  const v = visualFor(cls);
  const Icon = ICONS[cls] ?? CircleDot;
  const icon = Math.round(size * 0.42);
  const sev = severity ? severityFill(severity) : null;
  return (
    <span
      aria-hidden
      title={title}
      data-shape={v.shape}
      className="relative grid shrink-0 place-items-center"
      style={{ width: size, height: size, color: v.hue }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute inset-0">
        <path
          d={shapePath(v.shape, size)}
          style={{ fill: `color-mix(in oklab, ${v.hue} 13%, var(--canvas-1))`, stroke: v.hue }}
          strokeWidth={1.4}
          strokeLinejoin="round"
        />
      </svg>
      <Icon size={icon} strokeWidth={2.1} className={cx("relative", v.shape === "triangle" && "top-[3px]")} />
      {sev && (
        <span
          className={cx("rv-sev-ring absolute rounded-full", open === false && "opacity-55")}
          data-open={open === false ? "false" : "true"}
          data-pulse={pulse ? "true" : "false"}
          style={{ inset: -3, border: `2px ${open === false ? "dashed" : "solid"} ${sev}`, ["--rv-sev" as string]: sev }}
        />
      )}
    </span>
  );
}
