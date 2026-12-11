"use client";

import { useSearchParams } from "next/navigation";

import { Explorer } from "./Explorer";

export function ExplorerRoute() {
  const params = useSearchParams();
  const entity = params.get("entity");
  // Keyed on the entity so a palette jump while already on /explorer re-focuses the graph.
  return <Explorer key={entity ?? ""} initialEntity={entity} />;
}
