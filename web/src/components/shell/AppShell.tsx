"use client";

import { Boxes, Cable, GitCompareArrows, LayoutDashboard, Network, Radar, Settings2, Sigma } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";

import { cx } from "../ui/cx";
import { DataSourceBadge } from "./DataSourceBadge";
import { ThemeToggle } from "./ThemeToggle";

export const NAV = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/explorer", label: "Ontology Explorer", icon: Network },
  { href: "/bridge", label: "Model Bridge", icon: Cable },
  { href: "/intelligence", label: "Intelligence", icon: Radar },
  { href: "/studio", label: "Ossie Studio", icon: Boxes },
  { href: "/studio/compare", label: "Model Compare", icon: GitCompareArrows },
  { href: "/semantic-views", label: "Semantic Views", icon: Sigma },
  { href: "/system", label: "System", icon: Settings2 },
] as const;

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  if (href === "/studio") return pathname === "/studio" || pathname.startsWith("/studio/roundtrip");
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  return (
    <div className="flex min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-panel focus:px-3 focus:py-2">
        Skip to content
      </a>
      <aside
        className={cx(
          "fixed inset-y-0 left-0 z-40 w-[232px] border-r border-hairline bg-bg px-3 py-4 transition-transform duration-150 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
        aria-label="Primary"
      >
        <Link href="/" className="mb-6 flex items-center gap-2 px-2" onClick={() => setOpen(false)}>
          <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden>
            <rect x="1" y="1" width="20" height="20" rx="5" fill="var(--text)" />
            <path d="M7 15V7h4.2a2.6 2.6 0 0 1 0 5.2H7m4.2 0L15 15" stroke="var(--bg)" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="font-display text-[16px] font-semibold tracking-[-0.01em] text-ink">Revora</span>
        </Link>
        <nav>
          <ul className="space-y-0.5">
            {NAV.map(({ href, label, icon: Icon }) => {
              const active = isActive(pathname, href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={() => setOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={cx(
                      "flex h-8 items-center gap-2.5 rounded-[6px] px-2 text-[13px] transition-colors duration-150",
                      active ? "bg-accent-soft font-medium text-accent" : "text-body hover:bg-recessed hover:text-ink",
                    )}
                  >
                    <Icon size={15} aria-hidden />
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <p className="absolute bottom-4 left-5 right-5 text-[11px] leading-snug text-faint">
          Enterprise semantic intelligence · synthetic IT-operations data
        </p>
      </aside>
      {open && <button aria-label="Close navigation" className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setOpen(false)} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-12 items-center justify-between gap-3 border-b border-hairline bg-bg/90 px-4 backdrop-blur lg:px-6">
          <button type="button" className="rounded px-2 py-1 text-[13px] text-body hover:bg-recessed lg:hidden" onClick={() => setOpen(true)} aria-expanded={open}>
            Menu
          </button>
          <div className="hidden text-[12px] text-muted lg:block">Read-only workspace · no SQL execution from the browser</div>
          <div className="flex items-center gap-2">
            <DataSourceBadge />
            <ThemeToggle />
          </div>
        </header>
        <main id="main" className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
