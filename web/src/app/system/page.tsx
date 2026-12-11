import type { Metadata } from "next";

import { SystemPage } from "@/components/system/SystemPage";

export const metadata: Metadata = { title: "System" };

export default function Page() {
  return <SystemPage />;
}
