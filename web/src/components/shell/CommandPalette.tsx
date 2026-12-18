"use client";

import { ArrowRight, CornerDownLeft, Search, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { useEntitySearch } from "@/lib/api/hooks";
import { setExperience } from "@/lib/experience";
import { visualFor } from "@/lib/graph/visual";
import { ALL_PAGES } from "@/lib/nav";

import { startTour } from "../onboarding/Tour";
import { cx } from "../ui/cx";
import { PAGE_ICONS } from "./icons";

function RouteIcon({ href }: { href: string }) {
  const Icon = PAGE_ICONS[href] ?? ArrowRight;
  return <Icon size={15} />;
}

type Item =
  | { kind: "route"; key: string; label: string; hint: string; href: string }
  | { kind: "entity"; key: string; label: string; hint: string; href: string; glyph: string }
  | { kind: "action"; key: string; label: string; hint: string; run: () => void };

const ACTIONS: { key: string; label: string; hint: string; run: () => void }[] = [
  { key: "a:tour", label: "Take the guided tour", hint: "A two-minute walkthrough using a live incident", run: () => startTour() },
  { key: "a:guided", label: "Switch to Guided mode", hint: "Plain-English explanations and suggested next steps", run: () => setExperience("guided") },
  { key: "a:expert", label: "Switch to Expert mode", hint: "Full terminology, YAML, SQL and query evidence", run: () => setExperience("expert") },
  {
    key: "a:theme",
    label: "Toggle light or dark theme",
    hint: "Applies immediately and is remembered on this device",
    run: () => {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem("revora-theme", next);
      } catch {
        /* not persisted */
      }
    },
  },
];

const noSubscribe = () => () => {};
/** The platform's shortcut label. The server cannot know the visitor's platform (and Node's own
 *  `navigator` describes the server), so hydration renders the neutral label first. */
export function useShortcutLabel(): string {
  return useSyncExternalStore(noSubscribe, () => (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K"), () => "Ctrl K");
}

/** Header button that opens the palette. `compact` renders an icon-only 44px target for phones. */
export function PaletteTrigger({ onOpen, compact = false }: { onOpen: () => void; compact?: boolean }) {
  const shortcut = useShortcutLabel();
  if (compact) {
    return (
      <button type="button" onClick={onOpen} aria-label="Search or jump to"
        className="inline-flex size-11 items-center justify-center rounded-full text-ink hover:bg-recessed">
        <Search size={18} aria-hidden />
      </button>
    );
  }
  return (
    <button type="button" onClick={onOpen} aria-keyshortcuts="Meta+K Control+K /"
      className="flex h-8 items-center gap-2 rounded-full border border-hairline bg-panel px-3 text-[14px] text-muted shadow-[var(--shadow-1)] transition-colors hover:border-hairline-strong hover:text-ink">
      <Search size={14} aria-hidden />
      {/* The visible text is the accessible name; below 2xl it stays for screen readers only. */}
      <span className="sr-only text-left 2xl:not-sr-only">Search or jump to…</span>
      <kbd aria-hidden className="rounded-md border border-hairline bg-recessed px-1.5 font-mono text-[12px] text-muted">{shortcut}</kbd>
    </button>
  );
}

/** Modal command palette: pages filter locally, entities come from the graph search API. */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return <PaletteDialog onClose={onClose} />;
}

function PaletteDialog({ onClose }: { onClose: () => void }) {
  const shortcut = useShortcutLabel();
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
    // Every word must appear somewhere in the page's names or description, so "ossie studio"
    // finds Semantic Studio · Models although no single field contains both words.
    const words = needle.split(/\s+/).filter(Boolean);
    const routes: Item[] = ALL_PAGES.filter((n) => {
      const hay = [n.label, n.title, n.expertTitle ?? "", n.description, n.area?.label ?? ""].join(" ").toLowerCase();
      return words.every((w) => hay.includes(w));
    }).map((n) => ({
      kind: "route",
      key: `r:${n.href}`,
      label: n.area && n.area.label !== n.label ? `${n.area.label} · ${n.label}` : n.label,
      hint: n.description,
      href: n.href,
    }));
    const actions: Item[] = ACTIONS.filter((a) => !needle || `${a.label} ${a.hint}`.toLowerCase().includes(needle)).map((a) => ({ kind: "action", ...a }));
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
    // Pages first: there are few, and one is listed only when every typed word matches it, so the
    // highlighted result does not jump when entity search results arrive a moment later.
    return [...routes, ...entities, ...actions];
  }, [text, q, search.data]);

  const current = Math.min(active, Math.max(items.length - 1, 0));

  const go = (item: Item) => {
    onClose();
    if (item.kind === "action") item.run();
    else router.push(item.href);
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
      <div ref={dialog} role="dialog" aria-modal="true" aria-label="Search or jump to"
        className="rv-pop relative flex max-h-[min(580px,76dvh)] w-full max-w-[640px] flex-col overflow-hidden rounded-[var(--radius-sheet)] border border-hairline bg-panel shadow-[var(--shadow-3)]">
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
            className="rv-bare-focus h-12 min-w-0 flex-1 bg-transparent text-[16px] text-ink placeholder:text-muted"
          />
          <button type="button" onClick={onClose} className="rounded border border-hairline px-1.5 py-0.5 font-mono text-[12.5px] text-muted hover:text-ink">
            Esc
          </button>
        </div>
        <ul id={listId} role="listbox" aria-label="Results" className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {items.map((item, i) => {
            const startsGroup = i === 0 || items[i - 1].kind !== item.kind;
            return (
              <li key={item.key} role="presentation">
                {startsGroup && (
                  <p role="presentation" className="px-2.5 pb-1 pt-2 text-[12.5px] font-medium text-muted">
                    {item.kind === "entity" ? "Entities" : item.kind === "route" ? "Pages" : "Actions"}
                  </p>
                )}
                <div
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === current}
                  onMouseMove={() => setActive(i)}
                  onClick={() => go(item)}
                  className={cx(
                    "flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] px-2.5 py-1.5",
                    i === current ? "bg-hover" : "",
                  )}
                >
                  <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-[9px] bg-recessed text-[13px] text-muted">
                    {item.kind === "entity" ? item.glyph : item.kind === "action" ? <Sparkles size={13} /> : <RouteIcon href={item.href} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14.5px] text-ink">{item.label}</span>
                    <span className="block truncate text-[13px] text-muted">{item.hint}</span>
                  </span>
                  {i === current && <CornerDownLeft size={14} aria-hidden className="text-muted" />}
                </div>
              </li>
            );
          })}
          {items.length === 0 && (
            <li role="presentation" className="px-3 py-6 text-center text-[14px] text-muted">
              {search.isFetching || text.trim() !== q ? "Searching…" : search.error ? "Entity search is unavailable right now." : "No pages or entities match."}
            </li>
          )}
        </ul>
        <p className="sr-only" aria-live="polite">
          {q && !search.isFetching ? `${entityCount} entities found` : ""}
        </p>
        <div className="hidden items-center gap-3 border-t border-hairline px-3 py-2 text-[12.5px] text-muted sm:flex">
          <span><kbd className="font-mono">↑↓</kbd> move</span>
          <span><kbd className="font-mono">↵</kbd> open</span>
          <span><kbd className="font-mono">Esc</kbd> close</span>
          <span className="ml-auto"><kbd className="font-mono">/</kbd> or <kbd className="font-mono">{shortcut}</kbd> anywhere</span>
        </div>
      </div>
    </div>
  );
}
