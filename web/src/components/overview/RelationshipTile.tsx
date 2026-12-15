"use client";

import { ArrowRight, GitBranch } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useId, useMemo } from "react";

import { useGraph, useIncidents } from "@/lib/api/hooks";

import { ByMode, GuidedNote, Term, Tile, useMotionPresets } from "../ui/canvas";
import { LoadingBlock } from "../ui/primitives";
import { ErrorState, ProvenanceBar } from "../ui/states";
import { indexGraph, lensLinks, orderColumns } from "./derive";
import { curve, useAnchors } from "./useAnchors";

const LENS = ["Department", "Application", "CloudResource"] as const;
const CLASS_VAR: Record<string, string> = {
  Department: "var(--class-department)",
  Application: "var(--class-application)",
  CloudResource: "var(--class-resource)",
  Incident: "var(--class-incident)",
};
const PLURAL: Record<string, [string, string]> = {
  Department: ["department", "departments"],
  Application: ["application", "applications"],
  CloudResource: ["cloud resource", "cloud resources"],
  Incident: ["incident", "incidents"],
};
const plural = (cls: string, n: number) => (n === 1 ? PLURAL[cls][0] : PLURAL[cls][1]);

/** A compact, live slice of the relationship map: departments → applications → cloud resources. */
export function RelationshipTile() {
  const graph = useGraph();
  const incidents = useIncidents();
  const { reduce } = useMotionPresets();
  const gradId = `ov-lens-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;

  const ix = useMemo(() => (graph.data ? indexGraph(graph.data) : null), [graph.data]);
  const cols = useMemo(() => (ix ? orderColumns(ix, LENS) : []), [ix]);
  const links = useMemo(() => (ix ? lensLinks(ix, cols) : []), [ix, cols]);
  const alerting = useMemo(() => {
    if (incidents.data) return new Set(incidents.data.incidents.filter((i) => i.unresolved).map((i) => `Application:${i.application_id}`));
    if (!ix) return new Set<string>();
    // Without the incident list, fall back to the graph's own incident status attributes.
    const open = (id: string) => !["RESOLVED", "CLOSED"].includes(String(ix.byId.get(id)?.attributes?.STATUS ?? "").toUpperCase());
    return new Set(ix.edges.filter((e) => e.property === "affects" && open(e.source)).map((e) => e.target));
  }, [incidents.data, ix]);
  const { containerRef, register, m } = useAnchors(cols);

  const alertLabels = cols[1]?.filter((n) => alerting.has(n.id)).map((n) => n.label) ?? [];

  return (
    <Tile
      className="h-full"
      eyebrow="Explore"
      icon={<GitBranch size={15} />}
      title={<ByMode guided="How it all fits together" expert="Ontology lens" />}
      actions={
        <Link href="/explorer" className="inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-[12.5px] font-medium text-accent hover:bg-accent-soft sm:min-h-8">
          Open the map <ArrowRight size={13} aria-hidden />
        </Link>
      }
      bodyClassName="flex flex-col"
    >
      <p className="text-[13.5px] leading-relaxed text-body">
        Revora&rsquo;s <Term id="ontology">ontology</Term> says a department owns applications and each application runs on cloud
        resources. Here is that structure filled with live records.
      </p>
      {graph.isLoading && <div className="mt-4"><LoadingBlock label="Loading the relationship map" rows={5} /></div>}
      {graph.error && <div className="mt-4"><ErrorState error={graph.error} compact onRetry={() => void graph.refetch()} /></div>}
      {ix && graph.data && (
        <>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-body" aria-label="What the map contains">
            {(["Department", "Application", "CloudResource", "Incident"] as const).map((c) => {
              const n = ix.byClass.get(c)?.length ?? 0;
              return (
                <li key={c} className="flex items-center gap-1.5">
                  <span aria-hidden className="size-2 rounded-full" style={{ background: CLASS_VAR[c] }} />
                  <span className="tnum font-semibold text-ink">{n}</span> {plural(c, n)}
                </li>
              );
            })}
            <li className="text-muted">· {ix.edges.length} relationships</li>
          </ul>

          <p className="sr-only">
            {cols[0]?.length ?? 0} departments own {cols[1]?.length ?? 0} applications, which run on {cols[2]?.length ?? 0} cloud resources.
            {alertLabels.length ? ` Applications with an open incident: ${alertLabels.join(", ")}.` : " No application has an open incident."}
          </p>

          <div aria-hidden className="mt-4 grid grid-cols-3 gap-x-4 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted sm:gap-x-8 md:gap-x-12">
            <span>Departments</span>
            <span>Applications</span>
            <span>Cloud resources</span>
          </div>
          <div ref={containerRef} aria-hidden className="relative mt-2 grid min-h-[220px] flex-1 grid-cols-3 gap-x-4 sm:gap-x-8 md:gap-x-12">
            {m && (
              <svg className="pointer-events-none absolute inset-0 overflow-visible" width={m.w} height={m.h} viewBox={`0 0 ${m.w} ${m.h}`}>
                <defs>
                  <linearGradient id={gradId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={m.w} y2="0">
                    <stop offset="0%" style={{ stopColor: "var(--indigo)" }} />
                    <stop offset="55%" style={{ stopColor: "var(--magenta)" }} />
                    <stop offset="100%" style={{ stopColor: "var(--amber)" }} />
                  </linearGradient>
                </defs>
                {links.map((l, i) => {
                  const a = m.at[l.from];
                  const b = m.at[l.to];
                  if (!a || !b) return null;
                  return (
                    <motion.path
                      key={l.id}
                      d={curve(a, b)}
                      fill="none"
                      stroke={`url(#${gradId})`}
                      strokeOpacity={0.85}
                      strokeWidth={1.6}
                      strokeLinecap="round"
                      initial={reduce ? false : { pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={reduce ? { duration: 0 } : { duration: 0.9, delay: 0.15 + 0.035 * i, ease: [0.16, 1, 0.3, 1] }}
                    />
                  );
                })}
              </svg>
            )}
            {cols.map((col, ci) => (
              <div key={LENS[ci]} className="relative flex min-w-0 flex-col justify-around gap-1.5">
                {col.map((n) => (
                  <span
                    key={n.id}
                    ref={register(n.id)}
                    className="relative flex items-start gap-1.5 rounded-[10px] border border-hairline bg-panel px-1.5 py-1 text-[10.5px] font-medium leading-tight text-ink shadow-[var(--shadow-1)] sm:px-2 sm:text-[12px]"
                  >
                    <span className="mt-[3px] size-[7px] shrink-0 rounded-full" style={{ background: CLASS_VAR[n.class_name] }} />
                    <span className="min-w-0 break-words">{n.label}</span>
                    {alerting.has(n.id) && (
                      <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-danger-fill" style={{ boxShadow: "0 0 0 2px var(--panel)" }} />
                    )}
                  </span>
                ))}
              </div>
            ))}
          </div>

          <GuidedNote className="mt-4">
            Read it left to right. Each line is a real relationship record. A <span className="font-medium text-danger">red dot</span> marks an
            application with an open incident.
          </GuidedNote>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <ProvenanceBar provenance={graph.data.provenance} compact />
            <span className="text-[11.5px] text-muted">
              <span aria-hidden className="mr-1 inline-block size-2 rounded-full bg-danger-fill align-middle" />
              open incident
            </span>
          </div>
        </>
      )}
    </Tile>
  );
}
