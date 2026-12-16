import type { Metadata } from "next";

import { Interop } from "@/components/studio/Interop";

export const metadata: Metadata = { title: "Metric interoperability" };

export default function Page() {
  return <Interop />;
}
