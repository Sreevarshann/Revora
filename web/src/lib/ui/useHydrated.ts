"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * False while React hydrates server-rendered HTML, true afterwards and for every client-only
 * render. Server snapshots are used exactly during hydration, so a component can render what the
 * server rendered first and its client state right after, without a mismatch.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(subscribe, () => true, () => false);
}
