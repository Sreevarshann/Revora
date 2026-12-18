"use client";

import { ArrowRight, Route } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";

import { useGraph, useInsight } from "@/lib/api/hooks";
import type { IncidentImpact } from "@/lib/api/types";

import { ClassBadge } from "../explorer/ClassBadge";
import { SubHeading } from "../governance/ui";
import { Evidence, Segmented, Term, useMotionPresets } from "../ui/canvas";
import { Chip, LoadingBlock, Mono } from "../ui/primitives";
import { ErrorState, ProvenanceBar } from "../ui/states";

import { Chapter, TryIt } from "./Chapter";
import { localId } from "./lab";

export function TraversalChapter() {
  const g = useGraph();
  const incidents = (g.data?.nodes ?? []).filter((n) => n.class_name === "Incident").sort((a, b) => a.entity_id.localeCompare(b.entity_id));
  const [chosen, setChosen] = useState<string | null>(null);
  const id = chosen ?? incidents.find((n) => String(n.attributes?.SEVERITY ?? "").toUpperCase() === "CRITICAL")?.id ?? incidents[0]?.id ?? null;
  const q = useInsight<IncidentImpact>(id ? "incident" : null, id);
  const { reduce } = useMotionPresets();
  const d = q.data;
  const counts = d
    ? [
        { label: "applications affected", n: d.affected_applications.length },
        { label: "cloud resources involved", n: d.related_resources.length },
        { label: "departments exposed", n: d.owning_departments.length },
        { label: "dependent applications", n: d.dependent_applications.length },
      ]
    : [];
  return (
    <Chapter
      id="traversal"
      number={6}
      title="Traversal and business impact"
      icon={<Route size={15} />}
      guided={
        <>
          Once facts are connected, you can follow them. Start at an incident, follow <em>affects</em> to the application, <em>runs on</em> to its servers and{" "}
          <em>owned by</em> to the department responsible. Walking the graph hop by hop like this is traversal, and the answer is the incident&rsquo;s{" "}
          <Term id="impact">business impact</Term>, with the source row behind every step.
        </>
      }
      expert={
        <>
          Bounded path search over the typed entity graph: <Mono>affects</Mono> from the incident, then <Mono>runsOn</Mono>, <Mono>ownedBy</Mono> (or inverse{" "}
          <Mono>owns</Mono>) and incoming <Mono>dependsOn</Mono> from each affected application. Every step cites its evidence (foreign key or{" "}
          <Mono>ENTITY_RELATIONSHIPS</Mono> row).
        </>
      }
    >
      <TryIt>Pick an incident and follow it</TryIt>
      {incidents.length > 0 && id && (
        <Segmented label="Incident" size="sm" value={id} onChange={setChosen} options={incidents.map((n) => ({ value: n.id, label: n.entity_id, title: n.label }))} className="flex-wrap" />
      )}
      <div aria-live="polite" className="space-y-4">
        {(g.isLoading || q.isLoading) && <LoadingBlock label="Following the links" rows={3} />}
        {g.error && <ErrorState error={g.error} onRetry={() => void g.refetch()} />}
        {q.error && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
        {d && (
          <>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {counts.map((c) => (
                <div key={c.label} className="rounded-[14px] bg-recessed p-3">
                  <dt className="text-[13px] text-muted">{c.label}</dt>
                  <dd className="tnum mt-0.5 font-display text-[22px] font-semibold text-ink">{c.n}</dd>
                </div>
              ))}
            </dl>
            <ol className="space-y-3">
              {d.paths.map((p, pi) => (
                <li key={`${p.purpose}-${pi}`} className="rounded-[16px] bg-recessed p-3.5">
                  <SubHeading>{p.purpose}</SubHeading>
                  <ol className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-2" aria-label={`Path to ${p.purpose}`}>
                    {p.steps.map((s, si) => {
                      const [fromCls] = s.from.split(":");
                      const [toCls] = s.to.split(":");
                      return (
                        <motion.li
                          key={s.edge_id + si}
                          initial={reduce ? false : { opacity: 0, x: -8 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ duration: 0.3, delay: reduce ? 0 : 0.12 * si + 0.05 * pi }}
                          className="flex items-center gap-1.5 text-[14px]"
                        >
                          {si === 0 && (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-panel py-1 pl-1 pr-2.5 shadow-[var(--shadow-1)]">
                              <ClassBadge cls={fromCls} size={22} /> {localId(s.from)}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 text-muted">
                            <ArrowRight size={13} aria-hidden /> <span className="text-[13px]">{s.statement.match(/—(.+?)→/)?.[1] ?? "links to"}</span> <ArrowRight size={13} aria-hidden />
                          </span>
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-panel py-1 pl-1 pr-2.5 font-medium text-ink shadow-[var(--shadow-1)]">
                            <ClassBadge cls={toCls} size={22} /> {s.statement.split("→ ").pop()?.replace(/\s*\(\w+\)$/, "") ?? localId(s.to)}
                          </span>
                        </motion.li>
                      );
                    })}
                  </ol>
                  <p className="mt-2 flex flex-wrap gap-1.5">
                    {[...new Set(p.steps.flatMap((s) => s.evidence.map((e) => e.source + (e.detail ? ` · ${e.detail}` : ""))))].map((e) => (
                      <Chip key={e}>
                        {/* Source ids can be longer than a phone is wide: let them wrap. */}
                        <Mono className="whitespace-normal [overflow-wrap:anywhere]">{e}</Mono>
                      </Chip>
                    ))}
                  </p>
                </li>
              ))}
            </ol>
            <Evidence title="How the impact is calculated" summary={d.semantic_metric ?? undefined}>
              <ul className="list-disc space-y-1 pl-5 text-[13.5px]">
                {d.calculation.map((c) => <li key={c}>{c}</li>)}
              </ul>
              {(d.data_gaps?.length ?? 0) > 0 && <p className="mt-2 text-[13px] text-warning">Data gaps: {d.data_gaps?.join("; ")}</p>}
              <ProvenanceBar provenance={d.provenance} compact className="mt-2" />
            </Evidence>
            <p className="text-[14px]">
              <Link href={`/intelligence?entity=${encodeURIComponent(d.subject.id)}`} className="inline-flex items-center gap-1 font-medium text-accent hover:underline">
                Open the full impact investigation <ArrowRight size={13} aria-hidden />
              </Link>
            </p>
          </>
        )}
      </div>
    </Chapter>
  );
}
