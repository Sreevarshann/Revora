import type { Metadata } from "next";
import { Suspense } from "react";

import { ExploreNextSteps } from "@/components/explorer/ExploreNextSteps";
import { ExplorerRoute } from "@/components/explorer/ExplorerRoute";
import { ExplorerSkeleton } from "@/components/explorer/ExplorerFrame";
import { PageContainer, PageHeader } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Relationships" };

export default function ExplorerPage() {
  return (
    <PageContainer wide className="lg:pt-8">
      <PageHeader compact />
      <Suspense fallback={<ExplorerSkeleton label="Loading the explorer" />}>
        <ExplorerRoute />
      </Suspense>
      <ExploreNextSteps className="mt-10" />
    </PageContainer>
  );
}
