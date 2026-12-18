"use client";

import { Info } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { useExperience } from "@/lib/experience";
import { pageFor } from "@/lib/nav";

import { cx } from "./cx";

/**
 * Page header: one title, at most one sentence, and the page's primary actions. Where you are
 * lives in the toolbar breadcrumb; why the page matters is one click away in "About this view",
 * never on screen by default. Defaults come from lib/nav.ts; props override them.
 */
export function PageHeader({ eyebrow, title, description, actions, why, compact }: {
  eyebrow?: string;
  title?: string;
  description?: ReactNode;
  actions?: ReactNode;
  why?: ReactNode;
  /** Kept for call sites that passed breadcrumbs; the toolbar now owns them. */
  crumbs?: { label: string; href?: string }[];
  /** Smaller title for canvas-first workspaces (the map, the impact view). */
  compact?: boolean;
}) {
  const pathname = usePathname() ?? "/";
  const page = pageFor(pathname);
  const { expert } = useExperience();
  const heading = title ?? (expert ? page?.expertTitle ?? page?.title : page?.title) ?? "";
  const whyText = why ?? page?.why;
  const desc = description ?? page?.description;
  return (
    <header className={cx("flex flex-wrap items-end justify-between gap-x-8 gap-y-4", compact ? "pb-5" : "pb-8")}>
      <div className="min-w-0 max-w-[720px]">
        {eyebrow && <p className="mb-2 text-[13px] font-medium text-muted">{eyebrow}</p>}
        <h1 className={cx("font-display font-semibold tracking-[-0.032em] text-ink text-balance", compact ? "text-[26px] leading-[1.15] sm:text-[30px]" : "text-[30px] leading-[1.1] sm:text-[38px]")}>{heading}</h1>
        {(desc || whyText) && (
          <div className="mt-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            {desc && <p className="text-[16px] leading-relaxed text-muted">{desc}</p>}
            {whyText && <AboutView>{whyText}</AboutView>}
          </div>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** "About this view": the page's reason to exist, on request, in a small popover. */
export function AboutView({ children, label = "About this view" }: { children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <span ref={ref} className="relative inline-block">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1 rounded-[6px] text-[14px] font-medium text-accent hover:underline"
      >
        <Info size={14} aria-hidden />
        {label}
      </button>
      {open && (
        <span
          id={id}
          role="note"
          className="rv-pop absolute left-0 top-[calc(100%+8px)] z-[45] block w-[min(360px,calc(100vw-32px))] rounded-[12px] border border-hairline bg-panel p-4 text-[14px] leading-relaxed text-body shadow-[var(--shadow-3)]"
        >
          {children}
        </span>
      )}
    </span>
  );
}

/** Page body width and padding shared by every route. */
export function PageContainer({ children, className, wide }: { children: ReactNode; className?: string; wide?: boolean }) {
  return <div className={cx("mx-auto w-full px-4 pb-20 pt-8 sm:px-8 lg:px-10 lg:pt-12", wide ? "max-w-[1680px]" : "max-w-[1240px]", className)}>{children}</div>;
}

export function Panel({ title, meta, children, className, bodyClassName }: {
  title?: ReactNode;
  meta?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cx("min-w-0 overflow-hidden rounded-[16px] border border-hairline bg-panel", className)}>
      {(title || meta) && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-6 pt-5">
          {title && <h2 className="font-display text-[17px] font-semibold tracking-[-0.015em] text-ink">{title}</h2>}
          {meta && <div className="text-[13.5px] text-muted">{meta}</div>}
        </div>
      )}
      <div className={cx("px-6 pb-6 pt-4", !title && !meta && "pt-6", bodyClassName)}>{children}</div>
    </section>
  );
}

type Tone = "neutral" | "accent" | "verified" | "warning" | "danger";
const TONES: Record<Tone, string> = {
  neutral: "bg-recessed text-body border-transparent",
  accent: "bg-accent-soft text-accent border-transparent",
  verified: "bg-verified-soft text-verified border-transparent",
  warning: "bg-warning-soft text-warning border-transparent",
  danger: "bg-danger-soft text-danger border-transparent",
};

export function Chip({ tone = "neutral", children, className, title }: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <span title={title} className={cx("inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-[6px] border px-1.5 py-px text-[12.5px] font-medium", TONES[tone], className)}>
      {children}
    </span>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13.5px] text-muted">{label}</dt>
      <dd
        className={cx(
          "tnum mt-1.5 font-display text-[30px] font-semibold leading-none tracking-[-0.035em]",
          tone === "danger" ? "text-danger" : tone === "verified" ? "text-verified" : "text-ink",
        )}
      >
        {value}
      </dd>
      {hint && <dd className="mt-1.5 text-[13px] leading-snug text-muted">{hint}</dd>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("rv-skeleton h-4", className)} />;
}

export function LoadingBlock({ label = "Loading", rows = 3 }: { label?: string; rows?: number }) {
  return (
    <div role="status" aria-live="polite" className="space-y-2.5">
      <span className="sr-only">{label}…</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className={i % 2 ? "w-2/3" : "w-full"} />
      ))}
    </div>
  );
}

export function EmptyState({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-[16px] bg-recessed/60 px-6 py-12 text-center">
      {icon && <div className="grid size-10 place-items-center rounded-full bg-panel text-muted">{icon}</div>}
      <p className="text-[15px] font-medium text-ink">{title}</p>
      {children && <div className="max-w-md text-[14px] text-muted">{children}</div>}
    </div>
  );
}

export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <code className={cx("font-mono text-[13.5px] text-ink", className)}>{children}</code>;
}

export function Button({ children, onClick, variant = "secondary", disabled, type = "button", className, ariaLabel, ariaPressed }: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "ghost";
  disabled?: boolean;
  type?: "button" | "submit";
  className?: string;
  ariaLabel?: string;
  ariaPressed?: boolean;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-pressed={ariaPressed}
      className={cx(
        "inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] px-3.5 text-[14px] font-medium transition-[background,border-color,transform] duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50",
        variant === "primary" && "bg-cta text-on-cta hover:bg-cta-hover",
        variant === "secondary" && "border border-hairline bg-panel text-ink hover:border-hairline-strong hover:bg-hover",
        variant === "ghost" && "text-body hover:bg-hover hover:text-ink",
        className,
      )}
    >
      {children}
    </button>
  );
}

/**
 * Prose kept to `lines` lines by default; a "More" toggle appears only when the text is actually
 * cut off, so short text never grows a pointless control.
 */
export function Clamp({ children, lines = 2, className }: { children: ReactNode; lines?: 2 | 3; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [clipped, setClipped] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setClipped(el.scrollHeight > el.clientHeight + 1);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [children]);
  return (
    <div className={className}>
      <div ref={ref} className={cx(!open && (lines === 2 ? "line-clamp-2" : "line-clamp-3"))}>
        {children}
      </div>
      {(clipped || open) && (
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="mt-1 rounded-[6px] text-[14px] font-medium text-accent hover:underline">
          {open ? "Less" : "More"}
        </button>
      )}
    </div>
  );
}
