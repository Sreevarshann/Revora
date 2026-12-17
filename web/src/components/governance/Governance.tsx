"use client";

import { Compass, Database, Network, Sigma } from "lucide-react";

import { useAiStatus, useDataQuality, useInferences, useModelLibrary, useRoundTrip, useShacl } from "@/lib/api/hooks";

import { NextSteps, Reveal } from "../ui/canvas";
import { PageContainer, PageHeader, Skeleton } from "../ui/primitives";

import { InteroperabilitySection } from "./Interoperability";
import { LineageSection } from "./Lineage";
import { lineageVerdict, qualityVerdict, reasoningVerdict, shaclVerdict, type Verdict, type VerdictTone } from "./logic";
import { ProposalsSection, useProposalOverview } from "./Proposals";
import { QualitySection } from "./Quality";
import { ReasoningSection } from "./Reasoning";
import { ReconciliationSection, useReconciliation } from "./Reconciliation";
import { ToneIcon } from "./ui";

interface Summary {
  href: string;
  label: string;
  verdict: Verdict | null;
  failed?: boolean;
}

const WORST: VerdictTone[] = ["bad", "warn", "neutral", "ok"];
const worst = (a: Verdict, b: Verdict): Verdict => (WORST.indexOf(a.tone) <= WORST.indexOf(b.tone) ? a : b);

/** One compact status per section, each linking to its evidence below. Same queries as the sections (shared cache). */
function VerdictRow() {
  const rec = useReconciliation();
  const dq = useDataQuality();
  const shacl = useShacl();
  const inf = useInferences({ includeTypes: true });
  const lib = useModelLibrary();
  const rt = useRoundTrip();
  const props = useProposalOverview();
  const ai = useAiStatus();

  const quality: Verdict | null =
    dq.data && shacl.data
      ? (() => {
          const a = qualityVerdict(dq.data);
          const b = shaclVerdict(shacl.data);
          return { tone: worst(a, b).tone, text: `${a.text}; ${b.text.charAt(0).toLowerCase()}${b.text.slice(1)}` };
        })()
      : dq.data
        ? qualityVerdict(dq.data)
        : null;

  const items: Summary[] = [
    { href: "#reconciliation", label: "Metrics", verdict: rec.verdict, failed: Boolean(rec.summary.error || rec.native.error) },
    { href: "#quality", label: "Data quality", verdict: quality, failed: Boolean(dq.error) },
    { href: "#reasoning", label: "Reasoning", verdict: inf.data ? reasoningVerdict(inf.data) : null, failed: Boolean(inf.error) },
    { href: "#lineage", label: "Lineage", verdict: lib.data ? lineageVerdict(lib.data, rt.data) : null, failed: Boolean(lib.error) },
    { href: "#proposals", label: "Proposals", verdict: props.verdict, failed: Boolean(props.lib.error) },
    {
      href: "#interoperability",
      label: "Standards and AI",
      verdict: ai.data ? { tone: "neutral", text: ai.data.available ? `4 open standards; AI: ${ai.data.provider}` : "4 open standards; AI not enabled" } : null,
      failed: Boolean(ai.error),
    },
  ];

  return (
    <nav aria-label="Verdicts" className="mb-6">
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((it, i) => (
          <Reveal as="li" index={i} key={it.href} className="min-w-0">
            <a
              href={it.href}
              className="group flex h-full min-h-11 items-start gap-3 rounded-[12px] border border-hairline bg-panel p-4 transition-colors duration-200 hover:border-hairline-strong"
            >
              {/* The icon follows the data: a verdict's tone once it arrives, a failure mark on
                  error, and a neutral placeholder (not a spinner) while it loads. */}
              <span className="mt-0.5">
                {it.failed || it.verdict ? (
                  <ToneIcon tone={it.failed ? "bad" : it.verdict!.tone} size={18} />
                ) : (
                  <Skeleton className="size-[18px] rounded-full" />
                )}
              </span>
              <span className="min-w-0 flex-1" aria-live="polite">
                <span className="block text-[11px] font-semibold uppercase tracking-widest text-muted">{it.label}</span>
                {it.verdict ? (
                  <span className="mt-1 block text-[15px] font-semibold leading-snug text-ink">{it.verdict.text}</span>
                ) : it.failed ? (
                  <span className="mt-1 block text-[15px] font-semibold leading-snug text-ink">Could not be checked: see below</span>
                ) : (
                  <>
                    <span className="sr-only">Checking…</span>
                    <Skeleton className="mt-1.5 w-3/4" />
                  </>
                )}
              </span>
            </a>
          </Reveal>
        ))}
      </ul>
    </nav>
  );
}

export function Governance() {
  return (
    <PageContainer>
      <PageHeader />
      <VerdictRow />
      <div className="space-y-4">
        <ReconciliationSection />
        <QualitySection />
        <ReasoningSection />
        <LineageSection />
        <ProposalsSection />
        <InteroperabilitySection />
      </div>
      <NextSteps
        className="mt-8"
        steps={[
          { href: "/system", label: "Check the data source", description: "What Revora reads, and the safeguards it enforces.", icon: <Database size={15} /> },
          { href: "/studio", label: "Read the definitions", description: "The shared metric definitions behind every number.", icon: <Sigma size={15} /> },
          { href: "/explorer", label: "Explore the map", description: "See the entities these checks cover, and how they connect.", icon: <Network size={15} /> },
          { href: "/", label: "Back to the overview", description: "Start the journey again from today's operational health.", icon: <Compass size={15} /> },
        ]}
      />
    </PageContainer>
  );
}
