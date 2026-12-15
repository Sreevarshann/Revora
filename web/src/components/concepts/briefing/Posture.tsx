"use client";

import clsx from "clsx";
import { motion, useReducedMotion } from "motion/react";
import { useId } from "react";

import { useGraph, useIncidents, useIncidentSummary } from "@/lib/api/hooks";

import { attr, bySeverity, cap, errorText, fmtDate, nodeIndex, plural, severityColor, words, Words } from "./lib";
import { Chapter, CountUp, EASE, Fn, MONO, Pending, Reveal, SERIF, Stamp, Unavailable, type Source } from "./ui";

const CH = "posture";

/** Builds the two-sentence headline from live counts, e.g. "Four incidents are open. Two are critical." */
export function headline(open: number, critical: number): [string, string] {
  const first = open === 0 ? "No incidents are open." : `${Words(open)} ${plural(open, "incident is", "incidents are")} open.`;
  let second = "";
  if (open > 0) {
    if (critical === 0) second = open === 1 ? "It is not critical." : "None is critical.";
    else if (critical === open) second = open === 1 ? "It is critical." : open === 2 ? "Both are critical." : `All ${words(open)} are critical.`;
    else second = `${Words(critical)} ${plural(critical, "is", "are")} critical.`;
  }
  return [first, second];
}

export function Posture() {
  const summary = useIncidentSummary();
  const list = useIncidents();
  const graph = useGraph(500);
  const reduce = useReducedMotion();
  const hatch = useId().replace(/:/g, "");

  const m = summary.data?.metrics;
  const sources: Source[] = [
    {
      label: "SERVICE_HEALTH_V2 metric expressions, computed on REVORA_DB.CORE.INCIDENTS",
      detail: summary.data ? `${summary.data.semantic_model}. ${summary.data.computation === "core_sql" ? "CORE calculation." : "Fixture calculation."}` : undefined,
      queryIds: summary.data?.provenance.query_ids,
    },
    {
      label: "Incident register",
      detail: list.data ? list.data.provenance.objects.join(", ") : undefined,
      queryIds: list.data?.provenance.query_ids,
    },
    {
      label: "Ontology graph (incident titles and applications)",
      detail: graph.data ? graph.data.provenance.objects.join(", ") : undefined,
      queryIds: graph.data?.provenance.query_ids,
    },
  ];

  if (summary.isPending) {
    return (
      <Chapter id={CH} num="1" kicker="Today’s posture" title="Reading the incident register…">
        <Pending label="Counting incidents in Snowflake" />
      </Chapter>
    );
  }
  if (summary.isError || !m) {
    return (
      <Chapter id={CH} num="1" kicker="Today’s posture" title="The posture could not be read.">
        <Unavailable what="the governed incident summary" error={errorText(summary.error)} />
      </Chapter>
    );
  }

  const open = m.unresolved_incidents ?? 0;
  const critical = m.unresolved_critical_incidents ?? 0;
  const total = m.total_incidents ?? 0;
  const resolved = m.resolved_incidents ?? 0;
  const [h1, h2] = headline(open, critical);

  const nodes = nodeIndex(graph.data);
  const incidents = [...(list.data?.incidents ?? [])].sort((a, b) => Number(b.unresolved) - Number(a.unresolved) || bySeverity(a, b));
  const openOnes = incidents.filter((i) => i.unresolved);
  const oldest = [...openOnes].sort((a, b) => (a.opened_at ?? "").localeCompare(b.opened_at ?? ""))[0];

  const figures = [
    { value: open, label: "Open", line: `${cap(plural(open, "incident remains", "incidents remain"))} unresolved: status is neither RESOLVED nor CLOSED.`, tone: "var(--b-ink)" },
    { value: critical, label: "Critical and open", line: `${cap(plural(critical, "is", "are"))} rated critical and still awaiting resolution.`, tone: "var(--b-oxblood)" },
    { value: resolved, label: "Resolved", line: `${cap(plural(resolved, "incident has", "incidents have"))} been resolved or closed.`, tone: "var(--b-teal)" },
    { value: total, label: "On record", line: `${cap(plural(total, "incident is", "incidents are"))} held in the governed incident table.`, tone: "var(--b-muted)" },
  ];

  return (
    <Chapter
      id={CH}
      num="1"
      kicker="Today’s posture"
      title={
        <>
          {h1}
          <Fn ch={CH} n={1} /> {h2 ? <span className="italic text-[color:var(--b-oxblood)]">{h2}</span> : null}
        </>
      }
      sources={sources}
    >
      <Reveal delay={0.1}>
        <Stamp p={summary.data.provenance} />
        <p className={clsx(SERIF, "mt-5 max-w-[58ch] text-[20px] leading-[1.55] text-[color:var(--b-body)] md:text-[22px]")}>
          <span className="float-left mr-2 mt-[6px] text-[64px] font-semibold leading-[0.8] text-[color:var(--b-oxblood)]" aria-hidden="true">
            {cap(words(total))[0]}
          </span>
          <span className="sr-only">{cap(words(total))[0]}</span>
          {cap(words(total)).slice(1)} {plural(total, "incident is", "incidents are")} on record, and {words(resolved)} {plural(resolved, "has", "have")} been resolved.
          <Fn ch={CH} n={1} />{" "}
          {oldest ? (
            <>
              The longest-running open incident, <span className={MONO}>{oldest.incident_id}</span>
              {attr(nodes.get(`Incident:${oldest.incident_id}`), "INCIDENT_TITLE") ? <> (&ldquo;{attr(nodes.get(`Incident:${oldest.incident_id}`), "INCIDENT_TITLE")}&rdquo;)</> : null}, has been open since{" "}
              {fmtDate(oldest.opened_at)}.<Fn ch={CH} n={2} />
            </>
          ) : null}
        </p>
      </Reveal>

      {/* Severity strip: every incident on record as a proportional segment, open ones first. */}
      {incidents.length > 0 ? (
        <figure className="mt-12" aria-labelledby={`${CH}-strip-cap`}>
          <svg viewBox={`0 0 ${incidents.length * 100} 48`} preserveAspectRatio="none" className="block h-12 w-full" role="img" aria-label={`${incidents.length} incidents, ordered by status and severity`}>
            <defs>
              <pattern id={hatch} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1="0" y1="0" x2="0" y2="6" stroke="var(--b-rule-strong)" strokeWidth="2" />
              </pattern>
            </defs>
            {incidents.map((inc, i) => (
              <motion.rect
                key={inc.incident_id}
                x={i * 100 + 1.5}
                y={0}
                width={97}
                height={48}
                fill={inc.unresolved ? severityColor(inc.severity) : `url(#${hatch})`}
                initial={reduce ? false : { scaleY: 0, opacity: 0 }}
                whileInView={{ scaleY: 1, opacity: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 0.6, delay: 0.15 + i * 0.09, ease: EASE }}
                style={{ transformOrigin: "50% 100%", transformBox: "fill-box" }}
              />
            ))}
          </svg>
          <ol className="mt-3 grid gap-2" style={{ gridTemplateColumns: `repeat(${incidents.length}, minmax(0, 1fr))` }}>
            {incidents.map((inc) => {
              const title = attr(nodes.get(`Incident:${inc.incident_id}`), "INCIDENT_TITLE");
              const app = nodes.get(`Application:${inc.application_id}`)?.label;
              return (
                <li key={inc.incident_id} className="min-w-0 border-l border-[color:var(--b-rule)] pl-2">
                  <span className={clsx(MONO, "block text-[11px] text-[color:var(--b-ink)]")}>{inc.incident_id}</span>
                  <span className="block text-[10.5px] font-semibold uppercase tracking-[0.1em]" style={{ color: inc.unresolved ? severityColor(inc.severity) : "var(--b-muted)" }}>
                    {inc.unresolved ? (inc.severity ?? "unrated").toLowerCase() : "resolved"}
                  </span>
                  {title ? <span className="mt-1 hidden text-[12.5px] leading-snug text-[color:var(--b-body)] md:block">{title}</span> : null}
                  {app ? <span className="hidden text-[11.5px] italic text-[color:var(--b-muted)] md:block">{app}</span> : null}
                </li>
              );
            })}
          </ol>
          <figcaption id={`${CH}-strip-cap`} className="mt-4 text-[12.5px] italic text-[color:var(--b-muted)]">
            Each bar is one incident on record. Colour marks severity for open incidents; hatching marks those resolved.
            <Fn ch={CH} n={2} />
            <Fn ch={CH} n={3} />
          </figcaption>
        </figure>
      ) : list.isPending ? (
        <div className="mt-12">
          <Pending label="Loading the incident register" lines={1} />
        </div>
      ) : list.isError ? (
        <div className="mt-12">
          <Unavailable what="the incident register" error={errorText(list.error)} />
        </div>
      ) : null}

      <dl className="mt-14 grid grid-cols-2 gap-x-8 gap-y-10 border-t border-[color:var(--b-rule)] pt-8 lg:grid-cols-4">
        {figures.map((f, i) => (
          <Reveal key={f.label} delay={0.08 * i}>
            <dt className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--b-muted)]">{f.label}</dt>
            <dd className="mt-1">
              <span className={clsx(SERIF, "block text-[64px] font-light leading-none tracking-[-0.03em] md:text-[76px]")} style={{ color: f.tone }}>
                <CountUp value={f.value} />
                <Fn ch={CH} n={1} />
              </span>
              <span className="mt-3 block max-w-[26ch] text-[14px] leading-[1.5] text-[color:var(--b-body)]">{f.line}</span>
            </dd>
          </Reveal>
        ))}
      </dl>
    </Chapter>
  );
}
