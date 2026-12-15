"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type Anchor = { l: number; r: number; y: number };
export type Measure = { w: number; h: number; at: Record<string, Anchor> };

/**
 * Measures registered cards in the layout coordinate space of `containerRef` (offsetLeft and
 * offsetTop chains), so transforms from entrance animations never skew the result. The SVG
 * overlay is positioned at the container's origin.
 */
export function useAnchors(deps: unknown) {
  const containerRef = useRef<HTMLDivElement>(null);
  const nodes = useRef(new Map<string, HTMLElement>());
  const [m, setM] = useState<Measure | null>(null);

  const register = useCallback(
    (id: string) => (el: HTMLElement | null) => {
      if (el) nodes.current.set(id, el);
      else nodes.current.delete(id);
    },
    [],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let frame = 0;

    const offsetWithin = (el: HTMLElement): { x: number; y: number } | null => {
      let x = 0;
      let y = 0;
      let n: HTMLElement | null = el;
      while (n && n !== container) {
        x += n.offsetLeft;
        y += n.offsetTop;
        n = n.offsetParent as HTMLElement | null;
      }
      return n === container ? { x, y } : null;
    };

    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const at: Record<string, Anchor> = {};
        nodes.current.forEach((el, id) => {
          if (!el.isConnected) return;
          const o = offsetWithin(el);
          if (!o) return;
          at[id] = { l: o.x, r: o.x + el.offsetWidth, y: o.y + el.offsetHeight / 2 };
        });
        setM({ w: container.offsetWidth, h: container.offsetHeight, at });
      });
    };

    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    ro?.observe(container);
    nodes.current.forEach((el) => ro?.observe(el));
    window.addEventListener("resize", measure);
    void document.fonts?.ready.then(measure);
    measure();
    return () => {
      cancelAnimationFrame(frame);
      ro?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [deps]);

  return { containerRef, register, m };
}

/** Cubic curve from the right edge of `a` to the left edge of `b`. */
export function curve(a: Anchor, b: Anchor): string {
  const dx = Math.max(16, (b.l - a.r) * 0.5);
  return `M ${a.r} ${a.y} C ${a.r + dx} ${a.y}, ${b.l - dx} ${b.y}, ${b.l} ${b.y}`;
}
