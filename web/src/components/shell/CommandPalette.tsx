"use client";

import { CornerDownLeft, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { useEntitySearch } from "@/lib/api/hooks";
import { visualFor } from "@/lib/graph/visual";

import { cx } from "../ui/cx";
import { NAV } from "./AppShell";

type Item =
  | { kind: "route"; key: string; label: string; hint: string; href: string }
  | { kind: "entity"; key: string; label: string; hint: string; href: string; glyph: string };

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/** Header button that opens the palette. `compact` renders an icon-only 44px target for phones. */
export function PaletteTrigger({ onOpen, compact = false }: { onOpen: () => void; compact?: boolean }) {
  if (compact) {
    return (
      <button type="button" onClick={onOpen} aria-label="Search and jump to"
        className="inline-flex size-11 items-center justify-center rounded-lg text-ink hover:bg-recessed">
        <Search size={18} aria-hidden />
      </button>
    );
  }
  return (
    <button type="button" onClick={onOpen} aria-keyshortcuts="Meta+K Control+K /"
      className="flex h-8 w-full max-w-[360px] items-center gap-2 rounded-lg border border-hairline bg-panel px-2.5 text-[13px] text-muted shadow-elev-1 hover:text-ink">
      <Search size={14} aria-hidden />
      <span className="flex-1 text-left">Search entities or jump to a page…</span>
      <kbd className="rounded border border-hairline bg-recessed px-1.5 font-mono text-[11.5px] text-muted">{isMac() ? "⌘K" : "Ctrl K"}</kbd>
    </button>
  );
}

/** Modal command palette: pages filter locally, entities come from the graph search API. */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return <PaletteDialog onClose={onClose} />;
}

function PaletteDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const listId = useId();

  useEffect(() => {
    returnTo.current = document.activeElement as HTMLElement | null;
    input.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
      returnTo.current?.focus?.();
    };
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 200);
    return () => clearTimeout(t);
  }, [text]);

  const search = useEntitySearch(q);
  const items = useMemo<Item[]>(() => {
    const needle = text.trim().toLowerCase();
    const routes: Item[] = NAV.filter(
      (n) => !needle || n.label.toLowerCase().includes(needle) || n.hint.toLowerCase().includes(needle),
    ).map((n) => ({ kind: "route", key: `r:${n.href}`, label: n.label, hint: n.hint, href: n.href }));
    const entities: Item[] = q
      ? (search.data ?? []).map((n) => {
          const v = visualFor(n.class_name);
          return {
            kind: "entity",
            key: `e:${n.id}`,
            label: n.label,
            hint: v.label,
            glyph: v.glyph,
            href: `/explorer?entity=${encodeURIComponent(n.id)}`,
          };
        })
      : [];
    return [...entities, ...routes];
  }, [text, q, search.data]);

  const current = Math.min(active, Math.max(items.length - 1, 0));

  const go = (item: Item) => {
    onClose();
    router.push(item.href);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && items[current]) {
      e.preventDefault();
      go(items[current]);
    } else if (e.key === "Tab") {
      // Only the input and the close button are tabbable; keep focus inside.
      const f = [...(dialog.current?.querySelectorAll<HTMLElement>("input,button") ?? [])];
      if (f.length) {
        const i = f.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
      }
    }
  };

  const entityCount = items.filter((i) => i.kind === "entity").length;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center px-3 pt-[max(12vh,var(--safe-top))]" onKeyDown={onKeyDown}>
      <div aria-hidden className="rv-fade absolute inset-0 bg-overlay" onClick={onClose} />
      <div ref={dialog} role="dialog" aria-modal="true" aria-label="Search and jump to"
        className="rv-pop relative flex max-h-[min(560px,76dvh)] w-full max-w-[600px] flex-col overflow-hidden rounded-[var(--radius-sheet)] border border-hairline bg-panel shadow-elev-3">
        <div className="flex items-center gap-2 border-b border-hairline px-3 focus-within:shadow-[inset_0_-2px_0_var(--accent)]">
          <Search size={16} aria-hidden className="text-muted" />
          <input
            ref={input}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={items[current] ? `${listId}-${current}` : undefined}
            aria-label="Search entities or pages"
            placeholder="Search entities or pages…"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setActive(0);
            }}
            className="rv-bare-focus h-12 min-w-0 flex-1 bg-transparent text-[15px] text-ink placeholder:text-muted"
          />
          <button type="button" onClick={onClose} className="rounded border border-hairline px-1.5 py-0.5 font-mono text-[11.5px] text-muted hover:text-ink">
            Esc
          </button>
        </div>
        <ul id={listId} role="listbox" aria-label="Results" className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {items.map((item, i) => {
            const startsGroup = i === 0 || items[i - 1].kind !== item.kind;
            return (
              <li key={item.key} role="presentation">
                {startsGroup && (
                  <p role="presentation" className="px-2.5 pb-1 pt-2 text-[11.5px] font-medium text-muted">
                    {item.kind === "entity" ? "Entities" : "Pages"}
                  </p>
                )}
                <div
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === current}
                  onMouseMove={() => setActive(i)}
                  onClick={() => go(item)}
                  className={cx(
                    "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2.5 py-1.5",
                    i === current ? "bg-accent-soft" : "",
                  )}
                >
                  <span aria-hidden className="w-4 text-center text-muted">{item.kind === "entity" ? item.glyph : "→"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] text-ink">{item.label}</span>
                    <span className="block truncate text-[12px] text-muted">{item.hint}</span>
                  </span>
                  {i === current && <CornerDownLeft size={14} aria-hidden className="text-muted" />}
                </div>
              </li>
            );
          })}
          {items.length === 0 && (
            <li role="presentation" className="px-3 py-6 text-center text-[13px] text-muted">
              {search.isFetching || text.trim() !== q ? "Searching…" : search.error ? "Entity search is unavailable right now." : "No pages or entities match."}
            </li>
          )}
        </ul>
        <p className="sr-only" aria-live="polite">
          {q && !search.isFetching ? `${entityCount} entities found` : ""}
        </p>
        <div className="hidden items-center gap-3 border-t border-hairline px-3 py-2 text-[11.5px] text-muted sm:flex">
          <span><kbd className="font-mono">↑↓</kbd> move</span>
          <span><kbd className="font-mono">↵</kbd> open</span>
          <span><kbd className="font-mono">Esc</kbd> close</span>
          <span className="ml-auto"><kbd className="font-mono">/</kbd> or <kbd className="font-mono">{isMac() ? "⌘K" : "Ctrl K"}</kbd> anywhere</span>
        </div>
      </div>
    </div>
  );
}
