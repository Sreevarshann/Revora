import type { ReactNode } from "react";

import { cx } from "./cx";

export function PageHeader({ eyebrow, title, description, actions }: {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-5">
      <div className="max-w-3xl">
        {eyebrow && <p className="mb-1 text-[12px] font-medium uppercase tracking-[0.08em] text-muted">{eyebrow}</p>}
        <h1 className="font-display text-[28px] font-semibold leading-tight tracking-[-0.02em] text-ink">{title}</h1>
        {description && <p className="mt-2 text-[14px] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Panel({ title, meta, children, className, bodyClassName }: {
  title?: ReactNode;
  meta?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cx("rounded-[10px] border border-hairline bg-panel shadow-[var(--shadow-1)]", className)}>
      {(title || meta) && (
        <div className="flex items-center justify-between gap-3 border-b border-hairline px-4 py-2.5">
          {title && <h2 className="text-[13px] font-semibold text-ink">{title}</h2>}
          {meta && <div className="text-[12px] text-muted">{meta}</div>}
        </div>
      )}
      <div className={cx("p-4", bodyClassName)}>{children}</div>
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
    <span title={title}
      className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11.5px] font-medium", TONES[tone], className)}>
      {children}
    </span>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-muted">{label}</dt>
      <dd className={cx("tnum mt-0.5 font-display text-[28px] font-semibold leading-none tracking-[-0.02em]",
        tone === "danger" ? "text-danger" : tone === "verified" ? "text-verified" : "text-ink")}>{value}</dd>
      {hint && <dd className="mt-1 text-[12px] text-muted">{hint}</dd>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("rv-skeleton h-4", className)} />;
}

export function LoadingBlock({ label = "Loading", rows = 3 }: { label?: string; rows?: number }) {
  return (
    <div role="status" aria-live="polite" className="space-y-2">
      <span className="sr-only">{label}…</span>
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className={i % 2 ? "w-2/3" : "w-full"} />)}
    </div>
  );
}

export function EmptyState({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-[10px] border border-dashed border-hairline px-6 py-10 text-center">
      {icon && <div className="text-faint">{icon}</div>}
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
    <button type={type} onClick={onClick} disabled={disabled} aria-label={ariaLabel} aria-pressed={ariaPressed}
      className={cx(
        "inline-flex h-8 items-center gap-1.5 rounded-[6px] px-3 text-[13px] font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50",
        variant === "primary" && "bg-accent text-on-accent hover:brightness-110",
        variant === "secondary" && "border border-hairline bg-panel text-ink hover:bg-recessed",
        variant === "ghost" && "text-body hover:bg-recessed",
        className,
      )}>
      {children}
    </button>
  );
}
