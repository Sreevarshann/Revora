import type { KeyboardEvent } from "react";

/**
 * Keyboard handling for single-select composite widgets (ARIA radio groups and tab lists):
 * the group is one Tab stop, arrow keys move and select, Home/End jump to the ends, and
 * movement wraps. Pair with `tabIndex={selected ? 0 : -1}` on each item.
 */
export function rovingKeyDown<T>(
  e: KeyboardEvent<HTMLElement>,
  items: readonly T[],
  current: T,
  select: (next: T) => void,
  orientation: "horizontal" | "both" = "both",
) {
  const i = items.indexOf(current);
  let next = -1;
  const fwd = e.key === "ArrowRight" || (orientation === "both" && e.key === "ArrowDown");
  const back = e.key === "ArrowLeft" || (orientation === "both" && e.key === "ArrowUp");
  if (fwd) next = (i + 1) % items.length;
  else if (back) next = (i - 1 + items.length) % items.length;
  else if (e.key === "Home") next = 0;
  else if (e.key === "End") next = items.length - 1;
  if (next < 0) return;
  e.preventDefault();
  select(items[next]);
  // Move focus to the newly selected item (rendered as a sibling in the same container).
  const container = e.currentTarget.closest("[role=radiogroup],[role=tablist]") ?? e.currentTarget.parentElement;
  const target = container?.querySelectorAll<HTMLElement>("[role=radio],[role=tab]")[next];
  target?.focus();
}
