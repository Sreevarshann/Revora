"use client";

import { ArrowRight, BookOpen, Check, CircleAlert } from "lucide-react";
import Link from "next/link";

import { useModelLibrary, useOntology, useRoundTrip } from "@/lib/api/hooks";

import { AnimatedNumber, ByMode, ExpertOnly, Term, Tile } from "../ui/canvas";
import { Chip, LoadingBlock } from "../ui/primitives";
import { ErrorState } from "../ui/states";

/**
 * Understand: the shared vocabulary (ontology classes) and the semantic models that define
 * every metric. Both are read from Git, so this tile keeps working when Snowflake is not.
 */
export function DefinitionsTile() {
  const onto = useOntology();
  const lib = useModelLibrary();
  const rt = useRoundTrip();
  const files = lib.data?.models ?? [];
  const passing = files.filter((f) => f.validation?.status === "pass").length;
  const shown = (onto.data?.classes ?? []).filter((c) => (c.direct_instances ?? 0) > 0).slice(0, 6);

  return (
    <Tile
      className="h-full"
      eyebrow="Understand"
      icon={<BookOpen size={15} />}
      title={<ByMode guided="Shared definitions" expert="Ontology and Ossie models" />}
      actions={
        <Link href="/studio" className="inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-[12.5px] font-medium text-accent hover:bg-accent-soft sm:min-h-8">
          Open the studio <ArrowRight size={13} aria-hidden />
        </Link>
      }
      bodyClassName="flex flex-col gap-3"
    >
      <div className="rounded-[14px] bg-recessed p-4">
        {onto.isLoading && <LoadingBlock label="Loading the ontology" rows={2} />}
        {onto.error && <ErrorState error={onto.error} compact onRetry={() => void onto.refetch()} />}
        {onto.data && (
          <>
            <p className="flex items-baseline gap-2">
              <span className="font-display text-[26px] font-semibold leading-none tracking-[-0.03em] text-ink"><AnimatedNumber value={onto.data.classes.length} /></span>
              <span className="text-[13.5px] font-medium text-ink">Classes</span>
              {onto.data.findings.length === 0
                ? <Chip tone="verified" className="ml-auto"><Check size={12} aria-hidden /> Valid</Chip>
                : <Chip tone="warning" className="ml-auto"><CircleAlert size={12} aria-hidden /> {onto.data.findings.length} findings</Chip>}
            </p>
            <p className="mt-1.5 text-[12.5px] leading-snug text-body">
              Kinds of thing Revora understands, defined once in the <Term id="ontology">ontology</Term>.
            </p>
            {shown.length > 0 && (
              <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Classes with records">
                {shown.map((c) => <li key={c.name}><Chip>{c.label ?? c.name}</Chip></li>)}
              </ul>
            )}
            <ExpertOnly>
              <p className="mt-2 font-mono text-[11.5px] text-muted">{onto.data.properties.length} object properties · {onto.data.triple_count} triples</p>
            </ExpertOnly>
          </>
        )}
      </div>

      <div className="rounded-[14px] bg-recessed p-4">
        {lib.isLoading && <LoadingBlock label="Loading semantic models" rows={2} />}
        {lib.error && <ErrorState error={lib.error} compact onRetry={() => void lib.refetch()} />}
        {lib.data && (
          <>
            <p className="flex items-baseline gap-2">
              <span className="font-display text-[26px] font-semibold leading-none tracking-[-0.03em] text-ink"><AnimatedNumber value={files.length} /></span>
              <span className="text-[13.5px] font-medium text-ink">semantic model{files.length === 1 ? "" : "s"}</span>
              <Chip tone={passing === files.length ? "verified" : "warning"} className="ml-auto">
                {passing === files.length ? <Check size={12} aria-hidden /> : <CircleAlert size={12} aria-hidden />}
                {passing} of {files.length} valid
              </Chip>
            </p>
            <p className="mt-1.5 text-[12.5px] leading-snug text-body">
              <Term id="ossie">Apache Ossie</Term> models define each metric once; {passing} of {files.length} pass the schema and lint checks.
            </p>
            {rt.data && (
              <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
                <Chip tone={rt.data.verdict === "ROUND-TRIP VERIFIED" ? "verified" : "warning"}>{rt.data.verdict}</Chip>
                <span className="tnum"><Term id="round-trip">Round-trip</Term> {rt.data.passed}/{rt.data.total} tests</span>
              </p>
            )}
          </>
        )}
      </div>
      <p className="mt-auto text-[11.5px] text-muted">Read from Git, so definitions stay available even when Snowflake is not.</p>
    </Tile>
  );
}
