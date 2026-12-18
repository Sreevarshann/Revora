"use client";

import { Boxes, FlaskConical, GitCompareArrows } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

import { useModelLibrary } from "@/lib/api/hooks";
import type { ModelEntry } from "@/lib/api/types";

import { Evidence, useMotionPresets } from "../ui/canvas";
import { cx } from "../ui/cx";
import { EmptyState, LoadingBlock, PageContainer, PageHeader } from "../ui/primitives";
import { ErrorState } from "../ui/states";
import { DefinitionFlow } from "./DefinitionFlow";
import { ModelInspector } from "./ModelInspector";
import { ORIGIN_LABEL, ORIGIN_PLAIN, OriginIcon, StudioNextSteps, modelTitle } from "./shared";

const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;

function LibraryCard({ m, active, onSelect }: { m: ModelEntry; active: boolean; onSelect: () => void }) {
  const { spring } = useMotionPresets();
  const s = m.models[0];
  const valid = m.validation?.status === "pass";
  return (
    <li className="min-w-0">
      <button
        type="button"
        onClick={onSelect}
        aria-current={active ? "true" : undefined}
        title={`${m.location}${ORIGIN_PLAIN[m.origin] ? ` · ${ORIGIN_PLAIN[m.origin]}` : ""}`}
        className={cx(
          "relative w-full min-w-0 rounded-[10px] px-3 py-2.5 text-left transition-colors duration-150",
          active ? "bg-panel shadow-[var(--shadow-1)] ring-1 ring-[color:var(--hairline)]" : "hover:bg-hover",
        )}
      >
        {active && <motion.span layoutId="studio-library-active" transition={spring} aria-hidden className="absolute inset-y-2 left-0 w-[2px] rounded-full bg-accent-fill" />}
        <span className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-[14.5px] font-semibold tracking-[-0.01em] text-ink">{modelTitle(m)}</span>
          <span
            className={cx("inline-flex shrink-0 items-center gap-1 text-[12.5px]", valid ? "text-verified" : m.validation ? "text-danger" : "text-muted")}
            title={valid ? "Valid against Ossie 0.1.1 schema and lint" : undefined}
          >
            <span aria-hidden className={cx("size-1.5 rounded-full", valid ? "bg-verified-fill" : m.validation ? "bg-danger-fill" : "bg-faint")} />
            {valid ? "Valid" : m.validation ? `${m.validation.error_count} errors` : "Not validated"}
          </span>
        </span>
        <span className="mt-1 flex min-w-0 items-center gap-1.5 text-[13px] text-muted">
          <OriginIcon origin={m.origin} size={13} />
          <span className="truncate">{ORIGIN_LABEL[m.origin] ?? m.origin}</span>
          {m.revision && <span className="shrink-0 font-mono text-[12px]">{m.revision}</span>}
          {s && <span className="tnum ml-auto shrink-0">{n(s.metrics, "metric", "metrics")}</span>}
        </span>
      </button>
    </li>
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
            <Link href="/studio/roundtrip" className="inline-flex h-11 items-center gap-1.5 rounded-[10px] border border-hairline bg-panel px-3.5 text-[14px] font-medium text-ink hover:border-hairline-strong sm:h-9">
              <FlaskConical size={14} aria-hidden /> Round-trip
            </Link>
            <Link href="/studio/compare" className="inline-flex h-11 items-center gap-1.5 rounded-[10px] bg-cta px-3.5 text-[14px] font-medium text-on-cta hover:bg-cta-hover sm:h-9">
              <GitCompareArrows size={14} aria-hidden /> Compare models
            </Link>
          </>
        }
      />
      <div className="space-y-12">
        {/* Reserve a viewport of height so the model loading in does not push the content below it around (CLS). */}
        <div className="grid min-h-[100dvh] grid-cols-[minmax(0,1fr)] content-start gap-8 lg:grid-cols-[280px_minmax(0,1fr)]">
          <nav aria-label="Model library" data-tour="models" className="min-w-0 lg:sticky lg:top-[80px] lg:self-start">
            <h2 className="mb-2 flex items-center gap-2 px-1 text-[13px] font-medium text-muted">
              Models {count > 0 && <span className="tnum text-body">{count}</span>}
            </h2>
            {lib.isLoading && <LoadingBlock rows={4} label="Loading models" />}
            {lib.error && <ErrorState error={lib.error} compact onRetry={() => void lib.refetch()} />}
            {lib.data?.notes.map((note) => <p key={note} className="mb-2 rounded-[10px] bg-recessed px-3 py-2 text-[13px] text-muted">{note}</p>)}
            <ul className="space-y-0.5">
              {lib.data?.models.map((m) => (
                <LibraryCard key={m.id} m={m} active={m.id === selected} onSelect={() => router.push(`/studio?model=${encodeURIComponent(m.id)}`, { scroll: false })} />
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
        <Evidence title="How one definition reaches every system" defaultOpen={false}>
          <DefinitionFlow />
        </Evidence>
        <StudioNextSteps />
      </div>
    </PageContainer>
  );
}
