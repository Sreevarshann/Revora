"use client";

import { TriangleAlert } from "lucide-react";

import type { EdgeOut, NodeOut } from "@/lib/api/types";
import { buildOutline, type OutlineApp } from "@/lib/graph/hierarchy";
import { alertText, type Alert } from "@/lib/graph/modes";
import { visualFor } from "@/lib/graph/visual";

import { ClassBadge } from "./ClassBadge";

/**
 * Phone rendering of Simple mode: the same Department → Application → Infrastructure hierarchy
 * as a nested list with readable text and 44px rows. Selecting a row opens the same inspector.
 */
export function HierarchyOutline({ nodes, edges, alerts, selected, onSelect }: {
  nodes: NodeOut[];
  edges: EdgeOut[];
  alerts: Map<string, Alert>;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const o = buildOutline(nodes, edges);
  const Row = ({ n, depth }: { n: NodeOut; depth: 0 | 1 | 2 }) => {
    const v = visualFor(n.class_name);
    const a = alerts.get(n.id);
    return (
      <button type="button" onClick={() => onSelect(n.id)} aria-current={selected === n.id ? "true" : undefined}
        aria-label={`${v.label} ${n.label}${a ? `, ${alertText(a)}` : ""}`}
        className={`flex min-h-11 w-full items-center gap-3 rounded-[12px] px-2 py-1 text-left transition-colors hover:bg-recessed ${selected === n.id ? "bg-accent-soft" : ""}`}>
        <ClassBadge cls={n.class_name} size={depth === 0 ? 30 : 26} />
        <span className="min-w-0 flex-1">
          <span className={`block truncate ${depth === 0 ? "text-[16px] font-semibold" : "text-[15px] font-medium"} text-ink`}>{n.label}</span>
          <span className="block text-[13px] text-muted">{v.label}</span>
        </span>
        {a && (
          <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[13px] font-semibold ${a.critical ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning"}`}>
            <TriangleAlert size={12} aria-hidden />{a.open}{a.critical ? " critical" : " open"}
          </span>
        )}
      </button>
    );
  };
  const App = ({ x }: { x: OutlineApp }) => (
    <li>
      <Row n={x.app} depth={1} />
      {(x.runsOn.length > 0 || x.dependsOn.length > 0) && (
        <ul className="ml-[18px] border-l border-hairline pl-2" aria-label={`${x.app.label} runs on`}>
          {x.runsOn.map((r) => <li key={r.id}><Row n={r} depth={2} /></li>)}
          {x.dependsOn.length > 0 && (
            <li className="px-2 py-1 text-[13.5px] text-muted">Depends on {x.dependsOn.map((d) => d.label).join(", ")}</li>
          )}
        </ul>
      )}
    </li>
  );
  return (
    <nav aria-label="Organisation hierarchy" className="h-full overflow-y-auto px-3 py-3">
      <p className="mb-3 px-2 text-[14px] text-muted">Departments, the applications they own, and what each runs on. Tap any row for details.</p>
      <ul className="space-y-4">
        {o.departments.map(({ dept, apps }) => (
          <li key={dept.id}>
            <Row n={dept} depth={0} />
            {apps.length > 0 ? (
              <ul className="ml-[18px] border-l border-hairline pl-2">{apps.map((x) => <App key={x.app.id} x={x} />)}</ul>
            ) : <p className="ml-[26px] text-[13.5px] text-muted">No applications recorded.</p>}
          </li>
        ))}
        {o.unowned.length > 0 && (
          <li>
            <p className="px-2 text-[14px] font-semibold text-warning">No recorded owner</p>
            <ul className="ml-[18px] border-l border-hairline pl-2">{o.unowned.map((x) => <App key={x.app.id} x={x} />)}</ul>
          </li>
        )}
        {o.unusedResources.length > 0 && (
          <li>
            <p className="px-2 text-[14px] font-semibold text-muted">Infrastructure with no recorded application</p>
            <ul className="ml-[18px] border-l border-hairline pl-2">{o.unusedResources.map((r) => <li key={r.id}><Row n={r} depth={2} /></li>)}</ul>
          </li>
        )}
      </ul>
    </nav>
  );
}
