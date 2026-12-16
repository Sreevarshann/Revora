import type { Metadata } from "next";

import { Journey } from "@/components/snowflake/Journey";

export const metadata: Metadata = { title: "Snowflake semantic journey" };

export default function Page() {
  return <Journey />;
}
