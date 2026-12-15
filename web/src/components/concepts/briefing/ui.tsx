"use client";

import clsx from "clsx";
import { animate, motion, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type React from "react";

import type { Provenance } from "./types";
import { fmtStamp, sourceLabel } from "./lib";

export const SERIF = "font-[family-name:var(--b-font-serif)]";
export const MONO = "font-[family-name:var(--b-font-mono)]";
export const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--b-oxblood)] focus-visible:rounded-[2px]";
export const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * Fades and lifts content into place once, when a fifth of it is visible. Anything already on screen at
 * mount is shown at once (checked on the first frame), and a timed fallback guarantees nothing stays hidden.
 */
export function Reveal({ children, delay = 0, className, as = "div" }: { children: ReactNode; delay?: number; className?: string; as?: "div" | "li" | "p" }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.2 });
  const [forced, setForced] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const r = ref.current?.getBoundingClientRect();
      if (r && r.top < window.innerHeight && r.bottom > 0) setForced(true);
    });
    const fallback = window.setTimeout(() => setForced(true), 2500);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(fallback);
    };
  }, []);

  const show = reduce || seen || forced;
  const props = {
    className,
    initial: reduce ? false : ({ opacity: 0, y: 14 } as const),
    animate: show ? { opacity: 1, y: 0 } : { opacity: 0, y: 14 },
    transition: { duration: 0.7, delay: show && forced && !seen ? Math.min(delay, 0.3) : delay, ease: EASE },
    children,
  };
  if (as === "li") return <motion.li ref={ref as React.Ref<HTMLLIElement>} {...props} />;
  if (as === "p") return <motion.p ref={ref as React.Ref<HTMLParagraphElement>} {...props} />;
  return <motion.div ref={ref as React.Ref<HTMLDivElement>} {...props} />;
}

/** Tracks an element's rendered width so an SVG's viewBox can match it one unit to one pixel. */
export function useWidth<T extends HTMLElement>(fallback: number) {
  // A callback ref, so measuring starts whenever the element mounts (often after data has loaded).
  const [el, setEl] = useState<T | null>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width);
      if (w > 0) setWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, width] as const;
}

/** Rough advance width of a label, for reserving gutters without measuring the DOM. */
export const textWidth = (s: string, px: number, kind: "serif" | "mono" | "sans" = "serif") => s.length * px * (kind === "mono" ? 0.62 : kind === "sans" ? 0.56 : 0.56);

/** A figure that counts up from zero the first time it is seen. */
export function CountUp({ value, className }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "0px 0px -10% 0px" });
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (!inView || reduce) return;
    const controls = animate(0, value, { duration: 1.1, ease: EASE, onUpdate: (v) => setShown(Math.round(v)) });
    return () => controls.stop();
  }, [inView, reduce, value]);

  return (
    <span ref={ref} className={clsx("tabular-nums", className)}>
      <span className="sr-only">{value}</span>
      <span aria-hidden="true">{reduce ? value : shown}</span>
    </span>
  );
}

/** Superscript reference to a source note at the end of the chapter. */
export function Fn({ ch, n }: { ch: string; n: number }) {
  return (
    <sup className="ml-[1px] align-super text-[0.5em] leading-none [font-family:var(--b-font-sans)]">
      <a
        href={`#fn-${ch}-${n}`}
        aria-label={`Source ${n}`}
        className={clsx("px-[1px] font-semibold text-[color:var(--b-oxblood)] no-underline hover:underline", FOCUS)}
      >
        {n}
      </a>
    </sup>
  );
}

export type Source = { label: string; detail?: ReactNode; queryIds?: string[]; noQueryNote?: string };

/** Footnote-style sources, listed at the foot of each chapter. */
export function Sources({ ch, items }: { ch: string; items: Source[] }) {
  if (!items.length) return null;
  return (
    <footer className="mt-12 border-t border-[color:var(--b-rule)] pt-4" aria-label="Sources for this chapter">
      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--b-muted)]">Sources</p>
      <ol className="mt-3 grid gap-x-10 gap-y-3 text-[13px] leading-[1.5] text-[color:var(--b-body)] md:grid-cols-2">
        {items.map((s, i) => (
          <li key={i} id={`fn-${ch}-${i + 1}`} className="flex scroll-mt-28 gap-3 target:bg-[color:var(--b-highlight)]">
            <span className="w-4 shrink-0 text-right font-semibold tabular-nums text-[color:var(--b-oxblood)]">{i + 1}</span>
            <span className="min-w-0">
              <span className="text-[color:var(--b-ink)]">{s.label}</span>
              {s.detail ? <span className="block text-[color:var(--b-muted)]">{s.detail}</span> : null}
              {s.queryIds?.length ? (
                <span className="mt-0.5 block break-all">
                  {s.queryIds.map((q) => (
                    <span key={q} className={clsx(MONO, "mr-3 inline-block text-[11.5px] text-[color:var(--b-teal)]")}>
                      query {q}
                    </span>
                  ))}
                </span>
              ) : (
                <span className="mt-0.5 block text-[12px] italic text-[color:var(--b-muted)]">{s.noQueryNote ?? "No Snowflake query ID was returned for this read."}</span>
              )}
            </span>
          </li>
        ))}
      </ol>
    </footer>
  );
}

/** One chapter of the briefing: number, kicker, headline, body, sources. */
export function Chapter({
  id,
  num,
  kicker,
  title,
  children,
  sources,
  appendix = false,
}: {
  id: string;
  num: string;
  kicker: string;
  title: ReactNode;
  children: ReactNode;
  sources?: Source[];
  appendix?: boolean;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} data-chapter={id} className="scroll-mt-24 border-t border-[color:var(--b-rule-strong)] pb-20 pt-10 first:border-t-0 lg:scroll-mt-10">
      <Reveal>
        <p className="flex items-baseline gap-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-[color:var(--b-muted)]">
          <span className={clsx(SERIF, "text-[15px] font-normal italic normal-case tracking-normal text-[color:var(--b-oxblood)]")}>
            {appendix ? "Appendix" : `Chapter ${num}`}
          </span>
          <span aria-hidden="true" className="h-px w-8 bg-[color:var(--b-rule-strong)]" />
          {kicker}
        </p>
        <h2 id={`${id}-title`} className={clsx(SERIF, "mt-3 max-w-[22ch] text-[34px] font-medium leading-[1.06] tracking-[-0.015em] text-[color:var(--b-ink)] md:text-[46px]")}>
          {title}
        </h2>
      </Reveal>
      <div className="mt-8">{children}</div>
      {sources ? <Sources ch={id} items={sources} /> : null}
    </section>
  );
}

/** Provenance stamp: honest about where a number came from. */
export function Stamp({ p, className }: { p?: Provenance | null; className?: string }) {
  const live = p?.source === "snowflake";
  return (
    <span className={clsx("inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em]", className)}>
      <span
        aria-hidden="true"
        className="inline-block size-[7px] rounded-full"
        style={{ background: live ? "var(--b-teal)" : p ? "var(--b-gold)" : "var(--b-rule-strong)" }}
      />
      <span style={{ color: live ? "var(--b-teal)" : "var(--b-muted)" }}>{sourceLabel(p)}</span>
      {p?.generated_at ? <span className="font-normal normal-case tracking-normal text-[color:var(--b-muted)]">· {fmtStamp(p.generated_at)}</span> : null}
    </span>
  );
}

/** Loading placeholder set as faint typeset lines, so the page keeps its rhythm. */
export function Pending({ label, lines = 3 }: { label: string; lines?: number }) {
  const reduce = useReducedMotion();
  return (
    <div role="status" aria-live="polite" className="max-w-[60ch]">
      <span className="sr-only">{label}</span>
      <p className={clsx(SERIF, "text-[15px] italic text-[color:var(--b-muted)]")} aria-hidden="true">
        {label}
      </p>
      {Array.from({ length: lines }, (_, i) => (
        <motion.div
          key={i}
          aria-hidden="true"
          className="mt-3 h-[10px] rounded-full bg-[color:var(--b-paper-2)]"
          style={{ width: `${92 - i * 17}%` }}
          animate={reduce ? undefined : { opacity: [0.5, 1, 0.5] }}
          transition={{ duration: 1.6, repeat: Infinity, delay: i * 0.15 }}
        />
      ))}
    </div>
  );
}

/** Errors read as an editor's note rather than a crash. */
export function Unavailable({ what, error }: { what: string; error?: string }) {
  return (
    <div role="alert" className="max-w-[60ch] border-l-2 border-[color:var(--b-oxblood)] bg-[color:var(--b-oxblood-soft)] px-5 py-4">
      <p className={clsx(SERIF, "text-[17px] italic text-[color:var(--b-ink)]")}>Editor&rsquo;s note: {what} could not be retrieved for this edition.</p>
      {error ? <p className="mt-1 text-[13px] text-[color:var(--b-body)]">{error}</p> : null}
    </div>
  );
}

export function Kicker({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={clsx("text-[11px] font-semibold uppercase tracking-[0.16em] text-[color:var(--b-muted)]", className)}>{children}</p>;
}
