/**
 * Relationship-label collision handling for the diagram. Labels sit at the middle of their
 * edge; when two would overlap, the lower-priority one is collapsed (it reappears on hover or
 * selection). Deterministic: the same input always keeps the same labels.
 */
import { NODE_H, NODE_W, type Point } from "./layout";

export interface LabelCandidate {
  id: string;
  text: string;
  /** Higher wins. Selection and path labels outrank everything else. */
  priority: number;
  x: number;
  y: number;
}

const CHAR_W = 6.2; // 11px Geist, average advance
const PAD_X = 14;
export const LABEL_H = 20;

export function labelBox(c: Pick<LabelCandidate, "text" | "x" | "y">) {
  const w = c.text.length * CHAR_W + PAD_X;
  return { x0: c.x - w / 2, x1: c.x + w / 2, y0: c.y - LABEL_H / 2, y1: c.y + LABEL_H / 2 };
}

const overlaps = (a: ReturnType<typeof labelBox>, b: ReturnType<typeof labelBox>) =>
  a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Ids of the labels that can be drawn without overlapping a higher-priority label. */
export function visibleLabels(cands: LabelCandidate[], gap = 2): Set<string> {
  const order = [...cands].sort((a, b) => b.priority - a.priority || a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));
  const kept: ReturnType<typeof labelBox>[] = [];
  const out = new Set<string>();
  for (const c of order) {
    const b0 = labelBox(c);
    const b = { x0: b0.x0 - gap, x1: b0.x1 + gap, y0: b0.y0 - gap, y1: b0.y1 + gap };
    if (kept.some((k) => overlaps(k, b))) continue;
    kept.push(b);
    out.add(c.id);
  }
  return out;
}

/**
 * Where React Flow puts a bezier edge's label: halfway between the source's right handle
 * and the target's left handle. `from`/`to` are the drawn direction (left to right).
 */
export function edgeMidpoint(from: Point, to: Point): Point {
  const sx = from.x + NODE_W;
  const sy = from.y + NODE_H / 2;
  const tx = to.x;
  const ty = to.y + NODE_H / 2;
  return { x: (sx + tx) / 2, y: (sy + ty) / 2 };
}
