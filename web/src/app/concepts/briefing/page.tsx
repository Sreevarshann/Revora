import type { Metadata } from "next";

import { Briefing } from "@/components/concepts/briefing/Briefing";
import { briefingFontVars } from "@/components/concepts/briefing/fonts";

export const metadata: Metadata = { title: "Intelligence Briefing · Concept B" };

/** Concept B · Briefing: an editorial, footnoted reading of Revora's live data. */
export default function BriefingPage() {
  return <Briefing fontClass={briefingFontVars} />;
}
