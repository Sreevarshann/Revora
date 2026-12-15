"use client";

import { BookOpenCheck, ShieldCheck, Siren } from "lucide-react";

import { NextSteps } from "../ui/canvas";

/** Where the Explore stage leads: investigate, understand the definitions, verify. */
export function ExploreNextSteps({ className }: { className?: string }) {
  return (
    <NextSteps
      className={className}
      steps={[
        { href: "/intelligence", label: "Investigate an incident", description: "Follow an incident to every application, resource and team it reaches, with evidence.", icon: <Siren size={15} /> },
        { href: "/studio", label: "Shared definitions", description: "See the governed metrics these entities feed, defined once for every system.", icon: <BookOpenCheck size={15} /> },
        { href: "/governance", label: "Verify", description: "Check the rules, data quality and reasoning behind every link on the map.", icon: <ShieldCheck size={15} /> },
      ]}
    />
  );
}
