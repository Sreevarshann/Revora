import type { Metadata } from "next";

import { Governance } from "@/components/governance/Governance";

export const metadata: Metadata = { title: "Trust centre" };

export default function Page() {
  return <Governance />;
}
