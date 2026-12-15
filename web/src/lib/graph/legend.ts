/**
 * Plain-English legend for the relationship map, plus the worked example the Guided note uses.
 * Everything is derived from loaded nodes and edges; nothing is assumed about the data.
 */
import type { EdgeOut, NodeOut } from "@/lib/api/types";

import { isOpenIncident } from "./modes";
import { relKey } from "./state";

/** What each relationship means, in a sentence a newcomer can read. */
export const RELATIONSHIP_MEANING: Record<string, string> = {
  ownedBy: "An application belongs to the department responsible for it",
  owns: "A department is responsible for an application",
  runsOn: "An application is hosted on a cloud resource",
  hosts: "A cloud resource hosts an application",
  affects: "An incident is disrupting an application",
  affectedBy: "An application is disrupted by an incident",
  dependsOn: "An application needs another application to work",
};

export function relationshipMeaning(key: string): string | null {
  return RELATIONSHIP_MEANING[key] ?? null;
}

export const CLASS_ORDER = ["Department", "Application", "CloudResource", "Incident"];

/** What each class is, in one plain sentence. */
export const CLASS_MEANING: Record<string, string> = {
  Department: "A team that owns applications",
  Application: "A software service the business runs",
  CloudResource: "A server, database or queue an application runs on",
  Incident: "Something that went wrong and affects an application",
};

export function classCounts(nodes: readonly NodeOut[]): { className: string; count: number }[] {
  const m = new Map<string, number>();
  for (const n of nodes) m.set(n.class_name, (m.get(n.class_name) ?? 0) + 1);
  const rank = (c: string) => (CLASS_ORDER.indexOf(c) + 1 || 99);
  return [...m.entries()].map(([className, count]) => ({ className, count })).sort((a, b) => rank(a.className) - rank(b.className) || a.className.localeCompare(b.className));
}

export function relationshipCounts(edges: readonly EdgeOut[]): { key: string; label: string; count: number; mapped: boolean }[] {
  const m = new Map<string, { key: string; label: string; count: number; mapped: boolean }>();
  for (const e of edges) {
    const k = relKey(e);
    const cur = m.get(k) ?? { key: k, label: e.label, count: 0, mapped: Boolean(e.property) };
    cur.count += 1;
    m.set(k, cur);
  }
  return [...m.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export interface MapExample {
  department: NodeOut;
  application: NodeOut;
  resource: NodeOut | null;
  incident: NodeOut | null;
}

/**
 * A real chain from the data to explain how to read the map: a department, an application it
 * owns and what that runs on. Prefers an application with an open incident, then the most
 * connected one; ties break by name so the example is stable.
 */
export function mapExample(nodes: readonly NodeOut[], edges: readonly EdgeOut[]): MapExample | null {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const cands: (MapExample & { score: number })[] = [];
  for (const e of edges) {
    if (e.property !== "ownedBy") continue;
    const app = byId.get(e.source);
    const dept = byId.get(e.target);
    if (app?.class_name !== "Application" || dept?.class_name !== "Department") continue;
    const resource = edges
      .filter((x) => x.source === app.id && x.property === "runsOn")
      .map((x) => byId.get(x.target))
      .filter((n): n is NodeOut => n?.class_name === "CloudResource")
      .sort((a, b) => a.label.localeCompare(b.label))[0] ?? null;
    const incident = edges
      .filter((x) => x.target === app.id && x.property === "affects")
      .map((x) => byId.get(x.source))
      .filter((n): n is NodeOut => Boolean(n && isOpenIncident(n)))
      .sort((a, b) => a.label.localeCompare(b.label))[0] ?? null;
    cands.push({ department: dept, application: app, resource, incident, score: (incident ? 4 : 0) + (resource ? 2 : 0) });
  }
  cands.sort((a, b) => b.score - a.score || a.application.label.localeCompare(b.application.label));
  if (!cands.length) return null;
  const { score: _score, ...best } = cands[0];
  void _score;
  return best;
}
