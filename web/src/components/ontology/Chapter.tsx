"use client";

import type { ReactNode } from "react";

import { ByMode } from "../ui/canvas";
import { Clamp } from "../ui/primitives";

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
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-24 border-t border-hairline pt-10 first:border-t-0 first:pt-0">
      <div className="flex items-center gap-2 text-[13.5px] text-muted">
        <span aria-hidden className="[&_svg]:size-4">{icon}</span>
        Concept {number}
      </div>
      <h2 id={`${id}-h`} className="mt-1.5 font-display text-[26px] font-semibold tracking-[-0.03em] text-ink">{title}</h2>
      <Clamp className="mt-2 max-w-[68ch] text-[16px] leading-relaxed text-body">
        <ByMode guided={guided} expert={expert} />
      </Clamp>
      <div className="mt-6 space-y-4">{children}</div>
    </section>
  );
}

/** A small "try it" label that marks where the interactive part of a chapter starts. */
export function TryIt({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-[13px] font-medium text-accent">
      <span aria-hidden className="h-px w-5 bg-[color:var(--accent-fill)]" />
      {children}
    </p>
  );
}
