"use client";

import { Compass, Database, Network, Sigma } from "lucide-react";

import { useAiStatus, useDataQuality, useInferences, useModelLibrary, useRoundTrip, useShacl } from "@/lib/api/hooks";

import { useSyncExternalStore } from "react";

import { NextSteps, Reveal } from "../ui/canvas";
import { cx } from "../ui/cx";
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

/** The section on show follows the URL hash, so /governance#quality deep links keep working. */
const SECTIONS = ["reconciliation", "quality", "reasoning", "lineage", "proposals", "interoperability"] as const;
type SectionId = (typeof SECTIONS)[number];
const HASH_EVENT = "revora:hash";
const subscribeHash = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  window.addEventListener(HASH_EVENT, cb);
  return () => {
    window.removeEventListener("hashchange", cb);
    window.removeEventListener(HASH_EVENT, cb);
  };
};
const readHash = (): SectionId => {
  const h = window.location.hash.slice(1) as SectionId;
  return SECTIONS.includes(h) ? h : "reconciliation";
};
function useSection(): [SectionId, (id: SectionId) => void] {
  const sel = useSyncExternalStore(subscribeHash, readHash, () => "reconciliation" as SectionId);
  const set = (id: SectionId) => {
    window.history.replaceState(null, "", `#${id}`);
    window.dispatchEvent(new Event(HASH_EVENT));
    // On narrow screens the cards fill the viewport, so bring the chosen section into view.
    if (window.matchMedia?.("(max-width: 1023px)").matches) {
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView?.({ block: "start" }));
    }
  };
  return [sel, set];
}

const WORST: VerdictTone[] = ["bad", "warn", "neutral", "ok"];
const worst = (a: Verdict, b: Verdict): Verdict => (WORST.indexOf(a.tone) <= WORST.indexOf(b.tone) ? a : b);

/** One compact status per section, each linking to its evidence below. Same queries as the sections (shared cache). */
function VerdictRow({ selected, onSelect }: { selected: SectionId; onSelect: (id: SectionId) => void }) {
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
    <nav aria-label="Verdicts" className="mb-8">
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((it, i) => (
          <Reveal as="li" index={i} key={it.href} className="min-w-0">
            <a
              href={it.href}
              aria-current={selected === it.href.slice(1) ? "true" : undefined}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                e.preventDefault();
                onSelect(it.href.slice(1) as SectionId);
              }}
              className={cx(
                "group flex h-full min-h-11 items-start gap-3 rounded-[14px] border p-4 transition-colors duration-150",
                selected === it.href.slice(1) ? "border-accent-fill bg-accent-soft/40" : "border-hairline bg-panel hover:border-hairline-strong hover:bg-hover",
              )}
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
                <span className="block text-[13px] font-medium text-muted">{it.label}</span>
                {it.verdict ? (
                  <span className="mt-1 block text-[16px] font-semibold leading-snug text-ink">{it.verdict.text}</span>
                ) : it.failed ? (
                  <span className="mt-1 block text-[16px] font-semibold leading-snug text-ink">Could not be checked: open for details</span>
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
  const [selected, setSelected] = useSection();
  // Every section stays mounted (its queries are shared with the verdicts); only the chosen one is shown.
  const show = (id: SectionId) => ({ hidden: selected !== id });
  return (
    <PageContainer>
      <PageHeader />
      <VerdictRow selected={selected} onSelect={setSelected} />
      <div>
        <div {...show("reconciliation")}><ReconciliationSection /></div>
        <div {...show("quality")}><QualitySection /></div>
        <div {...show("reasoning")}><ReasoningSection /></div>
        <div {...show("lineage")}><LineageSection /></div>
        <div {...show("proposals")}><ProposalsSection /></div>
        <div {...show("interoperability")}><InteroperabilitySection /></div>
      </div>
      <NextSteps
        className="mt-12"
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
