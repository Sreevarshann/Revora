"use client";

import { Boxes, FlaskConical, GitCompareArrows } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

import { useModelLibrary } from "@/lib/api/hooks";
import type { ModelEntry } from "@/lib/api/types";

import { Reveal, Term, useMotionPresets } from "../ui/canvas";
import { cx } from "../ui/cx";
import { EmptyState, LoadingBlock, PageContainer, PageHeader } from "../ui/primitives";
import { ErrorState } from "../ui/states";
import { DefinitionFlow } from "./DefinitionFlow";
import { ModelInspector } from "./ModelInspector";
import { ORIGIN_PLAIN, OriginChip, SectionLabel, StudioNextSteps, ValidationChip, modelTitle } from "./shared";

const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;

function LibraryCard({ m, active, onSelect, index }: { m: ModelEntry; active: boolean; onSelect: () => void; index: number }) {
  const { spring } = useMotionPresets();
  const s = m.models[0];
  return (
    <Reveal as="li" index={index} className="min-w-0">
      <button
        type="button"
        onClick={onSelect}
        aria-current={active ? "true" : undefined}
        className={cx(
          "relative w-full min-w-0 overflow-hidden rounded-[16px] border p-3.5 text-left transition-[border-color,box-shadow,transform] duration-200",
          active ? "border-accent-fill bg-panel shadow-[var(--shadow-2)]" : "border-hairline bg-panel shadow-[var(--shadow-1)] hover:-translate-y-px hover:border-hairline-strong hover:shadow-[var(--shadow-2)]",
        )}
      >
        {active && <motion.span layoutId="studio-library-active" transition={spring} aria-hidden className="absolute inset-y-0 left-0 w-[2px] bg-accent-fill" />}
        <span className="flex min-w-0 items-start justify-between gap-2">
          <span className="min-w-0 truncate font-display text-[14px] font-semibold tracking-[-0.01em] text-ink">{modelTitle(m)}</span>
          <ValidationChip v={m.validation} />
        </span>
        <span className="mt-0.5 block truncate font-mono text-[11px] text-muted">{m.location}</span>
        {s && (
          <span className="tnum mt-2 block text-[12.5px] text-body">
            {n(s.metrics, "metric", "metrics")} · {n(s.datasets, "dataset", "datasets")} · {n(s.fields, "field", "fields")}
          </span>
        )}
        <span className="mt-2 flex flex-wrap items-center gap-1.5">
          <OriginChip origin={m.origin} />
          {m.revision && <span className="font-mono text-[11px] text-muted">{m.revision}</span>}
        </span>
        <span className="mt-1.5 block text-[11.5px] leading-snug text-muted">{ORIGIN_PLAIN[m.origin] ?? ""}</span>
      </button>
    </Reveal>
  );
}

export function Studio() {
  const lib = useModelLibrary();
  const params = useSearchParams();
  const router = useRouter();
  const selected = params.get("model") ?? lib.data?.models[0]?.id ?? null;
  const count = lib.data?.models.length ?? 0;
  return (
    <PageContainer>
      <PageHeader
        actions={
          <>
            <Link href="/studio/roundtrip" className="inline-flex h-11 items-center gap-1.5 rounded-full border border-hairline bg-panel px-4 text-[13px] font-medium text-ink shadow-[var(--shadow-1)] hover:border-hairline-strong sm:h-9">
              <FlaskConical size={14} aria-hidden /> Round-trip
            </Link>
            <Link href="/studio/compare" className="inline-flex h-11 items-center gap-1.5 rounded-full bg-cta px-4 text-[13px] font-medium text-on-cta shadow-[var(--shadow-1)] hover:bg-cta-hover sm:h-9">
              <GitCompareArrows size={14} aria-hidden /> Compare models
            </Link>
          </>
        }
      />
      <div className="space-y-6">
        <DefinitionFlow />
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
          <nav aria-label="Model library" data-tour="models" className="min-w-0 space-y-3">
            <div>
              <SectionLabel as="h2" className="flex items-center gap-2">
                Model library {count > 0 && <span className="tnum font-medium normal-case tracking-normal text-body">{count}</span>}
              </SectionLabel>
              <p className="mt-1 text-[12.5px] leading-snug text-muted">
                Every copy of every <Term id="ossie">Ossie</Term> model: the Git source, Snowflake&apos;s exports and its registry.
              </p>
            </div>
            {lib.isLoading && <LoadingBlock rows={4} label="Loading models" />}
            {lib.error && <ErrorState error={lib.error} compact onRetry={() => void lib.refetch()} />}
            {lib.data?.notes.map((note) => <p key={note} className="rounded-[12px] bg-recessed px-3 py-2 text-[12px] text-muted">{note}</p>)}
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
              {lib.data?.models.map((m, i) => (
                <LibraryCard key={m.id} m={m} index={i} active={m.id === selected} onSelect={() => router.push(`/studio?model=${encodeURIComponent(m.id)}`, { scroll: false })} />
              ))}
            </ul>
          </nav>
          <section aria-label="Model inspector" className="min-w-0">
            {selected ? (
              <ModelInspector id={selected} />
            ) : (
              !lib.isLoading && (
                <EmptyState title="No models found" icon={<Boxes size={22} />}>
                  Add Ossie YAML under <code className="font-mono">semantic/</code>.
                </EmptyState>
              )
            )}
          </section>
        </div>
        <StudioNextSteps className="pt-4" />
      </div>
    </PageContainer>
  );
}
