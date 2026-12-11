import type { Metadata } from "next";

import { SemanticViews } from "@/components/system/SemanticViews";

export const metadata: Metadata = { title: "Semantic views" };

export default function SemanticViewsPage() {
  return <SemanticViews />;
}
