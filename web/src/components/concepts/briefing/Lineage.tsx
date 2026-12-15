"use client";

import clsx from "clsx";
import { motion, useReducedMotion } from "motion/react";

import { useModelLibrary, useSemanticViews } from "@/lib/api/hooks";

import { cap, errorText, fmtDate, humanize, plural, words } from "./lib";
import type { ModelEntry, SemanticViews } from "./types";
import { Chapter, EASE, Fn, Kicker, MONO, Pending, Reveal, SERIF, Stamp, Unavailable, type Source } from "./ui";

const CH = "lineage";
const ORIGIN_ORDER = ["git", "capture", "snowflake_registry"];
const ORIGIN_LABEL: Record<string, string> = { git: "Source in Git", capture: "Captured from Snowflake", snowflake_registry: "Governance registry" };

type View = SemanticViews["views"][number];
type Stage = { key: string; label: string; where: string; meta: string[]; status: "pass" | "fail" | "warn" | "deployed" | "unknown"; note?: string };

function stagesFor(name: string, entries: ModelEntry[], views: View[]): Stage[] {
  const stages: Stage[] = entries
    .slice()
    .sort((a, b) => (ORIGIN_ORDER.indexOf(a.origin) + 9) % 9 - ((ORIGIN_ORDER.indexOf(b.origin) + 9) % 9))
    .map((e) => {
      const m = e.models.find((x) => x.name === name);
      const v = e.validation;
      const status: Stage["status"] = !v ? "unknown" : v.status === "pass" ? (v.warning_count ? "warn" : "pass") : "fail";
      return {
        key: e.id,
        label: ORIGIN_LABEL[e.origin] ?? humanize(e.origin),
        where: e.location,
        meta: [
          e.revision ? `revision ${e.revision}` : null,
          m ? `${m.metrics} metrics · ${m.datasets} ${plural(m.datasets, "dataset", "datasets")} · ${m.fields} fields` : null,
          m?.dialects.length ? m.dialects.join(", ") : null,
          e.ossie_version ? `Ossie ${e.ossie_version}` : null,
          `sha256 ${e.sha256.slice(0, 12)}`,
        ].filter((x): x is string => !!x),
        status,
        note: v ? `${v.error_count} ${plural(v.error_count, "error", "errors")}, ${v.warning_count} ${plural(v.warning_count, "warning", "warnings")}` : "not validated",
      };
    });
  for (const v of views.filter((x) => x.name === name))
    stages.push({
      key: `${v.database}.${v.schema_name}.${v.name}`,
      label: "Semantic view (name match)",
      where: `${v.database}.${v.schema_name}.${v.name}`,
      meta: [v.created_on ? `created ${fmtDate(v.created_on, { day: "numeric", month: "short", year: "numeric" })}` : null, v.protected ? "protected" : null].filter((x): x is string => !!x),
      status: "deployed",
    });
  return stages;
}

const STATUS_STYLE: Record<Stage["status"], { text: string; color: string }> = {
  pass: { text: "valid", color: "var(--b-teal)" },
  warn: { text: "valid, with warnings", color: "var(--b-gold)" },
  fail: { text: "invalid", color: "var(--b-oxblood)" },
  deployed: { text: "in Snowflake", color: "var(--b-ink)" },
  unknown: { text: "unchecked", color: "var(--b-muted)" },
};

export function Lineage() {
  const lib = useModelLibrary();
  const views = useSemanticViews();
  const reduce = useReducedMotion();

  if (lib.isPending)
    return (
      <Chapter id={CH} num="5" kicker="Model lineage" title="Collating the model library…" appendix>
        <Pending label="Reading Apache Ossie models" />
      </Chapter>
    );
  if (lib.isError || !lib.data)
    return (
      <Chapter id={CH} num="5" kicker="Model lineage" title="The model library could not be read." appendix>
        <Unavailable what="the Apache Ossie model library" error={errorText(lib.error)} />
      </Chapter>
    );

  const entries = lib.data.models;
  const names = [...new Set(entries.flatMap((e) => e.models.map((m) => m.name)).filter((x): x is string => !!x))].sort((a, b) => (a.includes("FIXTURE") ? 1 : 0) - (b.includes("FIXTURE") ? 1 : 0) || a.localeCompare(b));
  const passing = entries.filter((e) => e.validation?.status === "pass").length;
  const viewList = views.data?.views ?? [];

  const sources: Source[] = [
    {
      label: "Apache Ossie model library",
      detail: `Git sources, captured exports and the REVORA_DB.GOVERNANCE registry. Registry status: ${lib.data.registry_status}.${lib.data.notes.length ? ` ${lib.data.notes.join(" ")}` : ""}`,
      noQueryNote: "The library response carries no query ID.",
    },
    {
      label: "Semantic views",
      detail: views.data ? views.data.provenance.objects.join(", ") : views.isError ? `Unavailable: ${errorText(views.error)}` : "Loading…",
      queryIds: views.data?.provenance.query_ids,
    },
  ];

  return (
    <Chapter
      id={CH}
      num="5"
      kicker="Model lineage"
      appendix
      title={
        <>
          Where the definitions come from.
        </>
      }
      sources={sources}
    >
      <Reveal>
        <p className={clsx(SERIF, "max-w-[62ch] text-[19px] leading-[1.6] text-[color:var(--b-body)]")}>
          The library holds {words(entries.length)} model {plural(entries.length, "file", "files")} describing {words(names.length)} semantic{" "}
          {plural(names.length, "model", "models")}; {passing === entries.length ? `all ${words(entries.length)} pass` : `${words(passing)} of ${words(entries.length)} pass`} Apache Ossie validation.
          <Fn ch={CH} n={1} /> Each line below follows one model from its Git source to the governed registry and, where a view of the same name exists, into Snowflake.
          <Fn ch={CH} n={2} />
        </p>
        {views.data ? (
          <div className="mt-3">
            <Stamp p={views.data.provenance} />
          </div>
        ) : null}
      </Reveal>

      <div className="mt-10 space-y-12">
        {names.map((name) => {
          const stages = stagesFor(name, entries.filter((e) => e.models.some((m) => m.name === name)), viewList);
          const desc = entries.flatMap((e) => e.models).find((m) => m.name === name)?.description;
          return (
            <article key={name} aria-labelledby={`lin-${name}`}>
              <Reveal>
                <h3 id={`lin-${name}`} className={clsx(MONO, "text-[15px] font-medium tracking-[0.02em] text-[color:var(--b-ink)]")}>
                  {name}
                </h3>
                {desc ? <p className={clsx(SERIF, "mt-1 text-[15px] italic text-[color:var(--b-muted)]")}>{cap(desc)}</p> : null}
              </Reveal>
              <ol className="relative mt-5 grid gap-6 md:grid-cols-[repeat(auto-fit,minmax(180px,1fr))]" aria-label={`Lineage of ${name}`}>
                <motion.span
                  aria-hidden="true"
                  className="absolute left-[5px] top-0 hidden h-px w-[calc(100%-10px)] origin-left bg-[color:var(--b-rule-strong)] md:top-[5px] md:block"
                  initial={reduce ? false : { scaleX: 0 }}
                  whileInView={{ scaleX: 1 }}
                  viewport={{ once: true }}
                  transition={{ duration: 1.2, ease: EASE }}
                />
                {stages.map((st, i) => {
                  const ss = STATUS_STYLE[st.status];
                  return (
                    <Reveal as="li" key={st.key} delay={0.15 * i} className="relative border-l border-[color:var(--b-rule)] pl-4 md:border-l-0 md:pl-0 md:pt-6">
                      <span aria-hidden="true" className="absolute -left-[6px] top-1 size-[11px] rounded-full border-2 border-[color:var(--b-paper)] md:left-0 md:top-0" style={{ background: ss.color }} />
                      <Kicker>
                        <span className="tabular-nums">{String(i + 1).padStart(2, "0")}</span> · {st.label}
                      </Kicker>
                      <p className={clsx(MONO, "mt-1.5 break-all text-[11.5px] text-[color:var(--b-teal)]")}>{st.where}</p>
                      <ul className="mt-2 space-y-0.5 text-[12.5px] text-[color:var(--b-body)]">
                        {st.meta.map((m) => (
                          <li key={m}>{m}</li>
                        ))}
                      </ul>
                      <p className="mt-2 text-[12px] font-semibold" style={{ color: ss.color }}>
                        {ss.text}
                        {st.note ? <span className="font-normal text-[color:var(--b-muted)]"> · {st.note}</span> : null}
                      </p>
                    </Reveal>
                  );
                })}
              </ol>
            </article>
          );
        })}
      </div>

      {viewList.length ? (
        <Reveal className="mt-14">
          <Kicker>All semantic views in REVORA_DB</Kicker>
          <ul className="mt-3 columns-1 gap-8 text-[13px] md:columns-2">
            {viewList.map((v) => (
              <li key={`${v.schema_name}.${v.name}`} className="mb-1.5 break-inside-avoid">
                <span className={clsx(MONO, "text-[12px] text-[color:var(--b-ink)]")}>
                  {v.schema_name}.{v.name}
                </span>
                {v.protected ? <span className="ml-2 text-[11px] italic text-[color:var(--b-muted)]">protected</span> : null}
                <Fn ch={CH} n={2} />
              </li>
            ))}
          </ul>
        </Reveal>
      ) : null}
    </Chapter>
  );
}
