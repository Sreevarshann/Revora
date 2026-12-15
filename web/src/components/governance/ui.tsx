"use client";

import { CircleAlert, CircleCheck, CircleDashed, TriangleAlert } from "lucide-react";
import { motion } from "motion/react";
import type { ReactNode } from "react";

import { useMotionPresets } from "../ui/canvas";
import { cx } from "../ui/cx";

import type { Verdict, VerdictTone } from "./logic";

const TONE_TEXT: Record<VerdictTone, string> = {
  ok: "text-verified",
  warn: "text-warning",
  bad: "text-danger",
  neutral: "text-muted",
};
const TONE_SOFT: Record<VerdictTone, string> = {
  ok: "bg-verified-soft",
  warn: "bg-warning-soft",
  bad: "bg-danger-soft",
  neutral: "bg-recessed",
};
const TONE_WORD: Record<VerdictTone, string> = { ok: "Passes", warn: "Warning", bad: "Problem", neutral: "Not checked" };

export function ToneIcon({ tone, size = 16, className }: { tone: VerdictTone; size?: number; className?: string }) {
  const Icon = tone === "ok" ? CircleCheck : tone === "warn" ? TriangleAlert : tone === "bad" ? CircleAlert : CircleDashed;
  return <Icon size={size} aria-hidden className={cx("shrink-0", TONE_TEXT[tone], className)} />;
}

/** A verdict line: icon, a hidden status word (colour is never the only signal) and the sentence. */
export function VerdictLine({ verdict, className, large }: { verdict: Verdict; className?: string; large?: boolean }) {
  return (
    <p className={cx("flex items-start gap-2", large ? "font-display text-[19px] font-semibold leading-snug tracking-[-0.015em] text-ink sm:text-[21px]" : "text-[13.5px] font-medium text-ink", className)}>
      <span className={cx("grid shrink-0 place-items-center rounded-full", TONE_SOFT[verdict.tone], large ? "mt-0.5 size-7" : "size-5")}>
        <ToneIcon tone={verdict.tone} size={large ? 16 : 13} />
      </span>
      <span className="min-w-0">
        <span className="sr-only">{TONE_WORD[verdict.tone]}: </span>
        {verdict.text}
      </span>
    </p>
  );
}

/** A labelled horizontal bar that grows to its value (reduced motion: static). */
export function GrowBar({ value, max, fill = "var(--accent-fill)", className, delay = 0 }: { value: number; max: number; fill?: string; className?: string; delay?: number }) {
  const { reduce } = useMotionPresets();
  const pct = max > 0 ? Math.max(value > 0 ? 2 : 0, Math.round((value / max) * 100)) : 0;
  return (
    <span aria-hidden className={cx("block h-2 overflow-hidden rounded-full bg-recessed", className)}>
      <motion.span
        className="block h-full rounded-full"
        style={{ background: fill }}
        initial={reduce ? false : { width: 0 }}
        animate={{ width: `${pct}%` }}
        transition={reduce ? { duration: 0 } : { duration: 0.8, delay, ease: [0.16, 1, 0.3, 1] }}
      />
    </span>
  );
}

/** Eyebrow-sized sub heading used inside tiles (h3, so heading order stays page h1 → tile h2 → h3). */
export function SubHeading({ children, className, id }: { children: ReactNode; className?: string; id?: string }) {
  return (
    <h3 id={id} className={cx("text-[11px] font-semibold uppercase tracking-[0.12em] text-muted", className)}>
      {children}
    </h3>
  );
}

/** A definition list row for evidence panels. */
export function EvidenceRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-muted">{label}</dt>
      <dd className="mt-0.5 min-w-0 break-all font-mono text-[12px] text-ink">{children}</dd>
    </div>
  );
}

export function CodeBlock({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <pre aria-label={label} className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-[12px] bg-panel p-3 font-mono text-[11.5px] leading-relaxed text-ink">
      {children}
    </pre>
  );
}
