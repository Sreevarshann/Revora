import type { Metadata } from "next";

import { ModelBridge } from "@/components/bridge/ModelBridge";

export const metadata: Metadata = { title: "Model bridge" };

export default function Page() {
  return <ModelBridge />;
}
