"use client";

import { ArrowRight, GitBranch, MessageSquareText, Sigma, Snowflake } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import type { ReactNode } from "react";

import { useModel, useModelLibrary } from "@/lib/api/hooks";

import { Evidence, Term, Tile, useMotionPresets } from "../ui/canvas";
import { Chip, Skeleton } from "../ui/primitives";
import { featuredMetric, humanise, lineageFor, preferredExpression, sameMetricCount, semanticModels } from "./model";
import { Dialects, ORIGIN_LABEL, ValidationChip } from "./shared";

/** A line that draws itself into a stage from the previous one: vertical when stacked, horizontal on wide screens. */
function Connector({ index }: { index: number }) {
  const { reduce } = useMotionPresets();
  return (
    <motion.span
      aria-hidden
      className="absolute -top-4 left-[26px] block h-4 w-[2px] origin-top rounded-full lg:-left-6 lg:top-[26px] lg:h-[2px] lg:w-6 lg:origin-left bg-hairline-strong"
      initial={reduce ? false : { scaleX: 0, scaleY: 0, opacity: 0 }}
      animate={{ scaleX: 1, scaleY: 1, opacity: 1 }}
      transition={reduce ? { duration: 0 } : { duration: 0.45, delay: 0.1 + index * 0.22, ease: [0.16, 1, 0.3, 1] }}
    />
  );
}

function Stage({ step, icon, title, children, index, foot }: { step: string; icon: ReactNode; title: ReactNode; children: ReactNode; index: number; foot?: ReactNode }) {
  const { reduce } = useMotionPresets();
  return (
    <motion.li
      className="relative flex min-w-0 flex-1 flex-col rounded-[16px] border border-hairline bg-recessed/70 p-3.5 lg:basis-0"
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduce ? { duration: 0 } : { duration: 0.4, delay: index * 0.22, ease: [0.16, 1, 0.3, 1] }}
    >
      {index > 0 && <Connector index={index} />}
      <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
        <span aria-hidden className="grid size-6 place-items-center rounded-[8px] bg-panel text-ink shadow-[var(--shadow-1)]">{icon}</span>
        {step}
      </p>
      <h3 className="mt-2 font-display text-[14.5px] font-semibold leading-snug tracking-[-0.01em] text-ink">{title}</h3>
      <div className="mt-1 flex-1 text-[12.5px] leading-relaxed text-body">{children}</div>
      {foot && <div className="mt-2.5 flex flex-wrap gap-1.5">{foot}</div>}
    </motion.li>
  );
}

/**
 * "One definition, many consumers": a real governed metric, the Git model it is written in, the
 * Snowflake copies of that model and the Revora views that read it. Every value comes from the
 * model library and the Git model document.
 */
export function DefinitionFlow() {
  const lib = useModelLibrary();
  const lineage = lib.data ? lineageFor(lib.data.models) : null;
  const doc = useModel(lineage?.git.id ?? null);
  const model = doc.data ? semanticModels(doc.data.document).find((m) => m.name === lineage?.name) : undefined;
  const metric = featuredMetric(model?.metrics ?? []);
  const expr = preferredExpression(metric?.expression);
  const gitSummary = lineage?.git.models.find((m) => m.name === lineage.name);
  const same = lineage ? sameMetricCount(lineage) : null;
  const loading = lib.isLoading || (Boolean(lineage) && doc.isLoading);

  return (
    <Tile
      accent
      eyebrow="How it works"
      title="One definition, many consumers"
      icon={<Sigma size={15} />}
    >
      <p className="max-w-3xl text-[14px] leading-relaxed text-body">
        Ask two tools how many incidents are still open and you can get two different answers, if one counts only incidents not{" "}
        <span className="font-mono text-[12.5px] text-ink">RESOLVED</span> and the other also leaves out{" "}
        <span className="font-mono text-[12.5px] text-ink">CLOSED</span>. A semantic model fixes that: each{" "}
        <Term id="governed-metric">business metric</Term> is defined once, in the open <Term id="ossie">Apache Ossie</Term> format, and every
        system reads that one definition.
      </p>

      {loading && (
        <div className="mt-4 grid gap-3 lg:grid-cols-4" aria-hidden>
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-[16px]" />)}
        </div>
      )}

      {!loading && lineage && (
        <ol aria-label={`How ${lineage.name} travels from one definition to every answer`} className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-stretch lg:gap-6">
          <Stage index={0} step="1 · The definition" icon={<Sigma size={13} />} title={metric ? humanise(metric.name) : lineage.name}>
            {metric ? (
              <>
                <p>{metric.description ?? "No description in the model."}</p>
                <p className="mt-1 font-mono text-[11.5px] text-muted">{metric.name}</p>
              </>
            ) : (
              <p>{doc.error ? "The model document couldn't be loaded." : "This model declares no metrics."}</p>
            )}
          </Stage>
          <Stage
            index={1}
            step="2 · Written once in Git"
            icon={<GitBranch size={13} />}
            title={lineage.name}
            foot={<><ValidationChip v={lineage.git.validation} />{gitSummary && <Chip><span className="tnum">{gitSummary.metrics}</span> metrics</Chip>}</>}
          >
            <p>The model file is versioned and reviewed like code.</p>
            <p className="mt-1 break-all font-mono text-[11.5px] text-muted">{lineage.git.location}</p>
          </Stage>
          <Stage
            index={2}
            step="3 · Inside Snowflake"
            icon={<Snowflake size={13} />}
            title={<>The same model as a <Term id="semantic-view">semantic view</Term></>}
            foot={
              same === null ? <Chip tone="warning">No Snowflake copy found</Chip> : same ? <Chip tone="verified">Same metric count as Git</Chip> : <Chip tone="danger">Metric count differs from Git</Chip>
            }
          >
            {lineage.snowflake.length ? (
              <ul className="space-y-0.5">
                {lineage.snowflake.map((e) => (
                  <li key={e.id} className="min-w-0">
                    {ORIGIN_LABEL[e.origin] ?? e.origin}
                    {e.revision ? <span className="font-mono text-[11.5px] text-muted"> {e.revision}</span> : null}
                    <span className="text-muted"> · </span>
                    <span className="tnum">{e.models.find((m) => m.name === lineage.name)?.metrics ?? "?"}</span> metrics
                  </li>
                ))}
              </ul>
            ) : (
              <p>The model library lists no Snowflake export or registry revision of this model.</p>
            )}
          </Stage>
          <Stage
            index={3}
            step="4 · Revora answers"
            icon={<MessageSquareText size={13} />}
            title="Every answer uses that definition"
          >
            <p>Revora&apos;s incident figures come from these governed metrics, and the Trust centre computes each one twice to prove they agree.</p>
            <Link href="/governance#reconciliation" className="mt-1.5 inline-flex min-h-11 items-center gap-1 text-[12.5px] font-medium text-accent hover:underline lg:min-h-0">
              See the reconciliation <ArrowRight size={13} aria-hidden />
            </Link>
          </Stage>
        </ol>
      )}

      {!loading && !lineage && !lib.error && (
        <p className="mt-4 text-[13px] text-muted">No Git model is in the library yet, so there is no definition to follow.</p>
      )}

      {metric && expr && (
        <Evidence className="mt-4" title={<>How <span className="font-mono">{metric.name}</span> is calculated</>} summary={`${metric.expression?.dialects?.length ?? 0} dialects`}>
          <p className="mb-2 text-[12.5px] text-muted">
            Snowflake&apos;s semantic view is created from this model. The <Term id="round-trip">round-trip</Term> compares the two to show that nothing was
            lost on the way.
          </p>
          <Dialects expr={metric.expression} />
        </Evidence>
      )}
    </Tile>
  );
}
