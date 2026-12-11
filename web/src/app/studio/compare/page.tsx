import type { Metadata } from "next";

import { Compare } from "@/components/studio/Compare";

export const metadata: Metadata = { title: "Compare models" };

export default function ComparePage() {
  return <Compare />;
}
