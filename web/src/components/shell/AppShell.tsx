"use client";

import {
  Boxes,
  Cable,
  ChevronsLeft,
  ChevronsRight,
  GitCompareArrows,
  LayoutDashboard,
  Menu,
  Network,
  Radar,
  Settings2,
  Sigma,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import { RevoraMark } from "../brand/RevoraMark";
import { cx } from "../ui/cx";
import { CommandPalette, PaletteTrigger } from "./CommandPalette";
import { DataSourceBadge } from "./DataSourceBadge";
import { ThemeToggle } from "./ThemeToggle";

type NavItem = { href: string; label: string; icon: LucideIcon; hint: string };

export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Understand",
    items: [
      { href: "/", label: "Overview", icon: LayoutDashboard, hint: "What Revora shows and where to start" },
      { href: "/intelligence", label: "Intelligence", icon: Radar, hint: "Evidence-backed answers about incidents, apps and departments" },
    ],
  },
  {
    label: "Explore",
    items: [
      { href: "/explorer", label: "Ontology Explorer", icon: Network, hint: "Browse entities and follow their relationships" },
      { href: "/bridge", label: "Model Bridge", icon: Cable, hint: "How ontology classes map to Snowflake columns and Ossie metrics" },
    ],
  },
  {
    label: "Semantic models",
    items: [
      { href: "/studio", label: "Ossie Studio", icon: Boxes, hint: "Inspect and validate Apache Ossie models" },
      { href: "/studio/compare", label: "Model Compare", icon: GitCompareArrows, hint: "Find what changed between two models" },
      { href: "/semantic-views", label: "Semantic Views", icon: Sigma, hint: "Semantic views registered in Snowflake" },
    ],
  },
  {
    label: "Operate",
    items: [{ href: "/system", label: "System", icon: Settings2, hint: "Data source, constraints and data contract" }],
  },
];

export const NAV: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

export function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  if (href === "/studio") return pathname === "/studio" || pathname.startsWith("/studio/roundtrip");
  return pathname === href || pathname.startsWith(`${href}/`);
}

const RAIL_KEY = "revora-nav-collapsed";
const DESKTOP = "(min-width: 1024px)";

/* Rail preference lives in localStorage; read through an external store so SSR renders expanded. */
const railListeners = new Set<() => void>();
function subscribeRail(cb: () => void) {
  railListeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    railListeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}
function readRail(): boolean {
  try {
    return localStorage.getItem(RAIL_KEY) === "1";
  } catch {
    return false;
  }
}

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => true,
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";
  const desktop = useMedia(DESKTOP);
  const [open, setOpen] = useState(false);
  const collapsed = useSyncExternalStore(subscribeRail, readRail, () => false);
  const [palette, setPalette] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLElement>(null);

  const toggleRail = () => {
    try {
      localStorage.setItem(RAIL_KEY, collapsed ? "0" : "1");
    } catch {
      /* preference just isn't persisted */
    }
    railListeners.forEach((l) => l());
  };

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

  const rail = desktop && collapsed;
  const hidden = !desktop && !open;

  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded focus:bg-panel focus:px-3 focus:py-2 focus:shadow-elev-2">
        Skip to content
      </a>
      <aside
        ref={drawer}
        id="primary-nav"
        aria-label="Primary"
        inert={hidden}
        {...(!desktop && open ? { role: "dialog", "aria-modal": true } : {})}
        className={cx(
          "fixed inset-y-0 left-0 z-40 flex flex-col border-r border-hairline bg-bg pb-[max(12px,var(--safe-bottom))] pt-[max(12px,var(--safe-top))] lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0",
          "transition-[transform,width] duration-[var(--dur-slow)] ease-[var(--ease-out)]",
          rail ? "w-[64px] px-2" : "w-[256px] px-3",
          !desktop && (open ? "translate-x-0 shadow-elev-3" : "-translate-x-full"),
        )}
      >
        <div className={cx("mb-5 flex h-9 items-center", rail ? "justify-center" : "justify-between pl-2")}>
          <Link href="/" aria-label="Revora home" className="flex items-center gap-2 rounded-md" onClick={() => setOpen(false)}>
            <RevoraMark size={26} />
            {!rail && <span className="font-display text-[17px] font-semibold tracking-[-0.015em] text-ink">Revora</span>}
          </Link>
          {!desktop && (
            <button type="button" onClick={closeDrawer} aria-label="Close navigation" className="inline-flex size-11 items-center justify-center rounded-lg text-muted hover:bg-recessed hover:text-ink">
              <X size={18} aria-hidden />
            </button>
          )}
        </div>
        <nav className="min-h-0 flex-1 overflow-y-auto" aria-label="Workspaces">
          {NAV_GROUPS.map((g) => (
            <div key={g.label} className="mb-4">
              {rail ? (
                <div className="mx-auto mb-1.5 h-px w-6 bg-hairline" aria-hidden />
              ) : (
                <p className="mb-1 px-2 text-[11.5px] font-medium text-faint">{g.label}</p>
              )}
              <ul className="space-y-0.5">
                {g.items.map(({ href, label, icon: Icon, hint }) => {
                  const active = isActive(pathname, href);
                  return (
                    <li key={href}>
                      <Link
                        href={href}
                        onClick={() => setOpen(false)}
                        aria-current={active ? "page" : undefined}
                        aria-label={rail ? label : undefined}
                        title={rail ? `${label} — ${hint}` : hint}
                        className={cx(
                          "group relative flex items-center gap-2.5 rounded-lg text-[13.5px] transition-colors duration-[var(--dur)]",
                          desktop ? "h-9" : "h-11",
                          rail ? "justify-center" : "px-2.5",
                          active ? "bg-panel font-medium text-ink shadow-elev-1 ring-1 ring-hairline" : "text-body hover:bg-recessed hover:text-ink",
                        )}
                      >
                        <span
                          aria-hidden
                          className={cx(
                            "absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-accent transition-transform duration-[var(--dur)] ease-[var(--ease-out)]",
                            active ? "scale-y-100" : "scale-y-0",
                          )}
                        />
                        <Icon size={16} strokeWidth={1.75} aria-hidden className={active ? "text-accent" : "text-muted group-hover:text-ink"} />
                        {!rail && <span className="truncate">{label}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        {desktop && (
          <button
            type="button"
            onClick={toggleRail}
            aria-label={rail ? "Expand navigation" : "Collapse navigation"}
            aria-controls="primary-nav"
            aria-expanded={!rail}
            className={cx("mt-2 flex h-9 items-center gap-2 rounded-lg text-[12.5px] text-muted hover:bg-recessed hover:text-ink", rail ? "justify-center" : "px-2.5")}
          >
            {rail ? <ChevronsRight size={16} aria-hidden /> : <><ChevronsLeft size={16} aria-hidden /> Collapse</>}
          </button>
        )}
        {!rail && <p className="mt-2 px-2.5 text-[11.5px] leading-snug text-faint">Synthetic IT-operations data · read-only workspace</p>}
      </aside>
      {open && !desktop && (
        <div aria-hidden className="rv-fade fixed inset-0 z-30 bg-overlay" onClick={closeDrawer} />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-hairline bg-bg px-2 pl-[max(8px,var(--safe-left))] pr-[max(8px,var(--safe-right))] lg:h-12 lg:px-5">
          {!desktop && (
            <>
              <button
                ref={menuButton}
                type="button"
                onClick={() => setOpen(true)}
                aria-expanded={open}
                aria-controls="primary-nav"
                aria-label="Open navigation"
                className="inline-flex size-11 items-center justify-center rounded-lg text-ink hover:bg-recessed"
              >
                <Menu size={20} aria-hidden />
              </button>
              <Link href="/" aria-label="Revora home" className="mr-auto flex items-center gap-2">
                <RevoraMark size={22} />
                <span className="font-display text-[15.5px] font-semibold tracking-[-0.015em] text-ink">Revora</span>
              </Link>
            </>
          )}
          {desktop && <PaletteTrigger onOpen={() => setPalette(true)} />}
          <div className="ml-auto flex items-center gap-1.5">
            {!desktop && <PaletteTrigger compact onOpen={() => setPalette(true)} />}
            <DataSourceBadge />
            <ThemeToggle />
          </div>
        </header>
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 pb-[var(--safe-bottom)] outline-none">
          {children}
        </main>
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
    </div>
  );
}
