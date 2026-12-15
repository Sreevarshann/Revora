"use client";

import clsx from "clsx";
import { ArrowRight, CornerDownLeft, LayoutGrid, Search } from "lucide-react";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { useEntitySearch } from "@/lib/api/hooks";

import { attr, displayName } from "./data";
import { classColor, errorText, Kbd, LIFT_SHADOW, Mono, severityColor, trapTab, useCanvasMotion } from "./ui";

export type PaletteTile = { id: string; title: string; blurb: string };

export const AREAS = [
  { href: "/intelligence", label: "Intelligence", blurb: "Impact, health and exposure insights" },
  { href: "/explorer", label: "Ontology explorer", blurb: "The full graph explorer" },
  { href: "/studio", label: "Semantic models", blurb: "Ossie model studio and proposals" },
  { href: "/semantic-views", label: "Governance · Semantic views", blurb: "Snowflake semantic views" },
  { href: "/system", label: "System status", blurb: "Readiness, contract and capabilities" },
  { href: "/concepts", label: "All design concepts", blurb: "Back to the prototype index" },
];

type Item = { key: string; group: string; label: ReactNode; text: string; hint?: ReactNode; icon: ReactNode; run: () => void };

/** ⌘K command palette: live entity search, tile jumps and product navigation in one dialog. */
export function CommandPalette({
  onClose,
  tiles,
  onOpenTile,
  onSelectEntity,
}: {
  onClose: () => void;
  tiles: PaletteTile[];
  onOpenTile: (id: string) => void;
  onSelectEntity: (id: string) => void;
}) {
  const { spring, reduce } = useCanvasMotion();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [active, setActive] = useState(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const titleId = useId();

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(q.trim()), 140);
    return () => window.clearTimeout(t);
  }, [q]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const search = useEntitySearch(debounced);

  const items = useMemo<Item[]>(() => {
    const needle = q.trim().toLowerCase();
    const match = (s: string) => !needle || s.toLowerCase().includes(needle);
    const out: Item[] = [];
    if (debounced) {
      for (const n of search.data ?? []) {
        const dot = n.class_name === "Incident" ? severityColor(attr(n, "SEVERITY")) : classColor(n.class_name);
        out.push({
          key: `e:${n.id}`,
          group: "Entities · live search",
          text: displayName(n),
          label: displayName(n),
          hint: (
            <span className="flex items-center gap-2">
              <span className="text-[12px] text-[color:var(--c-muted)]">{n.class_name}</span>
              <Mono className="text-[color:var(--c-faint)]">{n.entity_id}</Mono>
            </span>
          ),
          icon: <span className="size-2 rounded-full" style={{ background: dot }} />,
          run: () => onSelectEntity(n.id),
        });
      }
    }
    for (const t of tiles) {
      if (match(`${t.title} ${t.blurb}`))
        out.push({ key: `t:${t.id}`, group: "Canvas tiles", text: t.title, label: t.title, hint: <span className="text-[12px] text-[color:var(--c-muted)]">{t.blurb}</span>, icon: <LayoutGrid className="size-3.5" />, run: () => onOpenTile(t.id) });
    }
    for (const a of AREAS) {
      if (match(`${a.label} ${a.blurb}`))
        out.push({ key: `a:${a.href}`, group: "Go to", text: a.label, label: a.label, hint: <span className="text-[12px] text-[color:var(--c-muted)]">{a.blurb}</span>, icon: <ArrowRight className="size-3.5" />, run: () => router.push(a.href) });
    }
    return out;
  }, [q, debounced, search.data, tiles, onOpenTile, onSelectEntity, router]);

  const current = Math.min(active, Math.max(0, items.length - 1));

  useEffect(() => {
    document.getElementById(`${listId}-${current}`)?.scrollIntoView({ block: "nearest" });
  }, [current, listId]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((current + 1) % Math.max(1, items.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((current - 1 + items.length) % Math.max(1, items.length));
    } else if (e.key === "Enter" && items[current]) {
      e.preventDefault();
      items[current].run();
    } else {
      trapTab(e, dialogRef.current);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center px-3 pt-[12vh]" onKeyDown={onKeyDown}>
      <motion.div
        aria-hidden
        className="absolute inset-0"
        style={{ background: "color-mix(in oklab, var(--c-ink) 22%, transparent)", backdropFilter: "blur(6px)" }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={reduce ? { duration: 0 } : { duration: 0.18 }}
        onClick={onClose}
      />
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-full max-w-[640px] overflow-hidden rounded-[22px] border border-[color:var(--c-line)] bg-[var(--c-surface)]"
        style={{ boxShadow: LIFT_SHADOW }}
        initial={reduce ? false : { opacity: 0, y: -12, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.98 }}
        transition={spring}
      >
        <h2 id={titleId} className="sr-only">
          Command palette
        </h2>
        <div className="flex items-center gap-3 border-b border-[color:var(--c-line)] px-4">
          <Search className="size-4 text-[color:var(--c-muted)]" aria-hidden />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={items[current] ? `${listId}-${current}` : undefined}
            aria-label="Search entities, tiles and areas"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            placeholder="Search entities, jump to a tile, or go somewhere…"
            className="h-14 flex-1 bg-transparent text-[16px] text-[color:var(--c-ink)] outline-none placeholder:text-[color:var(--c-faint)]"
          />
          <Kbd>Esc</Kbd>
        </div>

        <div className="max-h-[52vh] overflow-y-auto p-2">
          <div role="listbox" id={listId} aria-label="Results">
            {items.map((it, i) => {
              const header = i === 0 || items[i - 1].group !== it.group ? it.group : null;
              const on = i === current;
              return (
                <div key={it.key} role="presentation">
                  {header && <p className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-[color:var(--c-muted)]">{header}</p>}
                  <div
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={on}
                    tabIndex={-1}
                    onMouseMove={() => active !== i && setActive(i)}
                    onClick={() => it.run()}
                    className={clsx("relative flex cursor-pointer items-center gap-3 rounded-[12px] px-3 py-2.5")}
                  >
                    {on && <motion.span layoutId="cv-palette-active" transition={spring} className="absolute inset-0 rounded-[12px]" style={{ background: "linear-gradient(100deg, var(--c-indigo-soft), var(--c-magenta-soft))" }} />}
                    <span aria-hidden className="relative grid size-7 place-items-center rounded-[8px] bg-[var(--c-surface-2)] text-[color:var(--c-ink)]">
                      {it.icon}
                    </span>
                    <span className="relative min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium text-[color:var(--c-ink)]">{it.label}</span>
                      {it.hint}
                    </span>
                    {on && <CornerDownLeft className="relative size-4 text-[color:var(--c-muted)]" aria-hidden />}
                  </div>
                </div>
              );
            })}
          </div>
          {debounced && search.isFetching && <p className="px-3 py-2 text-[12px] text-[color:var(--c-muted)]" role="status">Searching the live graph…</p>}
          {debounced && search.isError && <p className="px-3 py-2 text-[12px] text-[color:var(--c-body)]" role="status">Entity search failed: {errorText(search.error)}</p>}
          {debounced && search.data && search.data.length === 0 && !search.isFetching && (
            <p className="px-3 py-2 text-[12px] text-[color:var(--c-muted)]" role="status">No entities match &ldquo;{debounced}&rdquo;.</p>
          )}
          {items.length === 0 && !debounced && <p className="px-3 py-6 text-center text-[13px] text-[color:var(--c-muted)]">Nothing matches.</p>}
        </div>

        <div className="flex items-center gap-4 border-t border-[color:var(--c-line)] bg-[var(--c-surface-2)] px-4 py-2 text-[11px] text-[color:var(--c-muted)]">
          <span className="flex items-center gap-1.5"><Kbd>↑</Kbd><Kbd>↓</Kbd> move</span>
          <span className="flex items-center gap-1.5"><Kbd>↵</Kbd> open</span>
          <span className="ml-auto">Entity results are live from <Mono>/api/v1/graph/entities</Mono></span>
        </div>
      </motion.div>
    </div>
  );
}
