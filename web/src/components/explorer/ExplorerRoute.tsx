"use client";

import { useSearchParams } from "next/navigation";

import { Explorer } from "./Explorer";

export function ExplorerRoute() {
  const params = useSearchParams();
  return <Explorer initialEntity={params.get("entity")} />;
}
