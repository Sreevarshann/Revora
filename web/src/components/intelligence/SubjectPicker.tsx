"use client";

import { Search } from "lucide-react";
import { useId, useMemo, useState } from "react";

import type { GraphOut, IncidentList } from "@/lib/api/types";
import { useExperience } from "@/lib/experience";
import { visualFor } from "@/lib/graph/visual";

import { severityFill, severityInk } from "../ui/canvas";
import { cx } from "../ui/cx";
import { Chip, Skeleton } from "../ui/primitives";
import { ErrorState } from "../ui/states";
import { sortIncidents } from "./trace";

type Q<T> = { data?: T; isLoading: boolean; error: unknown };

const MAX_OTHERS = 14;

/** When an incident opened, in words a visitor reads at a glance. */
function opened(at: string | null | undefined): string | null {
  if (!at) return null;
  const d = new Date(at.includes("T") ? at : at.replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return at;
  return `opened ${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
}

/**
 * Choose what to investigate: open incidents as rich cards (most severe first), then
 * applications and departments from the relationship map, searchable by name.
 */
export function SubjectPicker({ incidents, graph, current, onPick }: {
  incidents: Q<IncidentList>;
  graph: Q<GraphOut>;
  current: string | null;
  onPick: (id: string) => void;
}) {
  const { expert } = useExperience();
  const [showResolved, setShowResolved] = useState(false);
  const [q, setQ] = useState("");
  const searchId = useId();
  const labels = useMemo(() => new Map((graph.data?.nodes ?? []).map((n) => [n.id, n.label])), [graph.data]);
  const sorted = useMemo(() => sortIncidents(incidents.data?.incidents ?? []), [incidents.data]);
  const open = sorted.filter((i) => i.unresolved);
  const resolved = sorted.filter((i) => !i.unresolved);
  const shown = showResolved ? sorted : open;

  const others = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (graph.data?.nodes ?? [])
      .filter((n) => n.class_name === "Application" || n.class_name === "Department")
      .filter((n) => !term || n.label.toLowerCase().includes(term) || n.id.toLowerCase().includes(term))
      .sort((a, b) => a.class_name.localeCompare(b.class_name) || a.label.localeCompare(b.label));
  }, [graph.data, q]);

  return (
    <div className="space-y-5">
      <div>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
            Open incidents{incidents.data ? <span className="tnum"> · {open.length}</span> : null}
          </p>
          {resolved.length > 0 && (
            <button type="button" onClick={() => setShowResolved((s) => !s)} aria-expanded={showResolved} className="rounded-full px-2 py-1 text-[12px] font-medium text-accent hover:bg-accent-soft">
              {showResolved ? "Hide resolved" : `Show ${resolved.length} resolved`}
            </button>
          )}
        </div>
        {incidents.isLoading ? (
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4" aria-hidden>
            {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[92px] rounded-[14px]" />)}
          </div>
        ) : incidents.error ? (
          <ErrorState error={incidents.error} compact />
        ) : shown.length === 0 ? (
          <p className="rounded-[14px] bg-recessed px-3.5 py-3 text-[13px] text-muted">No open incidents right now. Pick an application or department below.</p>
        ) : (
          <ul className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4" aria-label="Incidents">
            {shown.map((i) => {
              const id = `Incident:${i.incident_id}`;
              const on = current === id;
              const name = labels.get(id);
              const app = i.application_id ? labels.get(`Application:${i.application_id}`) ?? i.application_id : null;
              return (
                <li key={i.incident_id} className="min-w-0">
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => onPick(id)}
                    className={cx(
                      "relative flex h-full min-h-11 w-full min-w-0 flex-col gap-1.5 overflow-hidden rounded-[14px] border bg-panel px-3.5 py-3 text-left shadow-[var(--shadow-1)] transition-[box-shadow,border-color,transform] duration-200 hover:-translate-y-px hover:shadow-[var(--shadow-2)]",
                      on ? "border-accent-fill ring-2 ring-accent-fill/25" : "border-hairline hover:border-hairline-strong",
                      !i.unresolved && "opacity-80",
                    )}
                  >
                    <span aria-hidden className="absolute inset-y-0 left-0 w-[3px]" style={{ background: severityFill(i.severity) }} />
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold uppercase tracking-[0.06em]" style={{ color: severityInk(i.severity) }}>
                        <span aria-hidden className="size-1.5 rounded-full" style={{ background: severityFill(i.severity) }} />
                        {i.severity ?? "Unknown"}
                      </span>
                      <span className="flex-1" />
                      <Chip tone={i.unresolved ? "warning" : "verified"}>{i.status ?? "No status"}</Chip>
                    </span>
                    <span className="block min-w-0 truncate text-[13.5px] font-medium text-ink">{name && name !== i.incident_id ? name : i.incident_id}</span>
                    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-[12px] text-muted">
                      {(expert || (name && name !== i.incident_id)) && <span className="font-mono text-[11.5px]">{i.incident_id}</span>}
                      {app && <span className="min-w-0 truncate">affects <span className="text-body">{app}</span></span>}
                      {opened(i.opened_at) && <span>· {opened(i.opened_at)}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <label htmlFor={searchId} className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
            Or an application or department
          </label>
          <div className="relative w-full sm:w-72">
            <Search size={14} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              id={searchId}
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by name"
              className="h-10 w-full rounded-full border border-hairline bg-panel pl-8 pr-3 text-[13px] text-ink shadow-[var(--shadow-1)] placeholder:text-muted"
            />
          </div>
        </div>
        {graph.isLoading ? (
          <div className="flex flex-wrap gap-2" aria-hidden>{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-9 w-32 rounded-full" />)}</div>
        ) : graph.error ? (
          <ErrorState error={graph.error} compact />
        ) : others.length === 0 ? (
          <p className="text-[13px] text-muted">Nothing matches “{q}”.</p>
        ) : (
          <>
            <ul className="flex flex-wrap gap-2" aria-label="Applications and departments">
              {others.slice(0, MAX_OTHERS).map((n) => {
                const v = visualFor(n.class_name);
                const on = current === n.id;
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      aria-label={`${n.label}, ${v.label}`}
                      onClick={() => onPick(n.id)}
                      className={cx(
                        "inline-flex min-h-11 items-center gap-2 rounded-full border px-3.5 text-[13px] font-medium transition-colors sm:min-h-9",
                        on ? "border-accent-fill bg-accent-soft text-accent" : "border-hairline bg-panel text-ink hover:border-hairline-strong hover:bg-recessed",
                      )}
                    >
                      <span aria-hidden style={{ color: v.hue }}>{v.glyph}</span>
                      {n.label}
                    </button>
                  </li>
                );
              })}
            </ul>
            {others.length > MAX_OTHERS && <p className="mt-2 text-[12px] text-muted">{others.length - MAX_OTHERS} more; type to narrow the list.</p>}
          </>
        )}
      </div>
    </div>
  );
}
