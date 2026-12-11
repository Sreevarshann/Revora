"use client";

import { useSyncExternalStore } from "react";

/** Subscribes to a media query. Server render assumes a desktop match (the shell's default layout). */
export function useMedia(query: string, serverValue = true): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => serverValue,
  );
}

export const DESKTOP_QUERY = "(min-width: 1024px)";
export const PHONE_QUERY = "(max-width: 639px)";
