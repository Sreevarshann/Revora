"use client";

import { Boxes, FlaskConical, GitCompareArrows } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

import { useModelLibrary } from "@/lib/api/hooks";

import { Chip, EmptyState, LoadingBlock, PageHeader } from "../ui/primitives";
import { ErrorState } from "../ui/states";
import { ModelInspector } from "./ModelInspector";
import { ORIGIN_LABEL, ValidationChip, modelTitle } from "./shared";

export function Studio() {
  const lib = useModelLibrary();
  const params = useSearchParams();
  const router = useRouter();
  const selected = params.get("model") ?? lib.data?.models[0]?.id ?? null;
  return (
    <div className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 lg:px-8">
      <PageHeader eyebrow="Apache Ossie 0.1.1" title="Ossie Studio"
        description="See what each semantic model contains, whether it is valid, and what has changed. Validation uses the pinned Ossie schema and the same checker as the CLI. Nothing here writes to Snowflake."
        actions={
          <>
            <Link href="/studio/roundtrip" className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-hairline bg-panel px-3 text-[13px] font-medium text-ink hover:bg-recessed">
              <FlaskConical size={14} aria-hidden /> Round-trip lab
            </Link>
            <Link href="/studio/compare" className="inline-flex h-8 items-center gap-1.5 rounded-[6px] bg-accent px-3 text-[13px] font-medium text-on-accent hover:brightness-110">
              <GitCompareArrows size={14} aria-hidden /> Compare models
            </Link>
          </>
        } />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <nav aria-label="Model library" className="space-y-2">
          <h2 className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-muted">Library</h2>
          {lib.isLoading && <LoadingBlock rows={4} />}
          {lib.error && <ErrorState error={lib.error} compact />}
          {lib.data?.notes.map((n) => <p key={n} className="text-[12px] text-muted">{n}</p>)}
          <ul className="space-y-1.5">
            {lib.data?.models.map((m) => {
              const active = m.id === selected;
              const s = m.models[0];
              return (
                <li key={m.id}>
                  <button type="button" onClick={() => router.push(`/studio?model=${encodeURIComponent(m.id)}`)} aria-current={active ? "true" : undefined}
                    className={`w-full rounded-[8px] border p-3 text-left transition-colors duration-150 ${active ? "border-accent-fill bg-panel ring-1 ring-accent-fill" : "border-hairline bg-panel hover:bg-recessed"}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13px] font-semibold text-ink">{modelTitle(m)}</span>
                      <ValidationChip v={m.validation} />
                    </div>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-muted">{m.location}</p>
                    {s && (
                      <p className="tnum mt-1.5 text-[12px] text-body">
                        {s.datasets} datasets · {s.fields} fields · {s.relationships} relationships · {s.metrics} metrics
                      </p>
                    )}
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      <Chip>{ORIGIN_LABEL[m.origin] ?? m.origin}</Chip>
                      {s?.dialects.map((d) => <Chip key={d}>{d}</Chip>)}
                      {s?.has_custom_extensions && <Chip tone="warning">extensions</Chip>}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
        <section aria-label="Model inspector" className="min-w-0">
          {selected ? <ModelInspector id={selected} /> : !lib.isLoading && (
            <EmptyState title="No models found" icon={<Boxes size={22} />}>Add Ossie YAML under <code className="font-mono">semantic/</code>.</EmptyState>
          )}
        </section>
      </div>
    </div>
  );
}
