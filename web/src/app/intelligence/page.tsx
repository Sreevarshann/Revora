import type { Metadata } from "next";
import { Suspense } from "react";

import { Intelligence } from "@/components/intelligence/Intelligence";
import { LoadingBlock } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Intelligence" };

export default function IntelligencePage() {
  return (
    <Suspense fallback={<div className="p-6"><LoadingBlock rows={6} /></div>}>
      <Intelligence />
    </Suspense>
  );
}
