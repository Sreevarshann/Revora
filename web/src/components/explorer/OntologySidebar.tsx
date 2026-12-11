"use client";

import { ChevronRight } from "lucide-react";

import type { OntologyClass, EdgeOut } from "@/lib/api/types";
import { relKey } from "@/lib/graph/state";
import { visualFor } from "@/lib/graph/visual";

function ClassRow({ cls, byName, depth, hidden, onToggle }: {
  cls: OntologyClass;
  byName: Map<string, OntologyClass>;
  depth: number;
  hidden: string[];
  onToggle: (name: string) => void;
}) {
  const concrete = Boolean(cls.source_table);
  const isHidden = concrete && hidden.includes(cls.name);
  return (
    <li>
      <div className="flex items-center gap-1.5 py-0.5" style={{ paddingLeft: depth * 14 }}>
        {cls.children.length > 0 ? <ChevronRight size={12} className="rotate-90 text-faint" aria-hidden /> : <span className="w-3" />}
        {concrete ? (
          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5">
            <input type="checkbox" checked={!isHidden} onChange={() => onToggle(cls.name)} className="accent-[var(--accent)]" />
            <span aria-hidden className="w-3.5 text-center text-[11px] text-muted">{visualFor(cls.name).glyph}</span>
            <span className={`truncate text-[13px] ${isHidden ? "text-faint line-through" : "text-ink"}`}>{cls.label}</span>
          </label>
        ) : (
          <span className="flex-1 truncate text-[13px] italic text-muted" title="Abstract class: no source table">{cls.label}</span>
        )}
        <span className="tnum text-[11.5px] text-muted" title={concrete ? "Instances" : "Instances including subclasses"}>
          {cls.total_instances ?? "–"}
        </span>
      </div>
      {cls.children.length > 0 && (
        <ul>
          {cls.children.map((c) => byName.get(c)).filter(Boolean).map((c) => (
            <ClassRow key={c!.name} cls={c!} byName={byName} depth={depth + 1} hidden={hidden} onToggle={onToggle} />
          ))}
        </ul>
      )}
    </li>
  );
}

export function ClassTree({ classes, roots, hidden, onToggle }: {
  classes: OntologyClass[];
  roots: string[];
  hidden: string[];
  onToggle: (name: string) => void;
}) {
  const byName = new Map(classes.map((c) => [c.name, c]));
  return (
    <ul aria-label="Ontology class hierarchy">
      {roots.map((r) => byName.get(r)).filter(Boolean).map((c) => (
        <ClassRow key={c!.name} cls={c!} byName={byName} depth={0} hidden={hidden} onToggle={onToggle} />
      ))}
    </ul>
  );
}

export function RelationshipFilter({ edges, hidden, onToggle }: {
  edges: EdgeOut[];
  hidden: string[];
  onToggle: (key: string) => void;
}) {
  const counts = new Map<string, { label: string; count: number; mapped: boolean }>();
  for (const e of edges) {
    const k = relKey(e);
    const cur = counts.get(k) ?? { label: e.label, count: 0, mapped: Boolean(e.property) };
    cur.count += 1;
    counts.set(k, cur);
  }
  if (counts.size === 0) return <p className="text-[12px] text-muted">No relationships loaded.</p>;
  return (
    <ul aria-label="Relationship types" className="space-y-0.5">
      {[...counts.entries()].sort((a, b) => b[1].count - a[1].count).map(([k, v]) => (
        <li key={k}>
          <label className="flex cursor-pointer items-center gap-2 py-0.5 text-[13px]">
            <input type="checkbox" checked={!hidden.includes(k)} onChange={() => onToggle(k)} className="accent-[var(--accent)]" />
            <span className={`flex-1 truncate ${hidden.includes(k) ? "text-faint line-through" : "text-ink"}`}>{v.label}</span>
            {!v.mapped && <span className="text-[10.5px] text-warning" title="No ontology property maps this relationship code">unmapped</span>}
            <span className="tnum text-[11.5px] text-muted">{v.count}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}
