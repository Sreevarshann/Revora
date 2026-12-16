"use client";

import type { ReactNode } from "react";

import { ByMode, Tile } from "../ui/canvas";

/**
 * One concept of the Ontology Lab, taught in the same three beats every time: a plain
 * explanation (what it is and why it matters), an interactive demonstration on the live data,
 * and expandable technical evidence. Expert mode replaces the plain lead with the technical one.
 */
export function Chapter({ id, number, title, icon, guided, expert, children }: {
  id: string;
  number: number;
  title: string;
  icon: ReactNode;
  guided: ReactNode;
  expert: ReactNode;
  children: ReactNode;
}) {
  return (
    <Tile id={id} className="scroll-mt-24" eyebrow={`Concept ${number}`} title={title} icon={icon} accent={number === 1}>
      <div className="space-y-4">
        <div className="max-w-3xl text-[14px] leading-relaxed text-body">
          <ByMode guided={guided} expert={expert} />
        </div>
        {children}
      </div>
    </Tile>
  );
}

/** A small "try it" label that marks where the interactive part of a chapter starts. */
export function TryIt({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">
      <span aria-hidden className="h-px w-5 bg-[color:var(--accent-fill)]" />
      {children}
    </p>
  );
}
