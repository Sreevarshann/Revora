/**
 * The Simple-mode hierarchy as an outline: Department → owned Applications → what each runs on.
 * Used on phones, where the three-column diagram can't be drawn at a readable size. Built only
 * from recorded edges; applications without a recorded owner are listed separately rather than
 * guessed into a department.
 */
import type { EdgeOut, NodeOut } from "@/lib/api/types";

export interface OutlineApp {
  app: NodeOut;
  runsOn: NodeOut[];
  dependsOn: NodeOut[];
}
export interface OutlineDept {
  dept: NodeOut;
  apps: OutlineApp[];
}
export interface Outline {
  departments: OutlineDept[];
  unowned: OutlineApp[];
  /** Cloud resources no visible application runs on. */
  unusedResources: NodeOut[];
}

const byLabel = (a: NodeOut, b: NodeOut) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id);

export function buildOutline(nodes: NodeOut[], edges: EdgeOut[]): Outline {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const of = (cls: string) => nodes.filter((n) => n.class_name === cls).sort(byLabel);
  const targets = (src: string, prop: string, cls: string) =>
    edges.filter((e) => e.source === src && e.property === prop).map((e) => byId.get(e.target))
      .filter((n): n is NodeOut => Boolean(n && n.class_name === cls))
      .filter((n, i, xs) => xs.findIndex((m) => m.id === n.id) === i)
      .sort(byLabel);

  const apps = of("Application").map((app) => ({
    app,
    owners: targets(app.id, "ownedBy", "Department"),
    runsOn: targets(app.id, "runsOn", "CloudResource"),
    dependsOn: targets(app.id, "dependsOn", "Application"),
  }));
  const strip = ({ app, runsOn, dependsOn }: (typeof apps)[number]): OutlineApp => ({ app, runsOn, dependsOn });
  const departments = of("Department").map((dept) => ({
    dept,
    apps: apps.filter((a) => a.owners.some((o) => o.id === dept.id)).map(strip),
  }));
  const used = new Set(apps.flatMap((a) => a.runsOn.map((r) => r.id)));
  return {
    departments,
    unowned: apps.filter((a) => a.owners.length === 0).map(strip),
    unusedResources: of("CloudResource").filter((r) => !used.has(r.id)),
  };
}
