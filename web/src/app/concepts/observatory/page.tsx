import type { Metadata } from "next";
import {
  Instrument_Serif,
  JetBrains_Mono,
  Space_Grotesk,
} from "next/font/google";

import { Observatory } from "@/components/concepts/observatory/Observatory";

const display = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-o-display",
});
const ui = Space_Grotesk({ subsets: ["latin"], variable: "--font-o-ui" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-o-mono" });

export const metadata: Metadata = { title: "Observatory · concept A" };

/** Concept A · Observatory: the live ontology as a constellation, with glass panels telling the story around it. */
export default function ObservatoryPage() {
  return (
    <Observatory
      fontClass={`${display.variable} ${ui.variable} ${mono.variable}`}
    />
  );
}
