"use client";

import { ArrowRight } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";

import { AREAS } from "@/lib/nav";

import { useMotionPresets } from "../ui/canvas";
import { cx } from "../ui/cx";

/** A colour on the signature gradient (indigo 0 → magenta 0.55 → amber 1), from tokens only. */
function gradAt(t: number): string {
  if (t <= 0.55) return `color-mix(in oklab, var(--indigo), var(--magenta) ${Math.round((t / 0.55) * 100)}%)`;
  return `color-mix(in oklab, var(--magenta), var(--amber) ${Math.round(((t - 0.55) / 0.45) * 100)}%)`;
}

/** The product's story: the five journey stages from lib/nav.ts as one connected sequence. */
export function JourneyStrip({ current = "overview" }: { current?: string }) {
  const { reduce } = useMotionPresets();
  const ease = [0.16, 1, 0.3, 1] as const;
  return (
    <section aria-labelledby="how-revora-works" className="relative overflow-hidden rounded-[20px] border border-hairline bg-panel px-5 py-6 shadow-[var(--shadow-2)] sm:px-7">
      <div className="max-w-2xl">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">The journey</p>
        <h2 id="how-revora-works" className="mt-1 font-display text-[19px] font-semibold tracking-[-0.02em] text-ink">How Revora works</h2>
        <p className="mt-1 text-[13.5px] leading-relaxed text-body">
          Five questions, in the order you would ask them when something goes wrong. Each stage is one area of Revora.
        </p>
      </div>

      <ol className="relative mt-6 grid gap-5 lg:grid-cols-5 lg:gap-4">
        {/* Connecting line: vertical on narrow screens, horizontal from first to last node on wide ones. */}
        <motion.span
          aria-hidden
          className="rv-grad-bg absolute left-[18px] right-[calc(20%_-_0.8rem_-_18px)] top-[17px] hidden h-[2px] rounded-full lg:block"
          style={{ originX: 0, opacity: 0.55 }}
          initial={reduce ? false : { scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={reduce ? { duration: 0 } : { duration: 1.1, delay: 0.2, ease }}
        />
        {AREAS.map((a, i) => {
          const here = a.id === current;
          const page = a.pages[0];
          return (
            <motion.li
              key={a.id}
              className="relative flex min-w-0 gap-4 lg:flex-col lg:gap-3"
              initial={reduce ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reduce ? { duration: 0 } : { duration: 0.4, delay: 0.15 + i * 0.12, ease }}
              aria-current={here ? "step" : undefined}
            >
              {i < AREAS.length - 1 && (
                <motion.span
                  aria-hidden
                  className="absolute -bottom-5 left-[17px] top-9 w-[2px] rounded-full lg:hidden"
                  style={{ background: `linear-gradient(180deg, ${gradAt(i / (AREAS.length - 1))}, ${gradAt((i + 1) / (AREAS.length - 1))})`, originY: 0, opacity: 0.55 }}
                  initial={reduce ? false : { scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={reduce ? { duration: 0 } : { duration: 0.35, delay: 0.25 + i * 0.12, ease }}
                />
              )}
              <span
                aria-hidden
                className={cx(
                  "relative z-10 grid size-9 shrink-0 place-items-center rounded-full font-display text-[13px] font-semibold",
                  here ? "rv-grad-bg text-[color:var(--on-accent)] shadow-[var(--shadow-2)]" : "border border-hairline-strong bg-panel text-ink",
                )}
              >
                {i + 1}
              </span>
              <div className="min-w-0 flex-1 lg:pr-2">
                <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                  {a.stage}
                  {here && <span className="rounded-full bg-accent-soft px-1.5 py-px text-[10px] normal-case tracking-normal text-accent">You are here</span>}
                </p>
                <p className="mt-0.5 font-display text-[15px] font-semibold leading-snug tracking-[-0.01em] text-ink">{a.question}</p>
                <p className="mt-1 text-[12.5px] leading-snug text-muted">{page.description}</p>
                {!here && (
                  <Link href={page.href} className="mt-1.5 inline-flex min-h-11 items-center gap-1 text-[12.5px] font-medium text-accent hover:underline sm:min-h-0">
                    {a.label} <span className="sr-only">: {a.question}</span>
                    <ArrowRight size={13} aria-hidden />
                  </Link>
                )}
              </div>
            </motion.li>
          );
        })}
      </ol>
    </section>
  );
}
