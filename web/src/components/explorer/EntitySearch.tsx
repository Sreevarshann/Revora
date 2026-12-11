"use client";

import { Search } from "lucide-react";
import { useEffect, useId, useState } from "react";

import { useEntitySearch } from "@/lib/api/hooks";
import type { NodeOut } from "@/lib/api/types";
import { visualFor } from "@/lib/graph/visual";

/** Accessible combobox. Debounced, so typing doesn't send a request per keystroke. */
export function EntitySearch({ onPick, placeholder = "Search entities…", label = "Search entities" }: {
  onPick: (node: NodeOut) => void;
  placeholder?: string;
  label?: string;
}) {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);
  const { data, isFetching, error } = useEntitySearch(q);
  const results = q ? (data ?? []) : [];
  const pick = (n: NodeOut) => {
    onPick(n);
    setText("");
    setQ("");
    setOpen(false);
  };
  return (
    <div className="relative">
      <label className="sr-only" htmlFor={`${listId}-input`}>{label}</label>
      <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" aria-hidden />
      <input
        id={`${listId}-input`}
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
        value={text}
        placeholder={placeholder}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          else if (e.key === "Enter" && results[active]) { e.preventDefault(); pick(results[active]); }
          else if (e.key === "Escape") setOpen(false);
        }}
        className="h-8 w-full rounded-[6px] border border-hairline bg-panel pl-8 pr-3 text-[13px] text-ink placeholder:text-muted"
      />
      {open && q && (
        <ul id={listId} role="listbox" aria-label="Matching entities"
          className="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-[8px] border border-hairline bg-panel py-1 shadow-lg">
          {error && <li className="px-3 py-2 text-[12px] text-danger">Search unavailable</li>}
          {!error && results.length === 0 && (
            <li className="px-3 py-2 text-[12px] text-muted">{isFetching ? "Searching…" : "No matching entities"}</li>
          )}
          {results.map((n, i) => (
            <li key={n.id} id={`${listId}-${i}`} role="option" aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); pick(n); }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-center gap-2 px-3 py-1.5 text-[13px] ${i === active ? "bg-accent-soft" : ""}`}>
              <span aria-hidden className="w-4 text-center text-muted">{visualFor(n.class_name).glyph}</span>
              <span className="min-w-0 flex-1 truncate text-ink">{n.label}</span>
              <span className="text-[11px] text-muted">{visualFor(n.class_name).label}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
