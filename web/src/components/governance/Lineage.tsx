"use client";

import { ArrowDown, ArrowRight, Database, FileCode2, GitBranch, Repeat2 } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";

import { useModelLibrary, useRoundTrip } from "@/lib/api/hooks";
import type { ModelEntry } from "@/lib/api/types";

import { Evidence, GuidedNote, Reveal, Term, Tile, useMotionPresets } from "../ui/canvas";
import { Clamp, Chip, LoadingBlock, Mono } from "../ui/primitives";
import { ErrorState } from "../ui/states";

import { byOrigin, lineageVerdict, type LineageStage } from "./logic";
import { SubHeading, ToneIcon, VerdictLine } from "./ui";

const STAGE: Record<LineageStage, { title: string; plain: string; icon: ReactNode }> = {
  git: { title: "Git", plain: "The source definition, reviewed like code.", icon: <GitBranch size={15} /> },
  snowflake_registry: { title: "Snowflake", plain: "Imported into Snowflake's model registry.", icon: <Database size={15} /> },
  capture: { title: "Export", plain: "What Snowflake exported back, captured for comparison.", icon: <FileCode2 size={15} /> },
};

function Connector({ index }: { index: number }) {
  const { reduce } = useMotionPresets();
  return (
    <div aria-hidden className="flex items-center justify-center text-muted lg:px-1">
      <motion.span
        initial={reduce ? false : { opacity: 0, scale: 0.6 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={reduce ? { duration: 0 } : { delay: 0.25 + index * 0.2, duration: 0.3 }}
        className="grid size-8 place-items-center rounded-full border border-hairline bg-panel shadow-[var(--shadow-1)]"
      >
        <ArrowDown size={15} className="lg:hidden" />
        <ArrowRight size={15} className="hidden lg:block" />
      </motion.span>
    </div>
  );
}

function EntryRow({ m }: { m: ModelEntry }) {
  const status = m.validation?.status ?? "unknown";
  const ok = status === "pass";
  const names = m.models.map((x) => x.name).join(", ") || m.location;
  return (
    <li className="min-w-0">
      <Link
        href={`/studio?model=${encodeURIComponent(m.id)}`}
        className="group block min-h-11 rounded-[12px] border border-hairline bg-panel px-3 py-2 transition-colors hover:border-hairline-strong hover:bg-recessed"
      >
        <span className="flex items-center gap-2">
          <ToneIcon tone={ok ? "ok" : status === "unknown" ? "neutral" : "bad"} size={14} />
          <span className="min-w-0 flex-1 truncate font-mono text-[13px] font-medium text-ink" title={names}>{names}</span>
          {m.revision && <Chip className="shrink-0">{m.revision}</Chip>}
        </span>
        <span className="mt-0.5 block text-[12.5px] text-muted">
          {ok ? "Valid" : `Validation: ${status}`}
          {m.validation && (m.validation.error_count > 0 || m.validation.warning_count > 0) && ` · ${m.validation.error_count} errors, ${m.validation.warning_count} warnings`}
          {m.ossie_version && ` · Ossie ${m.ossie_version}`}
        </span>
      </Link>
    </li>
  );
}

export function LineageSection() {
  const lib = useModelLibrary();
  const rt = useRoundTrip();
  const groups = lib.data ? byOrigin(lib.data) : null;
  const stages: LineageStage[] = ["git", "snowflake_registry", "capture"];
  return (
    <Tile id="lineage" className="scroll-mt-24" title="Where do the definitions come from?" eyebrow="Model lineage" icon={<GitBranch size={15} />}>
      <div className="space-y-4">
        <Clamp className="max-w-3xl text-[15px] leading-relaxed text-body">
          Every metric is defined once, in an <Term id="ossie">Apache Ossie</Term> model kept in Git. The same model is imported into
          Snowflake and exported back again. <Term id="lineage">Lineage</Term> shows each copy and whether it is still valid; the{" "}
          <Term id="round-trip">round-trip</Term> test proves nothing was lost on the way.
        </Clamp>
        <div aria-live="polite" className="space-y-4">
          {lib.isLoading && <LoadingBlock label="Loading the model library" rows={3} />}
          {lib.error && <ErrorState error={lib.error} onRetry={() => void lib.refetch()} />}
          {lib.data && groups && (
            <>
              <VerdictLine verdict={lineageVerdict(lib.data, rt.data)} large />
              <div role="group" aria-label="Model lineage: Git, then Snowflake, then export" className="grid grid-cols-[minmax(0,1fr)] gap-2 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)]">
                {stages.map((s, i) => (
                  <Fragment key={s}>
                    {i > 0 && <Connector index={i} />}
                    <Reveal index={i} className="min-w-0 rounded-[16px] bg-recessed p-3">
                      <div className="flex items-center gap-2">
                        <span aria-hidden className="grid size-7 place-items-center rounded-[9px] bg-panel text-ink shadow-[var(--shadow-1)]">{STAGE[s].icon}</span>
                        <div className="min-w-0">
                          <p className="font-display text-[15px] font-semibold text-ink">
                            <span className="sr-only">Step {i + 1}: </span>{STAGE[s].title}
                          </p>
                          <p className="text-[13px] leading-snug text-muted">{STAGE[s].plain}</p>
                        </div>
                      </div>
                      {groups[s].length > 0 ? (
                        <ul className="mt-2.5 space-y-1.5">{groups[s].map((m) => <EntryRow key={m.id} m={m} />)}</ul>
                      ) : (
                        <p className="mt-2.5 rounded-[12px] border border-dashed border-hairline-strong px-3 py-2 text-[13px] text-muted">
                          {s === "git" ? "No Git models found." : lib.data.registry_status === "not_applicable" ? "Not read on fixture data: Snowflake is not connected." : "No copies found here."}
                        </p>
                      )}
                    </Reveal>
                  </Fragment>
                ))}
              </div>
              {groups.other.length > 0 && (
                <div>
                  <SubHeading className="mb-1.5">Other sources</SubHeading>
                  <ul className="grid gap-1.5 sm:grid-cols-2">{groups.other.map((m) => <EntryRow key={m.id} m={m} />)}</ul>
                </div>
              )}
              {lib.data.notes.length > 0 && <ul className="space-y-1 text-[13.5px] text-muted">{lib.data.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
              <GuidedNote>Select any copy to open it in Semantic Studio, where you can read its definitions and propose a change.</GuidedNote>
            </>
          )}

          <section aria-labelledby="rt-h" className="space-y-2.5 rounded-[16px] border border-hairline p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Repeat2 size={16} aria-hidden className="text-muted" />
              <SubHeading id="rt-h">Round-trip test</SubHeading>
            </div>
            {rt.isLoading && <LoadingBlock label="Loading the round-trip evidence" rows={2} />}
            {rt.error && <ErrorState error={rt.error} compact onRetry={() => void rt.refetch()} />}
            {rt.data && (
              <>
                <p className="flex flex-wrap items-center gap-2 text-[15px] text-ink">
                  <ToneIcon tone={rt.data.passed === rt.data.total ? "ok" : "bad"} />
                  <span className="font-medium">{rt.data.verdict}</span>
                  <span className="tnum text-muted">{rt.data.passed} of {rt.data.total} steps pass</span>
                </p>
                <p className="text-[14px] leading-relaxed text-body">{rt.data.scope}</p>
                {rt.data.note && <p className="text-[13.5px] text-muted">{rt.data.note}</p>}
                <Evidence title="Show every step" summary={`batch ${rt.data.batch_version}`}>
                  <ol className="space-y-1.5">
                    {rt.data.tests.map((t) => (
                      <li key={t.test_id} className="flex min-w-0 gap-2">
                        <ToneIcon tone={t.status === "PASS" ? "ok" : "bad"} size={14} className="mt-0.5" />
                        <div className="min-w-0">
                          <p className="text-ink"><Mono className="mr-1.5 text-muted">{t.test_id}</Mono>{t.name} <span className="text-muted">({t.status.toLowerCase()})</span></p>
                          {t.detail && <p className="line-clamp-2 break-all font-mono text-[12px] text-muted" title={t.detail}>{t.detail}</p>}
                        </div>
                      </li>
                    ))}
                  </ol>
                  {rt.data.known_incompatibilities.length > 0 && (
                    <>
                      <SubHeading className="mb-1 mt-3">Known incompatibilities</SubHeading>
                      <ul className="list-disc space-y-1 pl-4">{rt.data.known_incompatibilities.map((k) => <li key={k}>{k}</li>)}</ul>
                    </>
                  )}
                  <p className="mt-3 font-mono text-[12px] text-muted">Evidence: {rt.data.evidence_origin ?? "none recorded"}</p>
                </Evidence>
              </>
            )}
          </section>

          <p className="flex flex-wrap gap-x-4 gap-y-2 text-[14px]">
            <Link href="/studio" className="inline-flex min-h-11 items-center gap-1 font-medium text-accent hover:underline sm:min-h-0">
              Open Semantic Studio <ArrowRight size={14} aria-hidden />
            </Link>
            <Link href="/studio/roundtrip" className="inline-flex min-h-11 items-center gap-1 font-medium text-accent hover:underline sm:min-h-0">
              Open the round-trip lab <ArrowRight size={14} aria-hidden />
            </Link>
          </p>
        </div>
      </div>
    </Tile>
  );
}
