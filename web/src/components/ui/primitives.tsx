"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { useExperience } from "@/lib/experience";
import { pageFor } from "@/lib/nav";

import { cx } from "./cx";

/**
 * Page header: answers "Where am I?" (breadcrumbs), "What am I looking at?" (title and
 * description) and "Why does it matter?" (the why line, Guided mode). Defaults come from the
 * navigation model in lib/nav.ts; props override them.
 */
export function PageHeader({ eyebrow, title, description, actions, why, crumbs }: {
  eyebrow?: string;
  title?: string;
  description?: ReactNode;
  actions?: ReactNode;
  why?: ReactNode;
  crumbs?: { label: string; href?: string }[];
}) {
  const pathname = usePathname() ?? "/";
  const page = pageFor(pathname);
  const { expert } = useExperience();
  const heading = title ?? (expert ? page?.expertTitle ?? page?.title : page?.title) ?? "";
  const trail =
    crumbs ??
    (page?.area
      ? [
          ...(page.area.id === "overview" ? [] : [{ label: page.area.label, href: page.area.pages[0].href }]),
          ...(page.area.pages[0].href === page.href && page.area.id !== "overview" ? [] : [{ label: page.label }]),
        ]
      : page
        ? [{ label: page.label }]
        : []);
  const whyText = why ?? page?.why;
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 pb-6">
      <div className="min-w-0 max-w-3xl">
        <nav aria-label="Breadcrumb" className="mb-2">
          <ol className="flex flex-wrap items-center gap-1 text-[12px] text-muted">
            <li>
              <Link href="/" className="rounded hover:text-ink">
                Revora
              </Link>
            </li>
            {trail.map((c, i) => (
              <li key={`${c.label}-${i}`} className="flex items-center gap-1">
                <ChevronRight size={12} aria-hidden className="text-faint" />
                {c.href && i < trail.length - 1 ? (
                  <Link href={c.href} className="rounded hover:text-ink">
                    {c.label}
                  </Link>
                ) : (
                  <span aria-current={i === trail.length - 1 ? "page" : undefined} className={i === trail.length - 1 ? "text-body" : undefined}>
                    {c.label}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </nav>
        {eyebrow && <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{eyebrow}</p>}
        <h1 className="font-display text-[26px] font-semibold leading-[1.15] tracking-[-0.025em] text-ink sm:text-[30px]">{heading}</h1>
        {(description ?? page?.description) && <p className="mt-2 text-[14.5px] leading-relaxed text-body">{description ?? page?.description}</p>}
        {whyText && !expert && <WhyLine>{whyText}</WhyLine>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** "Why it matters", kept to two lines; a toggle appears only when the text is actually cut off. */
function WhyLine({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLParagraphElement>(null);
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
    <div className="mt-1.5">
      <p ref={ref} className={cx("text-[13px] leading-relaxed text-muted", !open && "line-clamp-2")}>
        <span className="font-medium text-ink">Why it matters: </span>
        {children}
      </p>
      {(clipped || open) && (
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="mt-0.5 rounded text-[12.5px] font-medium text-accent hover:underline">
          {open ? "Show less" : "Learn more"}
        </button>
      )}
    </div>
  );
}

/** Page body width and padding shared by every route. */
export function PageContainer({ children, className, wide }: { children: ReactNode; className?: string; wide?: boolean }) {
  return <div className={cx("mx-auto w-full px-4 pb-16 pt-6 sm:px-6 lg:px-8 lg:pt-8", wide ? "max-w-[1600px]" : "max-w-[1320px]", className)}>{children}</div>;
}

export function Panel({ title, meta, children, className, bodyClassName }: {
  title?: ReactNode;
  meta?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cx("min-w-0 overflow-hidden rounded-[14px] border border-hairline bg-panel shadow-[var(--shadow-1)]", className)}>
      {(title || meta) && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-hairline px-5 py-3">
          {title && <h2 className="font-display text-[14.5px] font-semibold tracking-[-0.01em] text-ink">{title}</h2>}
          {meta && <div className="text-[12px] text-muted">{meta}</div>}
        </div>
      )}
      <div className={cx("p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

type Tone = "neutral" | "accent" | "verified" | "warning" | "danger";
const TONES: Record<Tone, string> = {
  neutral: "bg-recessed text-body border-hairline",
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
    <span title={title} className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium", TONES[tone], className)}>
      {children}
    </span>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-muted">{label}</dt>
      <dd
        className={cx(
          "tnum mt-1 font-display text-[26px] font-semibold leading-none tracking-[-0.03em]",
          tone === "danger" ? "text-danger" : tone === "verified" ? "text-verified" : "text-ink",
        )}
      >
        {value}
      </dd>
      {hint && <dd className="mt-1.5 text-[12px] leading-snug text-muted">{hint}</dd>}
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
    <div className="flex flex-col items-center justify-center gap-2 rounded-[14px] border border-dashed border-hairline-strong bg-recessed/40 px-6 py-10 text-center">
      {icon && <div className="grid size-10 place-items-center rounded-full bg-panel text-muted shadow-[var(--shadow-1)]">{icon}</div>}
      <p className="text-[14px] font-medium text-ink">{title}</p>
      {children && <div className="max-w-md text-[13px] text-muted">{children}</div>}
    </div>
  );
}

export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <code className={cx("font-mono text-[12.5px] text-ink", className)}>{children}</code>;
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
        "inline-flex h-[var(--control-h)] items-center justify-center gap-1.5 rounded-full px-4 text-[13px] font-medium transition-[background,box-shadow,filter,transform] duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50",
        variant === "primary" && "bg-cta text-on-cta shadow-[var(--shadow-1)] hover:bg-cta-hover",
        variant === "secondary" && "border border-hairline bg-panel text-ink shadow-[var(--shadow-1)] hover:border-hairline-strong hover:bg-recessed",
        variant === "ghost" && "text-body hover:bg-recessed hover:text-ink",
        className,
      )}
    >
      {children}
    </button>
  );
}
