import type { Metadata } from "next";
import { Suspense } from "react";

import { Studio } from "@/components/studio/Studio";
import { LoadingBlock } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Ossie Studio" };

export default function StudioPage() {
  return (
    <Suspense fallback={<div className="p-6"><LoadingBlock rows={6} /></div>}>
      <Studio />
    </Suspense>
  );
}
