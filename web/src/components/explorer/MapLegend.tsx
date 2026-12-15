"use client";

import { Panel } from "@xyflow/react";
import { ChevronDown, Eye, EyeOff } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import { CLASS_MEANING, relationshipMeaning } from "@/lib/graph/legend";
import { visualFor } from "@/lib/graph/visual";

import { useMotionPresets } from "../ui/canvas";
import { cx } from "../ui/cx";
import { ClassBadge } from "./ClassBadge";

export interface LegendClass { className: string; count: number }
export interface LegendRelationship { key: string; label: string; count: number; mapped: boolean }

function LineSample({ dashed, tone = "edge" }: { dashed?: boolean; tone?: "edge" | "inferred" }) {
  return (
    <svg width="22" height="8" viewBox="0 0 22 8" aria-hidden className="shrink-0">
      <line x1="1" y1="4" x2="21" y2="4" strokeWidth="2" strokeLinecap="round" strokeDasharray={dashed ? "4 3" : undefined}
        style={{ stroke: tone === "inferred" ? "var(--magenta)" : "var(--text-muted)" }} />
    </svg>
  );
}

/**
 * The map's key, overlaid on the canvas. Each class is a toggle that shows or hides it, with its
 * count; each relationship type is a toggle with its plain meaning. Rendered after the graph in
 * DOM order so keyboard users reach the entities first.
 */
export function MapLegend({ classes, hiddenClasses, onToggleClass, relationships, hiddenRelationships, onToggleRelationship, inferredCount, simple, compact }: {
  classes: LegendClass[];
  hiddenClasses: string[];
  onToggleClass: (c: string) => void;
  relationships: LegendRelationship[];
  hiddenRelationships: string[];
  onToggleRelationship: (k: string) => void;
  /** Number of inferred links drawn, or null when inferred relationships are off. */
  inferredCount: number | null;
  simple: boolean;
  compact?: boolean;
}) {
  const [keyOpen, setKeyOpen] = useState(false);
  const { fade, reduce } = useMotionPresets();
  const chip = "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium transition-[background,border-color,color,opacity] duration-150";
  return (
    <Panel position="bottom-left" className="nopan nowheel nodrag !m-3 max-w-[calc(100%-88px)]">
      <AnimatePresence initial={false}>
        {keyOpen && (
          <motion.div
            id="rv-map-key"
            initial={reduce ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={fade}
            className="rv-glass mb-2 max-h-[46vh] w-[min(360px,100%)] overflow-y-auto rounded-[16px] border border-hairline p-3.5 text-[12.5px] shadow-[var(--shadow-3)]"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">What you are looking at</p>
            <ul className="mt-2 space-y-2">
              {classes.map((c) => (
                <li key={c.className} className="flex items-start gap-2.5">
                  <ClassBadge cls={c.className} size={22} />
                  <span className="min-w-0">
                    <span className="font-medium text-ink">{visualFor(c.className).label}</span>
                    <span className="block text-muted">{CLASS_MEANING[c.className] ?? "An entity class in the ontology"}{c.className === "Incident" && simple ? ". In Simple view they show as alert badges on the applications they affect." : ""}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">How things connect</p>
            <ul className="mt-2 space-y-1.5">
              {relationships.map((r) => (
                <li key={r.key} className="flex items-start gap-2.5">
                  <span className="mt-1.5"><LineSample /></span>
                  <span><span className="font-medium text-ink">{r.label}</span>{" "}
                    <span className="text-muted">{relationshipMeaning(r.key) ?? (r.mapped ? "A recorded relationship" : "Recorded with a code the ontology doesn't define, so it isn't interpreted")}</span>
                  </span>
                </li>
              ))}
              <li className="flex items-start gap-2.5">
                <span className="mt-1.5"><LineSample /></span>
                <span className="text-muted"><span className="font-medium text-ink">Solid line</span> recorded in your data, with the row it came from</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-1.5"><LineSample dashed tone="inferred" /></span>
                <span className="text-muted"><span className="font-medium text-ink">Dashed line</span> inferred by an ontology rule, with its proof{inferredCount === null ? " (turn on Show inferred)" : ""}</span>
              </li>
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
      <div className={cx("rv-glass flex max-w-full flex-col gap-1.5 rounded-[18px] border border-hairline p-1.5 shadow-[var(--shadow-2)]", compact && "max-w-[min(100%,560px)]")}>
        <div role="group" aria-label="Show or hide classes" className="flex gap-1.5 overflow-x-auto">
          {classes.map((c) => {
            const on = !hiddenClasses.includes(c.className);
            const label = visualFor(c.className).label;
            return (
              <button
                key={c.className}
                type="button"
                aria-pressed={on}
                title={`${on ? "Hide" : "Show"} ${label.toLowerCase()} entities. ${CLASS_MEANING[c.className] ?? ""}`}
                onClick={() => onToggleClass(c.className)}
                className={cx(chip, on ? "border-hairline bg-panel text-ink hover:border-hairline-strong" : "border-dashed border-hairline bg-transparent text-muted")}
              >
                <span className={cx(!on && "opacity-40 grayscale")}><ClassBadge cls={c.className} size={18} /></span>
                {label}
                <span className="tnum text-muted">{c.count}</span>
                {on ? <Eye size={12} aria-hidden className="text-faint" /> : <EyeOff size={12} aria-hidden />}
              </button>
            );
          })}
          <button type="button" aria-expanded={keyOpen} aria-controls="rv-map-key" onClick={() => setKeyOpen((o) => !o)}
            className={cx(chip, "border-transparent text-accent hover:bg-accent-soft")}>
            Key <ChevronDown size={13} aria-hidden className={cx("transition-transform", keyOpen && "rotate-180")} />
          </button>
        </div>
        {relationships.length > 0 && (
          <div role="group" aria-label="Show or hide relationship types" className="flex gap-1.5 overflow-x-auto">
            {relationships.map((r) => {
              const on = !hiddenRelationships.includes(r.key);
              return (
                <button
                  key={r.key}
                  type="button"
                  aria-pressed={on}
                  title={relationshipMeaning(r.key) ?? r.label}
                  onClick={() => onToggleRelationship(r.key)}
                  className={cx(chip, "h-7 text-[11.5px]", on ? "border-hairline bg-panel text-body hover:border-hairline-strong" : "border-dashed border-hairline text-muted line-through")}
                >
                  <LineSample />
                  {r.label}
                  {!r.mapped && <span className="text-warning">unmapped</span>}
                  <span className="tnum text-muted">{r.count}</span>
                </button>
              );
            })}
            {inferredCount !== null && (
              <span className={cx(chip, "h-7 border-dashed border-[color:var(--magenta)] text-[11.5px] italic text-magenta-ink")}>
                <LineSample dashed tone="inferred" /> inferred <span className="tnum not-italic">{inferredCount}</span>
              </span>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}
