"use client";

import { BookOpen, Network, Radar } from "lucide-react";

import { NextSteps, Reveal } from "../ui/canvas";
import { PageContainer, PageHeader } from "../ui/primitives";
import { DefinitionsTile } from "./DefinitionsTile";
import { Hero } from "./Hero";
import { JourneyStrip } from "./JourneyStrip";
import { PostureTile } from "./PostureTile";
import { RelationshipTile } from "./RelationshipTile";
import { TrustTile } from "./TrustTile";

export const OVERVIEW_TITLE = "See how your IT estate fits together";

/**
 * Discover: "What is happening?" The first screen a visitor sees. It says what Revora is, what
 * is wrong right now and what each incident touches, and shows that every number is backed by
 * evidence. Every figure comes from a live API response; nothing here is simulated.
 */
export function Overview() {
  return (
    <PageContainer>
      <PageHeader
        title={OVERVIEW_TITLE}
        description="Revora maps how an organisation's IT connects, from departments to applications, cloud resources and incidents. It shows what each incident affects and backs every number with evidence from the Snowflake data underneath."
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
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
      </div>
      <NextSteps
        className="mt-8"
        steps={[
          { href: "/explorer", label: "Explore the relationship map", description: "See who owns what and what runs where, with open incidents flagged.", icon: <Network size={15} /> },
          { href: "/intelligence", label: "Trace an incident's impact", description: "Follow an incident to the applications, owners and resources it reaches.", icon: <Radar size={15} /> },
          { href: "/studio", label: "Read the shared definitions", description: "Open the semantic models that define every metric once.", icon: <BookOpen size={15} /> },
        ]}
      />
    </PageContainer>
  );
}
