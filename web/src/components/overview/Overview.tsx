"use client";

import { BookOpen, Network, Radar } from "lucide-react";

import { NextSteps, Reveal } from "../ui/canvas";
import { PageContainer, PageHeader } from "../ui/primitives";
import { ArchitectureTile } from "./ArchitectureTile";
import { DefinitionsTile } from "./DefinitionsTile";
import { Hero } from "./Hero";
import { JourneyStrip } from "./JourneyStrip";
import { PillarsTile } from "./PillarsTile";
import { PostureTile } from "./PostureTile";
import { RelationshipTile } from "./RelationshipTile";
import { TrustTile } from "./TrustTile";

export const OVERVIEW_TITLE = "Enterprise Ontology & Semantic Intelligence";

/**
 * Discover: "What does Revora demonstrate?" The first screen a visitor sees: the three
 * technologies and how they connect, then the live demonstration scenario (IT operations) that
 * exercises them. Every figure comes from a live API response; nothing here is simulated.
 */
export function Overview() {
  return (
    <PageContainer>
      <PageHeader
        title={OVERVIEW_TITLE}
        description="Revora demonstrates connected enterprise knowledge end to end: a formal ontology (RDF, OWL, SHACL) models the business, Apache Ossie defines its metrics portably, and Snowflake Semantic Views execute and govern them, with evidence behind every answer. The example is a synthetic IT-operations estate, read live from Snowflake."
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Reveal className="lg:col-span-12">
          <PillarsTile />
        </Reveal>
        <Reveal className="lg:col-span-12">
          <Hero />
        </Reveal>
        <Reveal index={1} className="min-w-0 lg:col-span-5">
          <div data-tour="posture" className="h-full">
            <PostureTile />
          </div>
        </Reveal>
        <Reveal index={2} className="min-w-0 lg:col-span-7">
          <RelationshipTile />
        </Reveal>
        <Reveal index={3} className="min-w-0 lg:col-span-7">
          <TrustTile />
        </Reveal>
        <Reveal index={4} className="min-w-0 lg:col-span-5">
          <DefinitionsTile />
        </Reveal>
        <Reveal index={5} className="min-w-0 lg:col-span-12">
          <JourneyStrip />
        </Reveal>
        <Reveal index={6} className="min-w-0 lg:col-span-12">
          <ArchitectureTile />
        </Reveal>
      </div>
      <NextSteps
        className="mt-8"
        steps={[
          { href: "/ontology", label: "Learn the ontology", description: "Classes, triples, reasoning and SHACL rules, demonstrated on live records.", icon: <Network size={15} /> },
          { href: "/studio", label: "Open Ossie Studio", description: "The Apache Ossie models that define every metric once, and their round-trip into Snowflake.", icon: <BookOpen size={15} /> },
          { href: "/intelligence", label: "Trace an incident's impact", description: "See the ontology at work: follow an incident to the owners and resources it reaches.", icon: <Radar size={15} /> },
        ]}
      />
    </PageContainer>
  );
}
