"use client";

import clsx from "clsx";
import { motion, useReducedMotion } from "motion/react";

import { useIncidentSummary, useNativeSummary } from "@/lib/api/hooks";

import { cap, errorText, humanize, plural, words } from "./lib";
import { Chapter, CountUp, EASE, Fn, Kicker, MONO, Pending, Reveal, SERIF, Stamp, Unavailable, type Source } from "./ui";

const CH = "numbers";

/** The summary groups the four severity counts under one definition; expand it for each level. */
function definitionOf(defs: Record<string, string>, key: string): string | null {
  if (defs[key]) return defs[key];
  const level = key.match(/^(critical|high|medium|low)_incidents$/)?.[1];
  const grouped = Object.entries(defs).find(([k]) => k.includes("/") && level && k.includes(level));
  return grouped && level ? grouped[1].replace("<LEVEL>", level.toUpperCase()) : null;
}

export function Metrics() {
  const core = useIncidentSummary();
  const live = core.data?.provenance.source === "snowflake";
  const native = useNativeSummary(live);
  const reduce = useReducedMotion();

  if (core.isPending)
    return (
      <Chapter id={CH} num="4" kicker="Numbers you can trust" title="Checking the governed metrics…">
        <Pending label="Asking the semantic view and the CORE tables" />
      </Chapter>
    );
  if (core.isError || !core.data)
    return (
      <Chapter id={CH} num="4" kicker="Numbers you can trust" title="The governed metrics could not be read.">
        <Unavailable what="the SERVICE_HEALTH_V2 summary" error={errorText(core.error)} />
      </Chapter>
    );

  const s = core.data;
  const n = native.data;
  const keys = Object.keys(s.metrics);
  const coreQ = n?.reconciliation.core_query_id ?? s.provenance.query_ids?.[0] ?? null;
  const agreeing = n ? keys.filter((k) => n.metrics[k] === s.metrics[k] && !n.reconciliation.differences[k]).length : 0;

  const sources: Source[] = [
    {
      label: n ? `Native answer · ${n.semantic_view}` : "Native answer · Snowflake Semantic View",
      detail: n ? <span className={clsx(MONO, "text-[11px]")}>{n.statement}</span> : live ? undefined : "Not requested: the summary is fixture-sourced, so there is no live semantic view to ask.",
      queryIds: n?.query_id ? [n.query_id] : undefined,
      noQueryNote: native.isError ? `The native read failed: ${errorText(native.error)}` : native.isPending && live ? "Awaiting the native read…" : undefined,
    },
    { label: `CORE calculation · ${s.provenance.objects.join(", ")}`, detail: s.computed_by, queryIds: coreQ ? [coreQ] : undefined },
    { label: "Metric definitions", detail: s.semantic_model, noQueryNote: "Definitions travel with the governed Apache Ossie model." },
  ];

  const verdict = !live
    ? "These figures come from fixture data, so no live reconciliation is possible."
    : native.isPending
      ? "The semantic view is being asked for its own answer…"
      : native.isError || !n
        ? "The semantic view could not be asked, so only the CORE calculation is shown."
        : n.reconciliation.equal
          ? `All ${words(keys.length)} metrics agree, to the unit, between the semantic view and the CORE tables.`
          : `${cap(words(agreeing))} of ${words(keys.length)} metrics agree; ${words(keys.length - agreeing)} ${plural(keys.length - agreeing, "differs", "differ")} and ${plural(keys.length - agreeing, "is", "are")} marked below.`;

  return (
    <Chapter
      id={CH}
      num="4"
      kicker="Numbers you can trust"
      title={
        <>
          Two independent readings, <span className="italic">one answer</span>.
        </>
      }
      sources={sources}
    >
      <Reveal>
        <p className={clsx(SERIF, "max-w-[62ch] text-[19px] leading-[1.6] text-[color:var(--b-body)]")}>
          Each governed metric in <span className={clsx(MONO, "text-[0.85em]")}>SERVICE_HEALTH_V2</span> is computed twice: once natively by the Snowflake Semantic View
          <Fn ch={CH} n={1} />, and once by running the same definitions directly on the CORE tables.
          <Fn ch={CH} n={2} /> {verdict}
        </p>
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1">
          <Stamp p={s.provenance} />
          {n ? <Stamp p={n.provenance} /> : null}
        </div>
      </Reveal>

      <div className="mt-10 overflow-x-auto">
        <table className="w-full min-w-[620px] border-collapse text-left">
          <caption className="sr-only">SERVICE_HEALTH_V2 metrics: semantic view value, CORE value and whether they agree</caption>
          <thead>
            <tr className="border-b-2 border-[color:var(--b-ink)] text-[11px] font-semibold uppercase tracking-[0.14em] text-[color:var(--b-muted)]">
              <th scope="col" className="py-2 pr-4 font-semibold">Metric and definition</th>
              <th scope="col" className="w-[110px] py-2 pr-4 text-right font-semibold">
                Semantic view<Fn ch={CH} n={1} />
              </th>
              <th scope="col" className="w-[90px] py-2 pr-4 text-right font-semibold">
                CORE<Fn ch={CH} n={2} />
              </th>
              <th scope="col" className="w-[90px] py-2 text-right font-semibold">Verdict</th>
            </tr>
          </thead>
          <tbody>
            {keys.map((k, i) => {
              const nv = n?.metrics[k];
              const cv = n?.reconciliation.core_metrics[k] ?? s.metrics[k];
              const has = nv !== undefined && nv !== null;
              const agrees = has && nv === cv && !n?.reconciliation.differences[k];
              const def = definitionOf(s.definitions, k);
              return (
                <motion.tr
                  key={k}
                  className="border-b border-[color:var(--b-rule)] align-top"
                  initial={reduce ? false : { opacity: 0 }}
                  whileInView={{ opacity: 1 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.5, delay: i * 0.05, ease: EASE }}
                >
                  <th scope="row" className="py-4 pr-4 font-normal">
                    <span className={clsx(SERIF, "block text-[19px] font-medium text-[color:var(--b-ink)]")}>{humanize(k)}</span>
                    {def ? <span className={clsx(MONO, "mt-1 block text-[11.5px] leading-[1.5] text-[color:var(--b-muted)]")}>{def}</span> : null}
                  </th>
                  <td className={clsx(SERIF, "py-3 pr-4 text-right text-[34px] font-light leading-none text-[color:var(--b-ink)]")}>
                    {has ? <CountUp value={nv} /> : <span className="text-[14px] italic text-[color:var(--b-muted)]">{live && native.isPending ? "…" : "n/a"}</span>}
                  </td>
                  <td className={clsx(SERIF, "py-3 pr-4 text-right text-[34px] font-light leading-none text-[color:var(--b-body)]")}>
                    <CountUp value={cv} />
                  </td>
                  <td className="py-4 text-right">
                    {has ? (
                      agrees ? (
                        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[color:var(--b-teal)]">
                          <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4">
                            <motion.path
                              d="M3 8.5 L6.5 12 L13 4.5"
                              fill="none"
                              stroke="var(--b-teal)"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              initial={reduce ? false : { pathLength: 0 }}
                              whileInView={{ pathLength: 1 }}
                              viewport={{ once: true }}
                              transition={{ duration: 0.5, delay: 0.3 + i * 0.05 }}
                            />
                          </svg>
                          agrees
                        </span>
                      ) : (
                        <span className="text-[13px] font-semibold text-[color:var(--b-oxblood)]">differs</span>
                      )
                    ) : (
                      <span className="text-[12px] italic text-[color:var(--b-muted)]">unchecked</span>
                    )}
                  </td>
                </motion.tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {n ? (
        <Reveal className="mt-8 grid gap-6 md:grid-cols-2">
          <div>
            <Kicker>Native query</Kicker>
            <p className={clsx(MONO, "mt-1 break-all text-[12px] text-[color:var(--b-teal)]")}>{n.query_id ?? "not returned"}</p>
          </div>
          <div>
            <Kicker>CORE query</Kicker>
            <p className={clsx(MONO, "mt-1 break-all text-[12px] text-[color:var(--b-teal)]")}>{coreQ ?? "not returned"}</p>
          </div>
        </Reveal>
      ) : null}
    </Chapter>
  );
}
