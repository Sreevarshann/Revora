import type { Metadata } from "next";
import { Suspense } from "react";

import { Studio } from "@/components/studio/Studio";
import { LoadingBlock, PageContainer } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Semantic Studio" };

export default function StudioPage() {
  return (
    <Suspense fallback={<PageContainer><LoadingBlock rows={6} label="Loading Semantic Studio" /></PageContainer>}>
      <Studio />
    </Suspense>
  );
}
