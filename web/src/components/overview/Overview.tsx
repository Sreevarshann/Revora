"use client";

import { ArrowRight, Compass } from "lucide-react";
import Link from "next/link";

import { startTour } from "../onboarding/Tour";
import { Reveal } from "../ui/canvas";
import { PageContainer } from "../ui/primitives";
import { ArchitectureTile } from "./ArchitectureTile";
import { EntryPoints } from "./EntryPoints";
import { HeroFlow } from "./HeroFlow";
import { RelationshipTile } from "./RelationshipTile";
import { RightNow } from "./RightNow";
import { TrustTile } from "./TrustTile";
import { Snapshot } from "./Snapshot";

export const OVERVIEW_TITLE = "Enterprise Ontology & Semantic Intelligence";

/**
 * Discover: the first screen. One idea (connected data, trusted meaning), the real architecture
 * that delivers it, what the live estate looks like right now, and four ways in. Every figure
 * comes from a live API response; nothing here is simulated or hard-coded.
 */
export function Overview() {
  return (
    <PageContainer className="lg:pt-14">
      <section aria-labelledby="overview-h" className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-14">
        <div className="min-w-0">
          <p className="text-[14px] font-medium text-muted">{OVERVIEW_TITLE}</p>
          <h1 id="overview-h" className="mt-3 font-display text-[40px] font-semibold leading-[1.02] tracking-[-0.045em] text-ink sm:text-[52px] xl:text-[58px]">
            Connected data.
            <br />
            <span className="text-muted">Trusted meaning.</span>
          </h1>
          <p className="mt-5 max-w-[30rem] text-[17px] leading-relaxed text-body">
            Explore how enterprise data, relationships and governed metrics work together, live on Snowflake.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-2.5">
            <Link
              href="/explorer"
              className="inline-flex h-11 items-center gap-1.5 rounded-[12px] bg-cta px-5 text-[15px] font-medium text-on-cta transition-[background,transform] duration-150 hover:bg-cta-hover active:scale-[0.98]"
            >
              Explore relationships <ArrowRight size={16} aria-hidden />
            </Link>
            <button
              type="button"
              onClick={startTour}
              className="inline-flex h-11 items-center gap-1.5 rounded-[12px] px-4 text-[15px] font-medium text-ink transition-colors duration-150 hover:bg-hover"
            >
              <Compass size={16} aria-hidden /> Take the tour
            </button>
          </div>
        </div>
        <Reveal className="min-w-0">
          <HeroFlow />
        </Reveal>
      </section>

      <Reveal index={1} className="mt-14 lg:mt-20">
        <Snapshot />
      </Reveal>

      <div className="mt-14 grid grid-cols-1 gap-5 lg:mt-16 lg:grid-cols-12">
        <Reveal index={2} className="min-w-0 lg:col-span-5">
          <div data-tour="posture" className="h-full">
            <RightNow />
          </div>
        </Reveal>
        <Reveal index={3} className="min-w-0 lg:col-span-7">
          <RelationshipTile />
        </Reveal>
        <Reveal index={4} className="min-w-0 lg:col-span-12">
          <TrustTile />
        </Reveal>
      </div>

      <section aria-labelledby="explore-h" className="mt-16 lg:mt-20">
        <h2 id="explore-h" className="font-display text-[26px] font-semibold tracking-[-0.03em] text-ink">Explore the workspace</h2>
        <p className="mt-1.5 text-[16px] text-muted">Four views, one shared meaning.</p>
        <EntryPoints className="mt-6" />
      </section>

      <section aria-labelledby="arch-h" className="mt-16 lg:mt-20">
        <h2 id="arch-h" className="font-display text-[26px] font-semibold tracking-[-0.03em] text-ink">How Revora runs</h2>
        <p className="mt-1.5 text-[16px] text-muted">Pick a flow to see which parts take part.</p>
        <div className="mt-6">
          <ArchitectureTile headless />
        </div>
      </section>
    </PageContainer>
  );
}
