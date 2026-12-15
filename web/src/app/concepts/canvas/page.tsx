import type { Metadata } from "next";

import { CanvasApp } from "@/components/concepts/canvas/CanvasApp";

export const metadata: Metadata = {
  title: "Concept C · Canvas",
  description: "Design prototype: a command-first canvas of live intelligence tiles with a pivotable ontology lens.",
};

export default function CanvasConceptPage() {
  return <CanvasApp />;
}
