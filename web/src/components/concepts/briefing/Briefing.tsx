"use client";

import clsx from "clsx";
import { motion, useReducedMotion, useScroll, useSpring } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { useIncidentSummary } from "@/lib/api/hooks";

import { BlastRadius } from "./BlastRadius";
import { Lineage } from "./Lineage";
import { fmtDate } from "./lib";
import { Metrics } from "./Metrics";
import { OntologyMap } from "./OntologyMap";
import { Posture } from "./Posture";
import { FOCUS, MONO, SERIF } from "./ui";

const CHAPTERS = [
  { id: "posture", n: "1", title: "Today’s posture" },
  { id: "hurts", n: "2", title: "Where it hurts" },
  { id: "map", n: "3", title: "The map" },
  { id: "numbers", n: "4", title: "Numbers you can trust" },
  { id: "lineage", n: "A", title: "Model lineage" },
];

const SECTIONS = [
  { href: "/", label: "Overview" },
  { href: "/intelligence", label: "Intelligence" },
  { href: "/explorer", label: "Ontology" },
  { href: "/studio", label: "Semantic models" },
  { href: "/semantic-views", label: "Semantic views" },
  { href: "/system", label: "Governance" },
];

/** Tracks which chapter is being read, for the sticky index. */
function useActiveChapter(): string {
  const [active, setActive] = useState(CHAPTERS[0].id);
  useEffect(() => {
    const els = CHAPTERS.map((c) => document.getElementById(c.id)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit) setActive(hit.target.id);
      },
      { rootMargin: "-35% 0px -60% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  return active;
}

function Masthead() {
  const summary = useIncidentSummary();
  const stamp = summary.data?.provenance.generated_at;
  const edition = stamp ? fmtDate(stamp, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "Live edition";
  return (
    <header className="border-b border-[color:var(--b-ink)] bg-[color:var(--b-paper)]">
      <div className="mx-auto max-w-[1240px] px-5 md:px-10">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-b border-[color:var(--b-rule)] py-3 text-[11px] uppercase tracking-[0.16em] text-[color:var(--b-muted)]">
          <span>{edition}</span>
          <span className="hidden md:inline">IT operations · ontology · governed semantics</span>
          <Link href="/concepts" className={clsx(FOCUS, "hover:text-[color:var(--b-ink)]")}>
            All concepts
          </Link>
        </div>
        <div className="flex flex-col items-start gap-4 py-6 md:flex-row md:items-end md:justify-between">
          <Link href="/concepts/briefing" className={clsx(FOCUS, "block")} aria-label="Revora Intelligence Briefing, top">
            <span className={clsx(SERIF, "block text-[40px] font-semibold leading-none tracking-[0.18em] text-[color:var(--b-ink)] md:text-[52px]")}>REVORA</span>
            <span className={clsx(SERIF, "mt-1 block text-[17px] italic text-[color:var(--b-oxblood)]")}>Intelligence Briefing</span>
          </Link>
          <nav aria-label="Product areas" className="-mx-1 flex max-w-full flex-wrap gap-x-1 gap-y-1 text-[13px]">
            {SECTIONS.map((s, i) => (
              <Link
                key={s.href}
                href={s.href}
                className={clsx(
                  FOCUS,
                  "px-2 py-1 text-[color:var(--b-body)] underline-offset-4 hover:text-[color:var(--b-ink)] hover:underline",
                  i === 0 && "font-semibold text-[color:var(--b-ink)]",
                )}
              >
                {s.label}
              </Link>
            ))}
          </nav>
        </div>
      </div>
      <div aria-hidden="true" className="h-[3px] border-t border-[color:var(--b-ink)]" />
    </header>
  );
}

function ChapterIndex({ active }: { active: string }) {
  const reduce = useReducedMotion();
  return (
    <>
      {/* Desktop: a sticky index in the left margin. */}
      <nav aria-label="Chapters" className="sticky top-10 hidden self-start lg:block">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[color:var(--b-muted)]">In this briefing</p>
        <ol className="mt-4 space-y-1 border-l border-[color:var(--b-rule)]">
          {CHAPTERS.map((c) => {
            const on = c.id === active;
            return (
              <li key={c.id} className="relative">
                {on ? (
                  <motion.span
                    layoutId="b-index-mark"
                    aria-hidden="true"
                    className="absolute -left-px top-0 h-full w-[2px] bg-[color:var(--b-oxblood)]"
                    transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 380, damping: 34 }}
                  />
                ) : null}
                <a
                  href={`#${c.id}`}
                  aria-current={on ? "location" : undefined}
                  className={clsx(FOCUS, "flex gap-3 py-2 pl-4 pr-2 text-[14px] leading-snug transition-colors", on ? "text-[color:var(--b-ink)]" : "text-[color:var(--b-muted)] hover:text-[color:var(--b-ink)]")}
                >
                  <span className={clsx(SERIF, "w-3 shrink-0 italic", on && "text-[color:var(--b-oxblood)]")}>{c.n}</span>
                  <span className={clsx(on && "font-semibold")}>{c.title}</span>
                </a>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Mobile and tablet: a sticky bar under the masthead. */}
      <nav aria-label="Chapters" className="sticky top-0 z-20 -mx-5 border-b border-[color:var(--b-rule)] bg-[color:color-mix(in_oklab,var(--b-paper)_92%,transparent)] px-5 backdrop-blur-sm md:-mx-10 md:px-10 lg:hidden">
        <ol className="flex gap-1 overflow-x-auto py-2 [scrollbar-width:none]">
          {CHAPTERS.map((c) => {
            const on = c.id === active;
            return (
              <li key={c.id} className="shrink-0">
                <a
                  href={`#${c.id}`}
                  aria-current={on ? "location" : undefined}
                  className={clsx(
                    FOCUS,
                    "block rounded-full px-3 py-1.5 text-[12.5px] whitespace-nowrap transition-colors",
                    on ? "bg-[color:var(--b-ink)] text-[color:var(--b-paper)]" : "text-[color:var(--b-body)]",
                  )}
                >
                  <span className={clsx(SERIF, "mr-1.5 italic")}>{c.n}</span>
                  {c.title}
                </a>
              </li>
            );
          })}
        </ol>
      </nav>
    </>
  );
}

function ReadingProgress() {
  const { scrollYProgress } = useScroll();
  const reduce = useReducedMotion();
  const x = useSpring(scrollYProgress, { stiffness: 140, damping: 30, restDelta: 0.001 });
  return <motion.div aria-hidden="true" className="fixed inset-x-0 top-0 z-30 h-[2px] origin-left bg-[color:var(--b-oxblood)]" style={{ scaleX: reduce ? scrollYProgress : x }} />;
}

/** Concept B · Briefing: the live state of Revora told as an editorial intelligence briefing. */
export function Briefing({ fontClass }: { fontClass: string }) {
  const active = useActiveChapter();
  return (
    <div
      data-concept="briefing"
      className={clsx(
        fontClass,
        "min-h-dvh bg-[color:var(--b-paper)] font-[family-name:var(--b-font-sans)] text-[color:var(--b-body)] antialiased selection:bg-[color:var(--b-highlight)]",
      )}
    >
      <a href="#briefing-main" className={clsx(FOCUS, "sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:bg-[color:var(--b-card)] focus:px-3 focus:py-2")}>
        Skip to the briefing
      </a>
      <ReadingProgress />
      <Masthead />
      <div className="mx-auto max-w-[1240px] px-5 md:px-10 lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-14">
        <ChapterIndex active={active} />
        <main id="briefing-main" className="min-w-0 pt-6 lg:pt-10">
          <Posture />
          <BlastRadius />
          <OntologyMap />
          <Metrics />
          <Lineage />
        </main>
      </div>
      <footer className="border-t border-[color:var(--b-ink)]">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-2 px-5 py-8 text-[12px] text-[color:var(--b-muted)] md:flex-row md:justify-between md:px-10">
          <p>
            <span className={clsx(SERIF, "italic text-[color:var(--b-ink)]")}>Colophon.</span> Every figure is read live through the Revora API; superscripts lead to the table, view and
            Snowflake query behind it. All entities are synthetic.
          </p>
          <p className={MONO}>Concept B · Briefing · prototype</p>
        </div>
      </footer>
    </div>
  );
}
