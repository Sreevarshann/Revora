import type { Metadata } from "next";

import { RoundTripLab } from "@/components/studio/RoundTrip";

export const metadata: Metadata = { title: "Round-trip" };

export default function RoundTripPage() {
  return <RoundTripLab />;
}
