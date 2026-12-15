"use client";

import clsx from "clsx";
import { useReducedMotion, type Transition } from "motion/react";
import type { KeyboardEvent, ReactNode } from "react";

import { ApiError } from "@/lib/api/client";
import type { Provenance } from "@/lib/api/types";

import { formatTime } from "./data";

/* ── Signature ─────────────────────────────────────────────────────────── */

export const GRADIENT = "linear-gradient(100deg, var(--c-indigo) 0%, var(--c-magenta) 55%, var(--c-amber) 100%)";
export const GRADIENT_SOFT =
  "linear-gradient(100deg, color-mix(in oklab, var(--c-indigo) 14%, transparent), color-mix(in oklab, var(--c-magenta) 12%, transparent) 55%, color-mix(in oklab, var(--c-amber) 14%, transparent))";

/* Text-safe (AA on white) variants of the accent colours: mixed towards ink. */
export const INK_RED = "color-mix(in oklab, var(--c-red) 78%, var(--c-ink))";
export const INK_GREEN = "color-mix(in oklab, var(--c-green) 70%, var(--c-ink))";
export const INK_AMBER = "color-mix(in oklab, var(--c-amber) 45%, var(--c-ink))";
export const INK_MAGENTA = "color-mix(in oklab, var(--c-magenta) 75%, var(--c-ink))";

export const TILE_SHADOW =
  "0 1px 0 color-mix(in oklab, var(--c-surface) 80%, transparent) inset, 0 1px 2px var(--c-shadow), 0 8px 24px -12px var(--c-shadow-strong)";
export const LIFT_SHADOW = "0 2px 6px var(--c-shadow), 0 32px 64px -24px var(--c-shadow-strong)";

export function severityColor(sev: string | null | undefined): string {
  switch ((sev ?? "").toUpperCase()) {
    case "CRITICAL":
      return "var(--c-red)";
    case "HIGH":
      return "var(--c-amber)";
    case "MEDIUM":
      return "var(--c-magenta)";
    case "LOW":
      return "var(--c-indigo)";
    default:
      return "var(--c-faint)";
  }
}

export function classColor(cls: string): string {
  switch (cls) {
    case "Department":
      return "var(--c-indigo)";
    case "Application":
      return "var(--c-ink)";
    case "CloudResource":
      return "var(--c-green)";
    case "Incident":
      return "var(--c-red)";
    default:
      return "var(--c-faint)";
  }
}

/* ── Motion ────────────────────────────────────────────────────────────── */

export function useCanvasMotion() {
  const reduce = Boolean(useReducedMotion());
  const spring: Transition = reduce ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 34, mass: 0.9 };
  const soft: Transition = reduce ? { duration: 0 } : { type: "spring", stiffness: 260, damping: 30 };
  return { reduce, spring, soft };
}

/* ── Focus management ──────────────────────────────────────────────────── */

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/** Keeps Tab / Shift+Tab inside the container (dialog focus trap). */
export function trapTab(e: KeyboardEvent<HTMLElement>, container: HTMLElement | null) {
  if (e.key !== "Tab" || !container) return;
  const items = [...container.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
  if (items.length === 0) {
    e.preventDefault();
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  if (e.shiftKey && (document.activeElement === first || !container.contains(document.activeElement))) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

export const FOCUS_RING =
  "outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--c-indigo)] focus-visible:ring-offset-2 focus-visible:ring-offset-[color:var(--c-bg)]";

/* ── Small pieces ──────────────────────────────────────────────────────── */

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={clsx("text-[11px] font-semibold uppercase tracking-[0.14em] text-[color:var(--c-muted)]", className)}>{children}</p>;
}

export function Mono({ children, className, title }: { children: ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={clsx("font-[family-name:var(--cv-font-mono)] text-[12px] tabular-nums", className)}>
      {children}
    </span>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-[20px] min-w-[20px] items-center justify-center rounded-[6px] border border-[color:var(--c-line)] bg-[var(--c-surface)] px-1.5 font-[family-name:var(--cv-font-mono)] text-[11px] text-[color:var(--c-muted)] shadow-[0_1px_0_var(--c-line)]">
      {children}
    </kbd>
  );
}

export function SourceChip({ provenance, compact = false }: { provenance?: Provenance; compact?: boolean }) {
  if (!provenance) return null;
  const live = provenance.source === "snowflake";
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium"
      style={{
        borderColor: live ? "color-mix(in oklab, var(--c-green) 35%, var(--c-line))" : "color-mix(in oklab, var(--c-amber) 45%, var(--c-line))",
        background: live ? "color-mix(in oklab, var(--c-green) 8%, var(--c-surface))" : "color-mix(in oklab, var(--c-amber) 12%, var(--c-surface))",
        color: live ? INK_GREEN : INK_AMBER,
      }}
    >
      <span aria-hidden className="relative flex size-1.5">
        {live && <span className="absolute inline-flex size-full animate-ping rounded-full opacity-60 motion-reduce:animate-none" style={{ background: "var(--c-green)" }} />}
        <span className="relative inline-flex size-1.5 rounded-full" style={{ background: live ? "var(--c-green)" : "var(--c-amber)" }} />
      </span>
      {live ? "Live · Snowflake" : "Fixture data"}
      {!compact && <span className="text-[color:var(--c-muted)]">· {formatTime(provenance.generated_at)}</span>}
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={clsx("block animate-pulse rounded-[8px] bg-[var(--c-surface-2)] motion-reduce:animate-none", className)} />;
}

export function LoadingBlock({ label = "Loading live data" }: { label?: string }) {
  return (
    <div role="status" className="flex flex-col gap-2">
      <span className="sr-only">{label}…</span>
      <Skeleton className="h-8 w-2/3" />
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-4/5" />
    </div>
  );
}

export function errorText(err: unknown): string {
  if (err instanceof ApiError) return `${err.message}${err.code ? ` (${err.code})` : ""}`;
  if (err instanceof Error) return err.message;
  return "Unexpected error.";
}

export function ErrorNote({ error, title = "Couldn't load this data", onRetry }: { error: unknown; title?: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="rounded-[12px] border px-3 py-2.5 text-[13px]"
      style={{ borderColor: "color-mix(in oklab, var(--c-red) 30%, var(--c-line))", background: "color-mix(in oklab, var(--c-red) 6%, var(--c-surface))" }}
    >
      <p className="font-semibold" style={{ color: INK_RED }}>
        {title}
      </p>
      <p className="mt-0.5 text-[color:var(--c-body)]">{errorText(error)}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className={clsx("mt-2 rounded-full border border-[color:var(--c-line-strong)] bg-[var(--c-surface)] px-3 py-1 text-[12px] font-medium text-[color:var(--c-ink)]", FOCUS_RING)}>
          Retry
        </button>
      )}
    </div>
  );
}

export function SeverityPill({ severity }: { severity: string | null | undefined }) {
  const c = severityColor(severity);
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[color:var(--c-ink)]"
      style={{ background: `color-mix(in oklab, ${c} 16%, var(--c-surface))`, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${c} 35%, transparent)` }}
    >
      <span aria-hidden className="size-1.5 rounded-full" style={{ background: c }} />
      {severity ?? "Unknown"}
    </span>
  );
}

export function GradientText({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={className} style={{ backgroundImage: GRADIENT, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>
      {children}
    </span>
  );
}
