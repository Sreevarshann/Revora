/**
 * Deterministic banded layout. Applications are the hub of the Revora graph, so:
 *   column 0: Departments (top band) and Incidents (bottom band), which only link to applications
 *   column 1: Applications
 *   column 2: Cloud resources
 *   column 3: anything else
 * Within a band, nodes are ordered by the barycentre of their neighbours (two sweeps),
 * so most edges run roughly horizontally. The same input always yields the same layout.
 */
export interface LayoutNode { id: string; className: string; label: string }
export interface LayoutEdge { source: string; target: string }
export interface Point { x: number; y: number }

const BANDS: Record<string, [column: number, band: number]> = {
  Department: [0, 0],
  Incident: [0, 1],
  Application: [1, 0],
  CloudResource: [2, 0],
};
/** Horizontal distance between columns: a node card plus room for relationship labels. */
export const COLUMN_GAP = 340;
/** Rendered size of an entity card (EntityNode); used to place edge labels and lane headings. */
export const NODE_W = 224;
export const NODE_H = 52;

/** Column a class is drawn in (left to right: organisation, applications, infrastructure). */
export function columnOf(className: string): number {
  return (BANDS[className] ?? [3, 0])[0];
}
/** Band a class sits in within its column (0: top band, 1: lower band). */
export function bandOf(className: string): number {
  return (BANDS[className] ?? [3, 0])[1];
}
export const ROW_GAP = 84;
/** Gap between two bands in one column, tall enough for the lower band's heading. */
export const BAND_GAP = 92;

export function layoutGraph(nodes: LayoutNode[], edges: LayoutEdge[]): Map<string, Point> {
  const groups = new Map<string, LayoutNode[]>();
  const key = (n: LayoutNode) => (BANDS[n.className] ?? [3, 0]).join(":");
  for (const n of [...nodes].sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id))) {
    const k = key(n);
    groups.set(k, [...(groups.get(k) ?? []), n]);
  }
  const nbrs = new Map<string, string[]>();
  for (const e of edges) {
    nbrs.set(e.source, [...(nbrs.get(e.source) ?? []), e.target]);
    nbrs.set(e.target, [...(nbrs.get(e.target) ?? []), e.source]);
  }
  const pos = new Map<string, Point>();
  const place = () => {
    const columns = new Map<number, string[]>();
    for (const k of [...groups.keys()].sort()) {
      const col = Number(k.split(":")[0]);
      columns.set(col, [...(columns.get(col) ?? []), k]);
    }
    for (const [col, keys] of columns) {
      let y = 0;
      for (const k of keys) {
        const band = groups.get(k)!;
        band.forEach((n, i) => pos.set(n.id, { x: col * COLUMN_GAP, y: y + i * ROW_GAP }));
        y += band.length * ROW_GAP + BAND_GAP;
      }
      // centre each column vertically around 0
      const ys = keys.flatMap((k) => groups.get(k)!.map((n) => pos.get(n.id)!.y));
      const mid = (Math.min(...ys) + Math.max(...ys)) / 2;
      for (const k of keys) for (const n of groups.get(k)!) pos.get(n.id)!.y -= mid;
    }
  };
  place();
  for (let sweep = 0; sweep < 2; sweep++) {
    for (const [k, band] of groups) {
      const bary = (n: LayoutNode) => {
        const ys = (nbrs.get(n.id) ?? []).map((m) => pos.get(m)?.y).filter((v): v is number => v !== undefined);
        return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : pos.get(n.id)!.y;
      };
      const scored = band.map((n) => [bary(n), n] as const);
      scored.sort((a, b) => a[0] - b[0] || a[1].label.localeCompare(b[1].label));
      groups.set(k, scored.map(([, n]) => n));
    }
    place();
  }
  return pos;
}
