"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Experience level, shared by every page.
 *   guided  Plain-English labels, business explanations, simplified visuals, suggested next
 *           steps. Technical evidence stays one click away in collapsed panels. The default.
 *   expert  Full terminology, ontology classes, RDF/OWL/SHACL, Ossie YAML, query evidence and
 *           advanced graph controls, open by default.
 * Only presentation changes: both levels read the same live API responses.
 */
export type Experience = "guided" | "expert";

export const EXPERIENCE_KEY = "revora.experience";
const listeners = new Set<() => void>();

function read(): Experience {
  try {
    return localStorage.getItem(EXPERIENCE_KEY) === "expert" ? "expert" : "guided";
  } catch {
    return "guided";
  }
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

export function setExperience(next: Experience) {
  try {
    localStorage.setItem(EXPERIENCE_KEY, next);
  } catch {
    /* not persisted; still applies to this page through the listeners below */
  }
  document.documentElement.dataset.experience = next;
  listeners.forEach((l) => l());
}

export function useExperience(): { mode: Experience; expert: boolean; guided: boolean; setMode: (m: Experience) => void } {
  const mode = useSyncExternalStore(subscribe, read, () => "guided" as Experience);
  const setMode = useCallback((m: Experience) => setExperience(m), []);
  return { mode, expert: mode === "expert", guided: mode === "guided", setMode };
}
