import type {
  EdgeOut,
  InsightPath,
  NodeOut,
  Provenance,
} from "@/lib/api/types";

/* Shared vocabulary for the Observatory concept: class colours, chapters, camera maths. */

export const CLASS_TONE: Record<
  string,
  { color: string; glow: string; label: string }
> = {
  Department: {
    color: "var(--o-violet)",
    glow: "var(--o-glow-violet)",
    label: "Department",
  },
  Application: {
    color: "var(--o-cyan)",
    glow: "var(--o-glow-cyan)",
    label: "Application",
  },
  CloudResource: {
    color: "var(--o-mint)",
    glow: "color-mix(in oklab, var(--o-mint) 38%, transparent)",
    label: "Cloud resource",
  },
  Incident: {
    color: "var(--o-amber)",
    glow: "color-mix(in oklab, var(--o-amber) 38%, transparent)",
    label: "Incident",
  },
};
const FALLBACK_TONE = {
  color: "var(--o-body)",
  glow: "color-mix(in oklab, var(--o-body) 30%, transparent)",
  label: "Entity",
};

export const toneOf = (cls: string) => CLASS_TONE[cls] ?? FALLBACK_TONE;

export const SEVERITY_COLOR: Record<string, string> = {
  CRITICAL: "var(--o-rose)",
  HIGH: "var(--o-amber)",
  MEDIUM: "color-mix(in oklab, var(--o-amber) 55%, var(--o-body))",
  LOW: "var(--o-muted)",
};

export const severityOf = (n: NodeOut | undefined): string | null => {
  const s = n?.attributes?.SEVERITY;
  return typeof s === "string" ? s.toUpperCase() : null;
};

export const isUnresolved = (n: NodeOut | undefined): boolean => {
  const s = n?.attributes?.STATUS;
  if (typeof s !== "string") return true; // SERVICE_HEALTH_V2: a missing status counts as unresolved
  return !["RESOLVED", "CLOSED"].includes(s.toUpperCase());
};

/** Colour for a node: incidents take their severity, everything else its class. */
export function nodeColor(n: NodeOut): string {
  if (n.class_name === "Incident") {
    const sev = severityOf(n);
    if (!isUnresolved(n)) return "var(--o-faint)";
    return (sev && SEVERITY_COLOR[sev]) || toneOf(n.class_name).color;
  }
  return toneOf(n.class_name).color;
}

export type ChapterId = "posture" | "blast" | "metrics" | "lineage";
export const CHAPTERS: {
  id: ChapterId;
  index: string;
  title: string;
  kicker: string;
}[] = [
  {
    id: "posture",
    index: "01",
    title: "Posture",
    kicker: "What is open right now",
  },
  {
    id: "blast",
    index: "02",
    title: "Blast radius",
    kicker: "Who a critical incident reaches",
  },
  {
    id: "metrics",
    index: "03",
    title: "Governed metrics",
    kicker: "One number, two engines, reconciled",
  },
  {
    id: "lineage",
    index: "04",
    title: "Model lineage",
    kicker: "Where the definition lives",
  },
];

export type ImpactEdge = {
  edgeId: string;
  from: string;
  to: string;
  order: number;
};

/** Flatten insight paths into unique edges ordered by hop, keeping the travel direction. */
export function pathEdges(paths: InsightPath[] | undefined): ImpactEdge[] {
  const seen = new Map<string, ImpactEdge>();
  for (const p of paths ?? []) {
    p.steps.forEach((s, i) => {
      const prev = seen.get(s.edge_id);
      if (!prev || prev.order > i)
        seen.set(s.edge_id, {
          edgeId: s.edge_id,
          from: s.from,
          to: s.to,
          order: i,
        });
    });
  }
  return [...seen.values()].sort((a, b) => a.order - b.order);
}

export type Pos = { x: number; y: number };
export type Camera = { x: number; y: number; k: number };
/** A rectangle in stage pixels (origin at the stage's top-left). */
export type Rect = { left: number; top: number; right: number; bottom: number };

/** Screen-pixel allowance around the framed nodes for their labels (labels sit below and spread sideways). */
const LABEL_PAD = { x: 78, top: 28, bottom: 42 };

/**
 * Fit a set of points into a visible region of a w×h stage (viewBox origin at the stage centre).
 * Returns the camera and the zoom it reached, so callers can pick the best of several regions.
 */
export function fitCamera(points: Pos[], w: number, h: number, region: Rect, maxK = 1.2): Camera {
  if (!points.length || w <= 0 || h <= 0) return { x: 0, y: 0, k: 1 };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const availW = Math.max(60, region.right - region.left - 2 * LABEL_PAD.x);
  const availH = Math.max(60, region.bottom - region.top - LABEL_PAD.top - LABEL_PAD.bottom);
  const k = Math.max(0.35, Math.min(maxK, availW / Math.max(1, maxX - minX), availH / Math.max(1, maxY - minY)));
  // centre of the usable area, in viewBox coordinates
  const cx = region.left + LABEL_PAD.x + availW / 2 - w / 2;
  const cy = region.top + LABEL_PAD.top + availH / 2 - h / 2;
  return { x: cx - ((minX + maxX) / 2) * k, y: cy - ((minY + maxY) / 2) * k, k };
}

/** Pick the visible region that frames the points largest. */
export function bestFit(points: Pos[], w: number, h: number, regions: Rect[], maxK: number): Camera {
  let best: Camera | null = null;
  for (const r of regions) {
    const c = fitCamera(points, w, h, r, maxK);
    if (!best || c.k > best.k + 0.001) best = c;
  }
  return best ?? { x: 0, y: 0, k: 1 };
}

/** Approximate rendered label width (Space Grotesk 11px / JetBrains Mono 9.5px). */
export const labelWidth = (text: string, mono: boolean) => text.length * (mono ? 5.95 : 6.3);

export function provenanceLabel(p: Provenance | undefined): {
  live: boolean;
  text: string;
} {
  if (!p) return { live: false, text: "Awaiting source" };
  return p.source === "snowflake"
    ? { live: true, text: "Live · Snowflake" }
    : { live: false, text: "Fixture data · not live" };
}

export const shortTime = (iso: string | undefined) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

export type GraphData = { nodes: NodeOut[]; edges: EdgeOut[] };
