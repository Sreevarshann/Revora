"use client";

import clsx from "clsx";
import {
  ChevronLeft,
  ChevronRight,
  Command,
  CornerDownLeft,
  Search,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import type { NodeOut, Provenance } from "@/lib/api/types";

import {
  CHAPTERS,
  provenanceLabel,
  shortTime,
  toneOf,
  type ChapterId,
} from "./model";

export function Glass({
  className,
  strong,
  children,
  as: Tag = "section",
  ...rest
}: {
  className?: string;
  strong?: boolean;
  children: ReactNode;
  as?: "section" | "aside" | "div" | "nav";
  "aria-label"?: string;
  "aria-labelledby"?: string;
  /** marks an overlay the camera must keep the graph clear of */
  "data-o-panel"?: string;
}) {
  return (
    <Tag
      {...rest}
      className={clsx(
        "rounded-[18px] border border-[color:var(--o-line)] backdrop-blur-xl backdrop-saturate-150",
        strong ? "bg-[var(--o-glass-strong)]" : "bg-[var(--o-glass)]",
        className,
      )}
      style={{
        boxShadow:
          "0 1px 0 0 color-mix(in oklab, var(--o-ink) 6%, transparent) inset, 0 24px 60px -24px color-mix(in oklab, var(--o-bg) 90%, transparent)",
      }}
    >
      {children}
    </Tag>
  );
}

export const Kicker = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) => (
  <p
    className={clsx(
      "text-[10.5px] font-medium uppercase tracking-[0.2em] text-[color:var(--o-muted)]",
      className,
    )}
  >
    {children}
  </p>
);

export const Mono = ({
  children,
  className,
  title,
}: {
  children: ReactNode;
  className?: string;
  title?: string;
}) => (
  <span
    title={title}
    className={clsx(
      "font-(family-name:--font-o-mono) text-[11px] tracking-[0.01em]",
      className,
    )}
  >
    {children}
  </span>
);

/** Honest source marker: live Snowflake vs fixture, plus every Snowflake query ID the response reported. */
export function ProvenanceMark({
  provenance,
  extraIds = [],
  compact,
}: {
  provenance?: Provenance;
  extraIds?: string[];
  compact?: boolean;
}) {
  const { live, text } = provenanceLabel(provenance);
  const ids = [...new Set([...(provenance?.query_ids ?? []), ...extraIds])];
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-medium uppercase tracking-[0.14em]"
          style={{
            color: live ? "var(--o-mint)" : "var(--o-amber)",
            borderColor: live
              ? "color-mix(in oklab, var(--o-mint) 35%, transparent)"
              : "color-mix(in oklab, var(--o-amber) 40%, transparent)",
            background: live
              ? "color-mix(in oklab, var(--o-mint) 9%, transparent)"
              : "color-mix(in oklab, var(--o-amber) 9%, transparent)",
          }}
        >
          <span
            className="size-1.5 rounded-full"
            style={{
              background: "currentColor",
              boxShadow: "0 0 8px currentColor",
            }}
            aria-hidden="true"
          />
          {text}
        </span>
        {provenance?.generated_at && (
          <Mono className="text-[color:var(--o-faint)]">
            read {shortTime(provenance.generated_at)}
          </Mono>
        )}
      </div>
      {!compact && ids.length > 0 && (
        <ul className="flex flex-col gap-0.5" aria-label="Snowflake query IDs">
          {ids.map((q) => (
            <li key={q} className="flex items-center gap-2">
              <span className="text-[10px] uppercase tracking-[0.14em] text-[color:var(--o-faint)]">
                query
              </span>
              <Mono className="break-all text-[color:var(--o-muted)]">{q}</Mono>
            </li>
          ))}
        </ul>
      )}
      {!compact && live && ids.length === 0 && (
        <span className="text-[11px] text-[color:var(--o-faint)]">
          No query ID reported for this read.
        </span>
      )}
    </div>
  );
}

const AREAS = [
  { label: "Intelligence", href: "/intelligence" },
  { label: "Ontology", href: "/explorer" },
  { label: "Semantic models", href: "/studio" },
  { label: "Governance", href: "/semantic-views" },
];

/** Floating orbit bar: Overview stays here (the storyline), the other areas open the existing product routes. */
export function OrbitBar({
  onOverview,
  onCommand,
}: {
  onOverview: () => void;
  onCommand: () => void;
}) {
  return (
    <header className="relative z-30 flex justify-center px-3 pt-3 lg:pointer-events-none lg:absolute lg:inset-x-0 lg:top-0 lg:pt-5">
      <Glass
        data-o-panel="nav"
        as="nav"
        aria-label="Product areas"
        className="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-full px-2 py-1.5"
      >
        <span className="shrink-0 pl-2 pr-3 text-[19px] italic leading-none text-[color:var(--o-ink)] font-(family-name:--font-o-display)">
          Revora
        </span>
        <span
          className="mr-1 h-4 w-px shrink-0 bg-[var(--o-line-strong)]"
          aria-hidden="true"
        />
        <button
          type="button"
          onClick={onOverview}
          aria-current="page"
          className="shrink-0 rounded-full bg-[color:color-mix(in_oklab,var(--o-cyan)_14%,transparent)] px-3 py-1.5 text-[12.5px] font-medium text-[color:var(--o-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--o-cyan)]"
        >
          Overview
        </button>
        {AREAS.map((a) => (
          <Link
            key={a.href}
            href={a.href}
            className="shrink-0 rounded-full px-3 py-1.5 text-[12.5px] text-[color:var(--o-body)] outline-none transition-colors hover:bg-[color:color-mix(in_oklab,var(--o-ink)_7%,transparent)] hover:text-[color:var(--o-ink)] focus-visible:ring-2 focus-visible:ring-[color:var(--o-cyan)]"
          >
            {a.label}
          </Link>
        ))}
        <button
          type="button"
          onClick={onCommand}
          aria-label="Open command palette (Command K)"
          aria-keyshortcuts="Meta+K Control+K"
          className="ml-1 inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[color:var(--o-line-strong)] px-2.5 py-1 text-[11.5px] text-[color:var(--o-muted)] outline-none hover:text-[color:var(--o-ink)] focus-visible:ring-2 focus-visible:ring-[color:var(--o-cyan)]"
        >
          <Search className="size-3.5" aria-hidden="true" />
          <span className="inline-flex items-center gap-0.5 font-(family-name:--font-o-mono)">
            <Command className="size-3" aria-hidden="true" />K
          </span>
        </button>
      </Glass>
    </header>
  );
}

/** Bottom rail: four guided chapters; each re-frames the camera and the drawer. */
export function Storyline({
  chapter,
  onChapter,
  notes,
}: {
  chapter: ChapterId;
  onChapter: (c: ChapterId) => void;
  notes: Partial<Record<ChapterId, string>>;
}) {
  const idx = CHAPTERS.findIndex((c) => c.id === chapter);
  const go = (d: number) =>
    onChapter(CHAPTERS[(idx + d + CHAPTERS.length) % CHAPTERS.length].id);
  return (
    <Glass
      as="nav"
      aria-label="Storyline chapters"
      className="flex items-stretch gap-1 p-1.5"
    >
      <button
        type="button"
        onClick={() => go(-1)}
        aria-label="Previous chapter"
        className="hidden shrink-0 items-center rounded-[12px] px-2 text-[color:var(--o-muted)] outline-none hover:text-[color:var(--o-ink)] focus-visible:ring-2 focus-visible:ring-[color:var(--o-cyan)] sm:flex"
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
      </button>
      <ol
        className="grid flex-1 grid-cols-2 gap-1 lg:grid-cols-4"
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") go(1);
          if (e.key === "ArrowLeft") go(-1);
        }}
      >
        {CHAPTERS.map((c) => {
          const active = c.id === chapter;
          return (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onChapter(c.id)}
                aria-current={active ? "step" : undefined}
                className={clsx(
                  "relative h-full w-full overflow-hidden rounded-[12px] px-3 py-2.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[color:var(--o-cyan)]",
                  active
                    ? "bg-[color:color-mix(in_oklab,var(--o-ink)_8%,transparent)]"
                    : "hover:bg-[color:color-mix(in_oklab,var(--o-ink)_4%,transparent)]",
                )}
              >
                <span className="flex items-baseline gap-2">
                  <Mono
                    className={
                      active
                        ? "text-[color:var(--o-cyan)]"
                        : "text-[color:var(--o-faint)]"
                    }
                  >
                    {c.index}
                  </Mono>
                  <span
                    className={clsx(
                      "text-[13.5px] font-medium",
                      active
                        ? "text-[color:var(--o-ink)]"
                        : "text-[color:var(--o-body)]",
                    )}
                  >
                    {c.title}
                  </span>
                </span>
                <span className="mt-0.5 block truncate text-[11.5px] text-[color:var(--o-muted)]">
                  {notes[c.id] ?? c.kicker}
                </span>
                {active && (
                  <motion.span
                    layoutId="o-chapter-bar"
                    className="absolute inset-x-3 bottom-0 h-px"
                    style={{
                      background:
                        "linear-gradient(90deg, transparent, var(--o-cyan), transparent)",
                    }}
                    aria-hidden="true"
                  />
                )}
              </button>
            </li>
          );
        })}
      </ol>
      <button
        type="button"
        onClick={() => go(1)}
        aria-label="Next chapter"
        className="hidden shrink-0 items-center rounded-[12px] px-2 text-[color:var(--o-muted)] outline-none hover:text-[color:var(--o-ink)] focus-visible:ring-2 focus-visible:ring-[color:var(--o-cyan)] sm:flex"
      >
        <ChevronRight className="size-4" aria-hidden="true" />
      </button>
    </Glass>
  );
}

type Cmd = {
  key: string;
  group: string;
  label: string;
  hint?: string;
  color?: string;
  run: () => void;
};

/** ⌘K: jump to a chapter, an entity in the live graph, or a product area. */
export function CommandPalette({
  open,
  onClose,
  nodes,
  onChapter,
  onSelect,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  nodes: NodeOut[];
  onChapter: (c: ChapterId) => void;
  onSelect: (id: string) => void;
  onNavigate: (href: string) => void;
}) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const all = useMemo<Cmd[]>(
    () => [
      ...CHAPTERS.map((c) => ({
        key: `ch:${c.id}`,
        group: "Storyline",
        label: `${c.index} · ${c.title}`,
        hint: c.kicker,
        run: () => onChapter(c.id),
      })),
      ...nodes.map((n) => ({
        key: n.id,
        group: "Entities",
        label: n.label,
        hint: `${toneOf(n.class_name).label} · ${n.entity_id}`,
        color: toneOf(n.class_name).color,
        run: () => onSelect(n.id),
      })),
      ...AREAS.map((a) => ({
        key: a.href,
        group: "Go to",
        label: a.label,
        hint: a.href,
        run: () => onNavigate(a.href),
      })),
    ],
    [nodes, onChapter, onSelect, onNavigate],
  );
  const items = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t
      ? all.filter((c) =>
          `${c.label} ${c.hint ?? ""} ${c.key}`.toLowerCase().includes(t),
        )
      : all;
  }, [all, q]);

  useEffect(() => {
    if (open) requestAnimationFrame(() => input.current?.focus());
  }, [open]);

  const pick = (c: Cmd | undefined) => {
    if (!c) return;
    c.run();
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-start justify-center bg-[color:color-mix(in_oklab,var(--o-bg)_60%,transparent)] px-3 pt-[12vh]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            initial={{ y: -8, scale: 0.98 }}
            animate={{ y: 0, scale: 1 }}
            exit={{ y: -8, scale: 0.98 }}
            className="w-full max-w-[560px]"
          >
            <Glass strong as="div" className="overflow-hidden">
              <div className="flex items-center gap-2 border-b border-[color:var(--o-line)] px-4 py-3">
                <Search
                  className="size-4 text-[color:var(--o-muted)]"
                  aria-hidden="true"
                />
                <input
                  ref={input}
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setActive(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") onClose();
                    if (e.key === "ArrowDown") {
                      e.preventDefault();
                      setActive((a) => Math.min(items.length - 1, a + 1));
                    }
                    if (e.key === "ArrowUp") {
                      e.preventDefault();
                      setActive((a) => Math.max(0, a - 1));
                    }
                    if (e.key === "Enter") pick(items[active]);
                  }}
                  placeholder="Jump to a chapter, entity or area…"
                  aria-label="Search chapters, entities and areas"
                  aria-controls="o-cmd-list"
                  aria-activedescendant={
                    items[active] ? `o-cmd-${active}` : undefined
                  }
                  role="combobox"
                  aria-expanded="true"
                  className="flex-1 bg-transparent text-[14px] text-[color:var(--o-ink)] outline-none placeholder:text-[color:var(--o-faint)]"
                />
                <Mono className="rounded border border-[color:var(--o-line-strong)] px-1.5 text-[color:var(--o-faint)]">
                  esc
                </Mono>
              </div>
              <ul
                id="o-cmd-list"
                role="listbox"
                aria-label="Results"
                className="max-h-[52vh] overflow-y-auto p-1.5"
              >
                {items.length === 0 && (
                  <li className="px-3 py-6 text-center text-[13px] text-[color:var(--o-muted)]">
                    Nothing in the live graph matches “{q}”.
                  </li>
                )}
                {items.map((c, i) => (
                  <li
                    key={c.key}
                    id={`o-cmd-${i}`}
                    role="option"
                    aria-selected={i === active}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => pick(c)}
                    className={clsx(
                      "flex cursor-pointer items-center gap-3 rounded-[10px] px-3 py-2",
                      i === active &&
                        "bg-[color:color-mix(in_oklab,var(--o-cyan)_12%,transparent)]",
                    )}
                  >
                    <span className="w-[74px] shrink-0 text-[10px] uppercase tracking-[0.16em] text-[color:var(--o-faint)]">
                      {c.group}
                    </span>
                    {c.color && (
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{
                          background: c.color,
                          boxShadow: `0 0 8px ${c.color}`,
                        }}
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate text-[13.5px] text-[color:var(--o-ink)]">
                      {c.label}
                    </span>
                    <Mono className="ml-auto truncate text-[color:var(--o-muted)]">
                      {c.hint}
                    </Mono>
                    {i === active && (
                      <CornerDownLeft
                        className="size-3.5 shrink-0 text-[color:var(--o-muted)]"
                        aria-hidden="true"
                      />
                    )}
                  </li>
                ))}
              </ul>
            </Glass>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
