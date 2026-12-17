"use client";

/**
 * Canvas UI kit (docs/DESIGN_SYSTEM.md). Every page composes these, so the product reads as one
 * system: tiles, glossary terms, evidence panels, guided notes, next steps and the
 * Guided/Expert switch. Colours come only from tokens in app/globals.css.
 */
import { ArrowRight, BookOpen, ChevronDown, GraduationCap, Lightbulb, Microscope, X } from "lucide-react";
import { animate, AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ElementType, type ReactNode } from "react";

import { useExperience, type Experience } from "@/lib/experience";
import { GLOSSARY, type TermId } from "@/lib/glossary";
import { rovingKeyDown } from "@/lib/ui/roving";

import { cx } from "./cx";

/* ── Motion presets ────────────────────────────────────────────────────── */

export function useMotionPresets() {
  const reduce = Boolean(useReducedMotion());
  return {
    reduce,
    spring: reduce ? { duration: 0 } : ({ type: "spring", stiffness: 420, damping: 34, mass: 0.9 } as const),
    soft: reduce ? { duration: 0 } : ({ type: "spring", stiffness: 260, damping: 30 } as const),
    fade: reduce ? { duration: 0 } : { duration: 0.24, ease: [0.16, 1, 0.3, 1] as const },
  };
}

/** Fades and lifts children in once, staggered by `index`. Respects reduced motion. */
export function Reveal({ children, index = 0, className, as = "div" }: { children: ReactNode; index?: number; className?: string; as?: "div" | "section" | "li" }) {
  const { reduce } = useMotionPresets();
  const Comp = motion[as];
  return (
    <Comp
      className={className}
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduce ? { duration: 0 } : { duration: 0.36, delay: 0.05 * index, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </Comp>
  );
}

/* ── Tile ──────────────────────────────────────────────────────────────── */

export function Tile({
  title,
  icon,
  eyebrow,
  actions,
  children,
  className,
  bodyClassName,
  as: Tag = "section",
  id,
  labelledBy,
  accent,
}: {
  title?: ReactNode;
  icon?: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  as?: ElementType;
  id?: string;
  labelledBy?: string;
  /** Marks a featured tile with a single accent hairline along the top edge. */
  accent?: boolean;
}) {
  const auto = useId();
  const headingId = labelledBy ?? (title ? `${auto}-t` : undefined);
  return (
    <Tag
      id={id}
      aria-labelledby={headingId}
      className={cx(
        "relative flex min-w-0 flex-col overflow-hidden rounded-[14px] border border-hairline bg-panel shadow-[var(--shadow-1)]",
        className,
      )}
    >
      {accent && <span aria-hidden className="absolute inset-x-0 top-0 h-[2px] bg-accent-fill" />}
      {(title || actions || eyebrow) && (
        <header className="flex min-w-0 items-start gap-3 px-5 pt-4">
          {icon && (
            <span aria-hidden className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-[9px] bg-recessed text-ink">
              {icon}
            </span>
          )}
          <div className="min-w-0 flex-1">
            {eyebrow && <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{eyebrow}</p>}
            {title && (
              <h2 id={headingId} className="font-display text-[15px] font-semibold leading-snug tracking-[-0.01em] text-ink">
                {title}
              </h2>
            )}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
        </header>
      )}
      <div className={cx("min-w-0 flex-1 px-5 pb-5 pt-3", bodyClassName)}>{children}</div>
    </Tag>
  );
}

/* ── Glossary term ─────────────────────────────────────────────────────── */

/**
 * An inline technical word with a plain-English explanation on click or focus+Enter.
 * Guided mode leads with the plain sentence; the technical detail is one more click away.
 */
export function Term({ id, children }: { id: TermId; children?: ReactNode }) {
  const g = GLOSSARY[id];
  const { expert } = useExperience();
  const [open, setOpen] = useState(false);
  const [deep, setDeep] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const pop = useId();
  const { fade } = useMotionPresets();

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
    <span ref={ref} className="relative inline">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={pop}
        onClick={() => {
          setOpen((o) => !o);
          setDeep(expert);
        }}
        className="cursor-help rounded-[4px] font-medium text-ink underline decoration-[color:var(--accent-fill)] decoration-dotted decoration-[1.5px] underline-offset-[3px] hover:bg-accent-soft"
      >
        {children ?? g.term}
      </button>
      <AnimatePresence>
        {open && (
          <motion.span
            id={pop}
            role="dialog"
            aria-label={`What is ${g.term}?`}
            initial={{ opacity: 0, y: 4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={fade}
            className="absolute left-0 top-[calc(100%+6px)] z-[45] block w-[min(340px,calc(100vw-32px))] rounded-[16px] border border-hairline bg-panel p-4 text-left text-[13px] font-normal leading-relaxed text-body shadow-[var(--shadow-3)]"
          >
            <span className="flex items-start justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                <BookOpen size={13} aria-hidden /> {g.term}
              </span>
              <button type="button" aria-label="Close explanation" onClick={() => setOpen(false)} className="-m-1 rounded-full p-1 text-muted hover:bg-recessed hover:text-ink">
                <X size={14} aria-hidden />
              </button>
            </span>
            <span className="mt-1.5 block text-[14px] font-medium text-ink">{g.plain}</span>
            {g.example && <span className="mt-1.5 block text-muted">For example: {g.example}</span>}
            <button
              type="button"
              aria-expanded={deep}
              onClick={() => setDeep((d) => !d)}
              className="mt-2.5 inline-flex items-center gap-1 text-[12.5px] font-medium text-accent hover:underline"
            >
              <ChevronDown size={14} aria-hidden className={cx("transition-transform", deep && "rotate-180")} />
              How it works technically
            </button>
            {deep && <span className="mt-1.5 block rounded-[10px] bg-recessed p-2.5 text-[12.5px] text-body">{g.technical}</span>}
            {g.where && (
              <Link href={g.where.href} onClick={() => setOpen(false)} className="mt-2.5 inline-flex items-center gap-1 text-[12.5px] font-medium text-accent hover:underline">
                {g.where.label} <ArrowRight size={13} aria-hidden />
              </Link>
            )}
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}

/* ── Evidence panel ────────────────────────────────────────────────────── */

/**
 * Collapsible technical evidence (YAML, SQL, triples, query ids). Collapsed by default in
 * Guided mode, open by default in Expert mode; the visitor can always toggle it.
 */
export function Evidence({ title = "Show the evidence", summary, children, defaultOpen, className }: {
  title?: ReactNode;
  summary?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  className?: string;
}) {
  const { expert } = useExperience();
  const [override, setOverride] = useState<boolean | null>(null);
  const open = override ?? defaultOpen ?? expert;
  const id = useId();
  const { fade, reduce } = useMotionPresets();
  return (
    <div className={cx("rounded-[14px] border border-hairline bg-recessed/60", className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOverride(!open)}
        className="flex w-full items-center gap-2 rounded-[14px] px-3.5 py-2.5 text-left text-[13px] font-medium text-ink hover:bg-recessed"
      >
        <Microscope size={15} aria-hidden className="shrink-0 text-muted" />
        <span className="min-w-0 flex-1">{title}</span>
        {summary && <span className="hidden truncate text-[12px] font-normal text-muted sm:inline">{summary}</span>}
        <ChevronDown size={15} aria-hidden className={cx("shrink-0 text-muted transition-transform duration-200", open && "rotate-180")} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={id}
            initial={reduce ? false : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={fade}
            className="overflow-hidden"
          >
            <div className="border-t border-hairline px-3.5 py-3 text-[13px] text-body">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ── Mode-aware content ────────────────────────────────────────────────── */

export function GuidedOnly({ children }: { children: ReactNode }) {
  return useExperience().guided ? <>{children}</> : null;
}

export function ExpertOnly({ children }: { children: ReactNode }) {
  return useExperience().expert ? <>{children}</> : null;
}

/** Picks the copy for the current experience level. */
export function ByMode({ guided, expert }: { guided: ReactNode; expert: ReactNode }) {
  return <>{useExperience().expert ? expert : guided}</>;
}

/** A short contextual explanation, shown in Guided mode only. */
export function GuidedNote({ children, title, className }: { children: ReactNode; title?: ReactNode; className?: string }) {
  const { guided } = useExperience();
  if (!guided) return null;
  return (
    <div className={cx("flex gap-3 rounded-[14px] border border-transparent bg-accent-soft px-3.5 py-3 text-[13px] leading-relaxed text-body", className)}>
      <Lightbulb size={16} aria-hidden className="mt-0.5 shrink-0 text-accent" />
      <div className="min-w-0">
        {title && <p className="font-medium text-ink">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}

/* ── Next steps ────────────────────────────────────────────────────────── */

export interface NextStep {
  href: string;
  label: string;
  description?: string;
  icon?: ReactNode;
}

export function NextSteps({ steps, title = "What you can do next", className }: { steps: NextStep[]; title?: string; className?: string }) {
  if (!steps.length) return null;
  return (
    <nav aria-label={title} className={cx("min-w-0", className)}>
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{title}</p>
      <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {steps.map((s) => (
          <li key={s.href + s.label} className="min-w-0">
            <Link
              href={s.href}
              className="group flex h-full items-start gap-3 rounded-[14px] border border-hairline bg-panel px-3.5 py-3 shadow-[var(--shadow-1)] transition-[box-shadow,transform,border-color] duration-200 hover:-translate-y-px hover:border-hairline-strong hover:shadow-[var(--shadow-2)]"
            >
              {s.icon && <span aria-hidden className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-[9px] bg-accent-soft text-accent">{s.icon}</span>}
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 text-[13.5px] font-medium text-ink">
                  {s.label}
                  <ArrowRight size={14} aria-hidden className="text-muted transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-accent" />
                </span>
                {s.description && <span className="mt-0.5 block text-[12.5px] leading-snug text-muted">{s.description}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/* ── Experience switch ─────────────────────────────────────────────────── */

const MODES: { id: Experience; label: string; hint: string; icon: ReactNode }[] = [
  { id: "guided", label: "Guided", hint: "Plain-English explanations and suggested next steps", icon: <GraduationCap size={14} aria-hidden /> },
  { id: "expert", label: "Expert", hint: "Full terminology, ontology classes, YAML, SQL and query evidence", icon: <Microscope size={14} aria-hidden /> },
];

export function ExperienceSwitch({ className, compact }: { className?: string; compact?: boolean }) {
  const { mode, setMode } = useExperience();
  const { spring } = useMotionPresets();
  const group = useId();
  return (
    <div role="radiogroup" aria-label="Experience level" className={cx("relative flex items-center rounded-full border border-hairline bg-recessed p-0.5", className)}>
      {MODES.map((m) => {
        const on = mode === m.id;
        return (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            title={m.hint}
            onClick={() => setMode(m.id)}
            onKeyDown={(e) => rovingKeyDown(e, MODES.map((x) => x.id), mode, setMode, "horizontal")}
            className={cx("relative z-10 inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-medium transition-colors", on ? "text-ink" : "text-muted hover:text-ink")}
          >
            {on && (
              <motion.span layoutId={`${group}-pill`} transition={spring} aria-hidden className="absolute inset-0 -z-10 rounded-full border border-hairline bg-panel shadow-[var(--shadow-1)]" />
            )}
            {m.icon}
            <span className={cx(compact && "sr-only xl:not-sr-only")}>{m.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ── Numbers ───────────────────────────────────────────────────────────── */

/** Counts up to `value` when it first appears or changes. Static under reduced motion. */
export function AnimatedNumber({ value, className }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(0);
  const reduce = useReducedMotion();
  // Layout effect: the reset to the start value lands before paint, so there is no flash of the final value.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduce) {
      el.textContent = String(value);
      prev.current = value;
      return;
    }
    const controls = animate(prev.current, value, {
      duration: 0.7,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => {
        el.textContent = String(Math.round(v));
      },
    });
    prev.current = value;
    return () => controls.stop();
  }, [value, reduce]);
  return (
    <span ref={ref} className={cx("tnum", className)}>
      {value}
    </span>
  );
}

/* ── Segmented control ─────────────────────────────────────────────────── */

export function Segmented<T extends string>({ value, onChange, options, label, className, size = "md", variant = "track" }: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; title?: string }[];
  label: string;
  className?: string;
  size?: "sm" | "md";
  /** "track": options inside one recessed track. "pills": separate outlined pills, the chosen one solid ink. */
  variant?: "track" | "pills";
}) {
  const { spring } = useMotionPresets();
  const group = useId();
  const pills = variant === "pills";
  return (
    <div role="radiogroup" aria-label={label} className={cx(pills ? "flex items-center gap-1.5" : "inline-flex items-center rounded-full border border-hairline bg-recessed p-0.5", className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            title={o.title}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => rovingKeyDown(e, options.map((x) => x.value), value, onChange, "horizontal")}
            className={cx(
              "relative z-10 inline-flex items-center gap-1.5 rounded-full font-medium transition-colors",
              size === "sm" ? "h-7 px-2.5 text-[12px]" : "h-8 px-3 text-[13px]",
              pills
                ? on
                  ? "border border-cta bg-cta text-on-cta"
                  : "border border-hairline text-muted hover:border-hairline-strong hover:text-ink"
                : on
                  ? "text-ink"
                  : "text-muted hover:text-ink",
            )}
          >
            {on && !pills && <motion.span layoutId={`${group}-seg`} transition={spring} aria-hidden className="absolute inset-0 -z-10 rounded-full border border-hairline bg-panel shadow-[var(--shadow-1)]" />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/* ── Severity colours (shared by charts) ───────────────────────────────── */

export function severityFill(sev: string | null | undefined): string {
  switch ((sev ?? "").toUpperCase()) {
    case "CRITICAL":
      return "var(--danger-fill)";
    case "HIGH":
      return "var(--warning-fill)";
    case "MEDIUM":
      return "var(--text-muted)";
    case "LOW":
      return "var(--text-faint)";
    default:
      return "var(--hairline-strong)";
  }
}

export function severityInk(sev: string | null | undefined): string {
  switch ((sev ?? "").toUpperCase()) {
    case "CRITICAL":
      return "var(--danger)";
    case "HIGH":
      return "var(--warning)";
    case "MEDIUM":
      return "var(--text-body)";
    case "LOW":
      return "var(--text-muted)";
    default:
      return "var(--text-muted)";
  }
}
