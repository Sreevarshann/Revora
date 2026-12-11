import type { Metadata } from "next";
import { Suspense } from "react";

import { ExplorerRoute } from "@/components/explorer/ExplorerRoute";
import { LoadingBlock } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Ontology Explorer" };

export default function ExplorerPage() {
  return (
    <Suspense fallback={<div className="p-6"><LoadingBlock rows={6} label="Loading the explorer" /></div>}>
      <ExplorerRoute />
    </Suspense>
  );
}
