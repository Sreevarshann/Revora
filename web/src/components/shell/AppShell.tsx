"use client";

import { Boxes, Compass, Database, HelpCircle, LayoutDashboard, Menu, Network, X, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { AREAS, areaFor, isActive, type AreaId } from "@/lib/nav";
import { DESKTOP_QUERY, useMedia } from "@/lib/ui/useMedia";

import { RevoraMark } from "../brand/RevoraMark";
import { Tour, startTour } from "../onboarding/Tour";
import { ExperienceSwitch, useMotionPresets } from "../ui/canvas";
import { cx } from "../ui/cx";
import { AccountLink } from "./AccountLink";
import { CommandPalette, PaletteTrigger } from "./CommandPalette";
import { DataSourceBadge } from "./DataSourceBadge";
import { ThemeToggle } from "./ThemeToggle";

export const AREA_ICONS: Record<AreaId, LucideIcon> = {
  overview: LayoutDashboard,
  ontology: Network,
  studio: Boxes,
  snowflake: Database,
};

export { isActive };

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";
  const desktop = useMedia(DESKTOP_QUERY);
  const [open, setOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDivElement>(null);
  const area = areaFor(pathname);
  const { spring, fade, reduce } = useMotionPresets();

  const closeDrawer = useCallback(() => {
    setOpen(false);
    menuButton.current?.focus();
  }, []);

  // Mobile drawer: Escape closes, focus moves in on open and stays inside while open.
  useEffect(() => {
    if (!open || desktop) return;
    const el = drawer.current;
    el?.querySelector<HTMLElement>("a,button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeDrawer();
      if (e.key !== "Tab" || !el) return;
      const f = [...el.querySelectorAll<HTMLElement>("a[href],button:not([disabled])")];
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) {
        e.preventDefault();
        f[f.length - 1].focus();
      } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) {
        e.preventDefault();
        f[0].focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, desktop, closeDrawer]);

  // Global shortcut for the command palette: ⌘K / Ctrl+K, or "/" outside text fields.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      if ((e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        setPalette(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);


  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-full focus:bg-panel focus:px-4 focus:py-2 focus:shadow-[var(--shadow-2)]">
        Skip to content
      </a>
      <header className="rv-glass sticky top-0 z-30 border-b border-hairline pt-[var(--safe-top)]">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-2 px-3 pl-[max(12px,var(--safe-left))] pr-[max(12px,var(--safe-right))] sm:px-5 lg:gap-4">
          {!desktop && (
            <button
              ref={menuButton}
              type="button"
              onClick={() => setOpen(true)}
              aria-expanded={open}
              aria-controls="primary-nav"
              aria-label="Open navigation"
              className="-ml-1 inline-flex size-11 items-center justify-center rounded-full text-ink hover:bg-recessed"
            >
              <Menu size={20} aria-hidden />
            </button>
          )}
          <Link href="/" aria-label="Revora home" className="flex shrink-0 items-center gap-2 rounded-full pr-1">
            <RevoraMark size={26} />
            <span className="font-display text-[16.5px] font-semibold tracking-[-0.02em] text-ink">Revora</span>
          </Link>

          {desktop && (
            <nav aria-label="Primary" className="flex items-center gap-0.5 xl:ml-2">
              {AREAS.map((a) => {
                const Icon = AREA_ICONS[a.id];
                const on = area?.id === a.id;
                return (
                  <Link
                    key={a.id}
                    href={a.pages[0].href}
                    aria-current={on ? "page" : undefined}
                    title={`${a.stage}: ${a.question}`}
                    className={cx(
                      "relative inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[13px] transition-colors",
                      on ? "font-semibold text-ink" : "font-medium text-muted hover:text-ink",
                    )}
                  >
                    {/* Active: a 2 px accent rule on the header's bottom edge, no background. */}
                    {on && (
                      <motion.span layoutId="rv-area-rule" transition={spring} aria-hidden className="absolute inset-x-3 -bottom-[12px] h-[2px] rounded-full bg-accent-fill" />
                    )}
                    <Icon size={15} strokeWidth={1.9} aria-hidden className="hidden xl:block" />
                    {a.label}
                  </Link>
                );
              })}
            </nav>
          )}

          <div className="ml-auto flex items-center gap-1.5">
            <PaletteTrigger compact={!desktop} onOpen={() => setPalette(true)} />
            {desktop && <ExperienceSwitch compact />}
            <DataSourceBadge />
            <button
              type="button"
              onClick={() => startTour()}
              aria-label="Take the guided tour"
              title="Take the guided tour"
              className="hidden size-8 items-center justify-center rounded-full text-muted hover:bg-recessed hover:text-ink sm:inline-flex"
            >
              <HelpCircle size={17} aria-hidden />
            </button>
            <ThemeToggle />
            <AccountLink />
          </div>
        </div>

        {area && area.pages.length > 1 && (
          <div className="mx-auto max-w-[1600px] px-3 sm:px-5">
            <nav aria-label={`${area.label} pages`} className="-mb-px flex gap-1 overflow-x-auto [scrollbar-width:none]">
              {area.pages.map((p) => {
                const on = isActive(pathname, p.href);
                return (
                  <Link
                    key={p.href}
                    href={p.href}
                    aria-current={on ? "page" : undefined}
                    className={cx("relative shrink-0 px-3 pb-2.5 pt-1.5 text-[13px] transition-colors", on ? "font-semibold text-ink" : "font-medium text-muted hover:text-ink")}
                  >
                    {p.label}
                    {on && <motion.span layoutId={`rv-tab-${area.id}`} transition={spring} aria-hidden className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-accent-fill" />}
                  </Link>
                );
              })}
            </nav>
          </div>
        )}
      </header>

      {/* Mobile navigation drawer */}
      <AnimatePresence>
        {open && !desktop && (
          <>
            <motion.div key="scrim" aria-hidden className="fixed inset-0 z-40 bg-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} onClick={closeDrawer} />
            <motion.div
              key="drawer"
              ref={drawer}
              id="primary-nav"
              role="dialog"
              aria-modal="true"
              aria-label="Navigation"
              initial={reduce ? false : { x: "-100%" }}
              animate={{ x: 0 }}
              exit={reduce ? { opacity: 0 } : { x: "-100%" }}
              transition={spring}
              className="fixed inset-y-0 left-0 z-50 flex w-[min(320px,88vw)] flex-col border-r border-hairline bg-panel pb-[max(16px,var(--safe-bottom))] pt-[max(12px,var(--safe-top))] shadow-[var(--shadow-3)]"
            >
              <div className="flex h-12 items-center justify-between px-4">
                <Link href="/" aria-label="Revora home" className="flex items-center gap-2" onClick={() => setOpen(false)}>
                  <RevoraMark size={24} />
                  <span className="font-display text-[16px] font-semibold tracking-[-0.02em] text-ink">Revora</span>
                </Link>
                <button type="button" onClick={closeDrawer} aria-label="Close navigation" className="inline-flex size-11 items-center justify-center rounded-full text-muted hover:bg-recessed hover:text-ink">
                  <X size={18} aria-hidden />
                </button>
              </div>
              <nav aria-label="Primary" className="min-h-0 flex-1 overflow-y-auto px-3 pt-2">
                {AREAS.map((a) => {
                  const Icon = AREA_ICONS[a.id];
                  return (
                    <div key={a.id} className="mb-3">
                      <p className="flex items-center gap-2 px-2 pb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                        <Icon size={13} aria-hidden /> {a.label}
                        <span className="font-normal normal-case tracking-normal text-faint">· {a.question}</span>
                      </p>
                      <ul>
                        {a.pages.map((p) => {
                          const on = isActive(pathname, p.href);
                          return (
                            <li key={p.href}>
                              <Link
                                href={p.href}
                                onClick={() => setOpen(false)}
                                aria-current={on ? "page" : undefined}
                                className={cx("flex h-11 items-center rounded-[12px] px-3 text-[14px]", on ? "bg-accent-soft font-medium text-ink" : "text-body hover:bg-recessed")}
                              >
                                {p.label}
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
              </nav>
              <div className="space-y-3 border-t border-hairline px-4 pt-3">
                <ExperienceSwitch />
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    startTour();
                  }}
                  className="flex h-11 w-full items-center gap-2 rounded-[12px] px-2 text-[14px] text-body hover:bg-recessed"
                >
                  <Compass size={16} aria-hidden /> Take the guided tour
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <main id="main" tabIndex={-1} className="min-w-0 flex-1 pb-[var(--safe-bottom)] outline-none">
        <motion.div key={pathname} initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={fade}>
          {children}
        </motion.div>
      </main>
      <footer className="border-t border-hairline">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-4 gap-y-1 px-5 py-4 text-[12px] text-muted">
          <span className="flex items-center gap-1.5">
            <RevoraMark size={14} /> Revora · enterprise ontology & semantic intelligence
          </span>
          <span>Synthetic IT-operations data · read-only workspace</span>
        </div>
      </footer>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      <Tour />
    </div>
  );
}
