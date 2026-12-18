"use client";

import { ChevronRight, Compass, Menu, PanelLeftClose, PanelLeftOpen, Search, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import { AREAS, isActive, pageFor } from "@/lib/nav";
import { DESKTOP_QUERY, useMedia } from "@/lib/ui/useMedia";

import { RevoraMark } from "../brand/RevoraMark";
import { Tour, startTour } from "../onboarding/Tour";
import { ExperienceSwitch, useMotionPresets } from "../ui/canvas";
import { cx } from "../ui/cx";
import { AccountLink } from "./AccountLink";
import { AREA_ICONS, PAGE_ICONS } from "./icons";
import { CommandPalette, useShortcutLabel } from "./CommandPalette";
import { DataSourceBadge } from "./DataSourceBadge";
import { ThemeToggle } from "./ThemeToggle";

export { AREA_ICONS, PAGE_ICONS };
export { isActive };

const SIDEBAR_KEY = "revora.sidebar";

// The collapsed rail is a remembered preference, read through an external store so the server
// render (always expanded) and hydration agree. A tab-local fallback keeps the toggle working
// when storage is unavailable.
let sidebarMemory = false;
const sidebarListeners = new Set<() => void>();
function readSidebar(): boolean {
  try {
    const v = localStorage.getItem(SIDEBAR_KEY);
    return v === null ? sidebarMemory : v === "collapsed";
  } catch {
    return sidebarMemory;
  }
}
function writeSidebar(collapsed: boolean) {
  sidebarMemory = collapsed;
  try {
    localStorage.setItem(SIDEBAR_KEY, collapsed ? "collapsed" : "expanded");
  } catch {
    /* not persisted */
  }
  sidebarListeners.forEach((l) => l());
}
function subscribeSidebar(cb: () => void) {
  sidebarListeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    sidebarListeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

/**
 * Workspace shell: a quiet sidebar for navigation, a compact toolbar for context and global
 * controls, and the page. The window scrolls (no nested scroll container), the toolbar is
 * sticky inside the content column, so nothing renders under it and anchors land below it.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";
  const desktop = useMedia(DESKTOP_QUERY);
  const [open, setOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const collapsed = useSyncExternalStore(subscribeSidebar, readSidebar, () => false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDivElement>(null);
  const { spring, fade, reduce } = useMotionPresets();

  const toggleSidebar = useCallback(() => writeSidebar(!readSidebar()), []);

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

  // Global shortcuts: ⌘K / Ctrl+K or "/" opens the command palette; ⌘\ / Ctrl+\ folds the sidebar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      if ((e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        setPalette(true);
      } else if (e.key === "\\" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        toggleSidebar();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [toggleSidebar]);

  const bare = pathname === "/signin" || pathname.startsWith("/signin/");

  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-[10px] focus:bg-panel focus:px-4 focus:py-2 focus:shadow-[var(--shadow-2)]">
        Skip to content
      </a>

      {desktop && (
        <aside
          aria-label="Workspace"
          className={cx(
            "sticky top-0 z-30 flex h-dvh shrink-0 flex-col border-r border-hairline bg-sidebar pt-[var(--safe-top)] transition-[width] duration-200 ease-[var(--ease-out)]",
            collapsed ? "w-[60px]" : "w-[244px]",
          )}
        >
          <div className={cx("flex h-14 shrink-0 items-center", collapsed ? "justify-center" : "justify-between pl-4 pr-2")}>
            {!collapsed && (
              <Link href="/" aria-label="Revora home" className="flex items-center gap-2 rounded-[8px]">
                <RevoraMark size={24} />
                <span className="text-[16px] font-semibold tracking-[-0.02em] text-ink">Revora</span>
              </Link>
            )}
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-expanded={!collapsed}
              title={`${collapsed ? "Expand" : "Collapse"} sidebar (⌘\\)`}
              className="inline-flex size-8 items-center justify-center rounded-[8px] text-muted transition-colors duration-150 hover:bg-hover hover:text-ink"
            >
              {collapsed ? <PanelLeftOpen size={16} aria-hidden /> : <PanelLeftClose size={16} aria-hidden />}
            </button>
          </div>
          <SidebarSearch collapsed={collapsed} onOpen={() => setPalette(true)} />
          <SidebarNav pathname={pathname} collapsed={collapsed} />
          <SidebarFooter collapsed={collapsed} />
        </aside>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="rv-glass sticky top-0 z-20 border-b border-hairline pt-[var(--safe-top)]">
          <div className="flex h-14 items-center gap-2 pl-[max(12px,var(--safe-left))] pr-[max(12px,var(--safe-right))] sm:px-5 lg:px-6">
            {!desktop && (
              <>
                <button
                  ref={menuButton}
                  type="button"
                  onClick={() => setOpen(true)}
                  aria-expanded={open}
                  aria-controls="primary-nav"
                  aria-label="Open navigation"
                  className="-ml-1 inline-flex size-11 items-center justify-center rounded-[10px] text-ink hover:bg-hover"
                >
                  <Menu size={20} aria-hidden />
                </button>
                <Link href="/" aria-label="Revora home" className="flex shrink-0 items-center gap-2 rounded-[8px]">
                  <RevoraMark size={24} />
                  <span className="text-[16px] font-semibold tracking-[-0.02em] text-ink">Revora</span>
                </Link>
              </>
            )}
            {desktop && <Breadcrumb pathname={pathname} />}

            <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
              {!desktop && (
                <button type="button" onClick={() => setPalette(true)} aria-label="Search or jump to" className="inline-flex size-11 items-center justify-center rounded-[10px] text-ink hover:bg-hover">
                  <Search size={18} aria-hidden />
                </button>
              )}
              <DataSourceBadge />
              {desktop && !bare && <ExperienceSwitch compact />}
              {!bare && <AccountLink />}
            </div>
          </div>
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
                className="fixed inset-y-0 left-0 z-50 flex w-[min(300px,86vw)] flex-col border-r border-hairline bg-sidebar pb-[max(12px,var(--safe-bottom))] pt-[max(8px,var(--safe-top))] shadow-[var(--shadow-3)]"
              >
                <div className="flex h-12 shrink-0 items-center justify-between pl-4 pr-2">
                  <Link href="/" aria-label="Revora home" className="flex items-center gap-2" onClick={() => setOpen(false)}>
                    <RevoraMark size={24} />
                    <span className="text-[16px] font-semibold tracking-[-0.02em] text-ink">Revora</span>
                  </Link>
                  <button type="button" onClick={closeDrawer} aria-label="Close navigation" className="inline-flex size-11 items-center justify-center rounded-[10px] text-muted hover:bg-hover hover:text-ink">
                    <X size={18} aria-hidden />
                  </button>
                </div>
                <SidebarNav pathname={pathname} collapsed={false} touch onNavigate={() => setOpen(false)} />
                <div className="shrink-0 space-y-1 border-t border-hairline px-3 pt-3">
                  <ExperienceSwitch className="mb-2 w-fit" />
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      startTour();
                    }}
                    className="flex h-11 w-full items-center gap-2.5 rounded-[10px] px-2.5 text-[15px] text-body hover:bg-hover"
                  >
                    <Compass size={17} aria-hidden /> Take the guided tour
                  </button>
                  <div className="flex items-center justify-between pl-2.5">
                    <span className="text-[15px] text-body">Appearance</span>
                    <ThemeToggle />
                  </div>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>

        <main id="main" tabIndex={-1} className="min-w-0 flex-1 pb-[var(--safe-bottom)] outline-none">
          <motion.div key={pathname} initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={fade}>
            {children}
          </motion.div>
        </main>
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      <Tour />
    </div>
  );
}

/** "Ontology / Relationships": where you are, in the toolbar, instead of on every page. */
function Breadcrumb({ pathname }: { pathname: string }) {
  const page = pageFor(pathname);
  if (!page) return null;
  const area = page.area;
  const showArea = area && area.id !== "overview";
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1.5 text-[13.5px]">
        {showArea && (
          <li className="flex shrink-0 items-center gap-1.5 text-muted">
            <Link href={area.pages[0].href} className="rounded-[6px] hover:text-ink">
              {area.label}
            </Link>
            <ChevronRight size={13} aria-hidden className="text-faint" />
          </li>
        )}
        <li className="truncate font-medium text-ink" aria-current="page">
          {page.label}
        </li>
      </ol>
    </nav>
  );
}

function SidebarSearch({ collapsed, onOpen }: { collapsed: boolean; onOpen: () => void }) {
  const shortcut = useShortcutLabel();
  return (
    <div className={cx("shrink-0 pb-2", collapsed ? "px-2.5" : "px-3")}>
      <button
        type="button"
        onClick={onOpen}
        aria-label={collapsed ? "Search" : undefined}
        aria-keyshortcuts="Meta+K Control+K /"
        title={collapsed ? `Search (${shortcut})` : undefined}
        className={cx(
          "flex h-8 w-full items-center gap-2 rounded-[8px] text-[13.5px] text-muted transition-colors duration-150 hover:bg-hover hover:text-ink",
          collapsed ? "justify-center" : "border border-hairline bg-panel px-2.5",
        )}
      >
        <Search size={15} aria-hidden className="shrink-0" />
        {!collapsed && (
          <>
            <span className="flex-1 text-left">Search</span>
            <kbd className="font-mono text-[11.5px] text-muted">
              {shortcut}
            </kbd>
          </>
        )}
      </button>
    </div>
  );
}

function SidebarNav({ pathname, collapsed, touch, onNavigate }: { pathname: string; collapsed: boolean; touch?: boolean; onNavigate?: () => void }) {
  return (
    <nav aria-label="Primary" className={cx("min-h-0 flex-1 overflow-y-auto overscroll-contain pb-3 [scrollbar-width:thin]", collapsed ? "px-2.5" : "px-3")}>
      {AREAS.map((a, gi) => (
        <div key={a.id} className={cx(gi > 0 && (collapsed ? "mt-2 border-t border-hairline pt-2" : "mt-4"))}>
          {a.id !== "overview" && !collapsed && <p className="px-2.5 pb-1 text-[12px] font-medium text-muted">{a.label}</p>}
          <ul className="space-y-px">
            {a.pages.map((p) => {
              const on = isActive(pathname, p.href);
              const Icon = PAGE_ICONS[p.href] ?? AREA_ICONS[a.id];
              return (
                <li key={p.href}>
                  <Link
                    href={p.href}
                    onClick={onNavigate}
                    aria-current={on ? "page" : undefined}
                    title={collapsed ? p.label : undefined}
                    className={cx(
                      "group relative flex items-center gap-2.5 rounded-[8px] transition-colors duration-150",
                      touch ? "h-11 px-2.5 text-[15px]" : "h-8 px-2.5 text-[14px]",
                      collapsed && "justify-center px-0",
                      on ? "bg-hover font-medium text-ink" : "text-body hover:bg-hover hover:text-ink",
                    )}
                  >
                    {on && <span aria-hidden className="absolute inset-y-1.5 -left-3 w-[2px] rounded-full bg-accent-fill" />}
                    <Icon size={16} strokeWidth={1.8} aria-hidden className={cx("shrink-0", on ? "text-accent" : "text-muted group-hover:text-ink")} />
                    <span className={cx("truncate", collapsed && "sr-only")}>{p.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function SidebarFooter({ collapsed }: { collapsed: boolean }) {
  const item = cx(
    "flex h-8 w-full items-center gap-2.5 rounded-[8px] text-[14px] text-body transition-colors duration-150 hover:bg-hover hover:text-ink",
    collapsed ? "justify-center" : "px-2.5",
  );
  return (
    <div className={cx("shrink-0 space-y-px border-t border-hairline py-2.5", collapsed ? "px-2.5" : "px-3")}>
      <button type="button" onClick={() => startTour()} aria-label="Take the guided tour" title={collapsed ? "Guided tour" : undefined} className={item}>
        <Compass size={16} strokeWidth={1.8} aria-hidden className="shrink-0 text-muted" />
        {!collapsed && <span>Guided tour</span>}
      </button>
      <div className={cx("flex items-center", collapsed ? "justify-center" : "justify-between pl-2.5")}>
        {!collapsed && <span className="text-[14px] text-body">Appearance</span>}
        <ThemeToggle />
      </div>
    </div>
  );
}
