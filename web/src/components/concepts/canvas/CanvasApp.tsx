"use client";

import clsx from "clsx";
import { ArrowLeft, Search } from "lucide-react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ComponentType, type KeyboardEvent } from "react";

import { useIncidentSummary } from "@/lib/api/hooks";

import { CommandPalette, type PaletteTile } from "./CommandPalette";
import { fontVars } from "./fonts";
import { OntologyLens } from "./OntologyLens";
import { BlastDetail, BlastTile, GovernedDetail, GovernedTile, ModelsDetail, ModelsTile, OntologyTile, PostureDetail, PostureTile, SourceDetail, SourceTile } from "./tiles";
import { FOCUS_RING, GRADIENT, Kbd, LIFT_SHADOW, SourceChip, trapTab, useCanvasMotion } from "./ui";

type TileId = "posture" | "ontology" | "governed" | "models" | "blast" | "source";

type TileDef = PaletteTile & {
  id: TileId;
  span: string;
  Compact: ComponentType;
  subtitle: string;
};

const TILES: TileDef[] = [
  {
    id: "posture",
    title: "Posture",
    blurb: "Unresolved incidents and severity mix",
    subtitle: "SERVICE_HEALTH_V2 metrics computed on CORE.INCIDENTS, with every incident and definition.",
    span: "min-h-[400px] md:col-span-2 xl:col-span-2 xl:row-span-2 xl:min-h-0",
    Compact: PostureTile,
  },
  {
    id: "ontology",
    title: "Ontology lens",
    blurb: "Department → Application → Cloud resource",
    subtitle: "Pivot the live ontology instances by column. Select any entity to light its connected chain.",
    span: "min-h-[340px] md:col-span-2 xl:col-span-3 xl:row-span-2 xl:min-h-0",
    Compact: OntologyTile,
  },
  {
    id: "governed",
    title: "Governed metrics",
    blurb: "Native semantic view vs CORE agreement",
    subtitle: "SERVICE_HEALTH_V2 evaluated natively by Snowflake, reconciled metric by metric with the CORE SQL answer.",
    span: "min-h-[220px] xl:col-span-1 xl:min-h-0",
    Compact: GovernedTile,
  },
  {
    id: "models",
    title: "Model health",
    blurb: "Apache Ossie models and validation",
    subtitle: "Every Ossie model in Git, captures and the Snowflake registry, with validation status and the semantic views in Snowflake.",
    span: "min-h-[220px] xl:col-span-1 xl:min-h-0",
    Compact: ModelsTile,
  },
  {
    id: "blast",
    title: "Blast radius",
    blurb: "Impact of the most severe open incident",
    subtitle: "What each open incident touches: applications, resources and owning departments, with evidence for every hop.",
    span: "min-h-[230px] md:col-span-2 xl:col-span-3 xl:min-h-0",
    Compact: BlastTile,
  },
  {
    id: "source",
    title: "Data source",
    blurb: "Provenance and Snowflake query IDs",
    subtitle: "Where every number on this canvas comes from: objects read, query IDs and freshness, per endpoint.",
    span: "min-h-[200px] md:col-span-2 xl:col-span-3 xl:min-h-0",
    Compact: SourceTile,
  },
];

const TABS = [
  { href: "/concepts/canvas", label: "Overview", current: true },
  { href: "/intelligence", label: "Intelligence" },
  { href: "/explorer", label: "Ontology" },
  { href: "/studio", label: "Semantic models" },
  { href: "/semantic-views", label: "Governance" },
];

/* ── Expanded tile ↔ URL hash (so browser Back collapses a tile) ───────── */

function subscribeHash(cb: () => void) {
  window.addEventListener("hashchange", cb);
  window.addEventListener("popstate", cb);
  return () => {
    window.removeEventListener("hashchange", cb);
    window.removeEventListener("popstate", cb);
  };
}

function setHash(hash: string, mode: "push" | "replace") {
  const url = `${window.location.pathname}${window.location.search}${hash}`;
  if (mode === "push") window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

export function CanvasApp() {
  const { spring, reduce } = useCanvasMotion();
  const hash = useSyncExternalStore(subscribeHash, () => window.location.hash, () => "");
  const expanded = TILES.find((t) => hash === `#tile-${t.id}`)?.id ?? null;
  const pushed = useRef(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [lensSel, setLensSel] = useState<string | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const prevExpanded = useRef<TileId | null>(null);
  const summary = useIncidentSummary();

  const openTile = useCallback((id: string) => {
    const already = TILES.some((t) => window.location.hash === `#tile-${t.id}`);
    if (!already) pushed.current = true;
    setHash(`#tile-${id}`, already ? "replace" : "push");
  }, []);

  const closeTile = useCallback(() => {
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
    } else {
      setHash("", "replace");
    }
  }, []);

  const openPalette = useCallback(() => {
    returnFocus.current = document.activeElement as HTMLElement | null;
    setPaletteOpen(true);
  }, []);

  const closePalette = useCallback((restore = true) => {
    setPaletteOpen(false);
    if (restore) {
      const el = returnFocus.current;
      window.requestAnimationFrame(() => el?.focus());
    }
  }, []);

  /* ⌘K / Ctrl+K toggles the palette anywhere on the canvas. */
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (paletteOpen) closePalette();
        else openPalette();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paletteOpen, openPalette, closePalette]);

  /* Return focus to the tile that was expanded. */
  useEffect(() => {
    const prev = prevExpanded.current;
    prevExpanded.current = expanded;
    if (!expanded && prev) {
      if (pushed.current) pushed.current = false;
      window.requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-tile="${prev}"]`)?.focus());
    }
  }, [expanded]);

  const selectEntity = useCallback(
    (id: string) => {
      setLensSel(id);
      closePalette(window.location.hash === "#tile-ontology");
      openTile("ontology");
    },
    [closePalette, openTile],
  );

  const runTile = useCallback(
    (id: string) => {
      closePalette(window.location.hash === `#tile-${id}`);
      openTile(id);
    },
    [closePalette, openTile],
  );

  const traceInLens = useCallback(
    (id: string) => {
      setLensSel(id);
      openTile("ontology");
    },
    [openTile],
  );

  const current = TILES.find((t) => t.id === expanded) ?? null;

  return (
    <div data-concept="canvas" className={clsx(fontVars, "relative min-h-dvh font-[family-name:var(--cv-font-ui)] antialiased")}>
      {/* Ambient wash: the signature gradient, barely there. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[420px] opacity-70" style={{ background: `radial-gradient(60% 100% at 15% 0%, var(--c-indigo-soft), transparent 70%), radial-gradient(50% 90% at 85% 0%, var(--c-magenta-soft), transparent 70%)` }} />

      <a href="#cv-main" className={clsx("sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[70] focus:rounded-full focus:bg-[var(--c-surface)] focus:px-3 focus:py-1.5 focus:text-[color:var(--c-ink)]", FOCUS_RING)}>
        Skip to canvas
      </a>

      <TopBar onPalette={openPalette} inert={expanded !== null || paletteOpen} />

      <LayoutGroup>
        <main id="cv-main" inert={expanded !== null || paletteOpen} className="relative mx-auto w-full max-w-[1440px] px-4 pb-16 pt-6 md:px-8">
          <header className="mb-6 flex flex-wrap items-end gap-4">
            <div className="min-w-0">
              <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-[color:var(--c-muted)]">IT operations · Overview</p>
              <h1 className="mt-1 font-[family-name:var(--cv-font-display)] text-[28px] font-semibold tracking-[-0.025em] text-[color:var(--c-ink)] md:text-[32px]">
                Operational intelligence, on one canvas
              </h1>
            </div>
            <div className="ml-auto flex items-center gap-3">
              {summary.data && <SourceChip provenance={summary.data.provenance} />}
              <span className="hidden items-center gap-1.5 text-[12px] text-[color:var(--c-muted)] md:flex">
                Press <Kbd>⌘</Kbd>
                <Kbd>K</Kbd> to search or jump
              </span>
            </div>
          </header>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:auto-rows-[200px] xl:grid-cols-6">
            {TILES.map((t, i) => (
              <motion.button
                key={t.id}
                type="button"
                layoutId={`cv-tile-${t.id}`}
                data-tile={t.id}
                onClick={() => openTile(t.id)}
                aria-label={`${t.title}: open focused view`}
                aria-describedby={`cv-tile-${t.id}-body`}
                initial={reduce ? false : { opacity: 0, y: 14, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1, transition: reduce ? spring : { ...spring, delay: 0.04 * i } }}
                whileHover={reduce ? undefined : { y: -3 }}
                whileTap={reduce ? undefined : { scale: 0.985 }}
                transition={spring}
                className={clsx(
                  "group relative flex min-w-0 flex-col overflow-hidden border border-[color:var(--c-line)] bg-[var(--c-surface)] p-5 text-left",
                  "shadow-[0_1px_2px_var(--c-shadow),0_8px_24px_-14px_var(--c-shadow-strong)] transition-shadow duration-200 hover:shadow-[0_2px_6px_var(--c-shadow),0_28px_56px_-24px_var(--c-shadow-strong)]",
                  FOCUS_RING,
                  t.span,
                )}
                style={{ borderRadius: 24 }}
              >
                {t.id === "posture" && <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-1" style={{ background: GRADIENT }} />}
                <div id={`cv-tile-${t.id}-body`} className="flex min-h-0 w-full min-w-0 flex-1 flex-col">
                  <t.Compact />
                </div>
              </motion.button>
            ))}
          </div>

          <footer className="mt-10 flex flex-wrap items-center gap-2 text-[12px] text-[color:var(--c-muted)]">
            <span className="rounded-full border border-[color:var(--c-line)] bg-[var(--c-surface)] px-2 py-0.5 font-medium">Concept C · Canvas</span>
            Design prototype running on the same live API as the product. Every number comes from an endpoint; nothing is mocked.
          </footer>
        </main>

        <AnimatePresence>
          {current && (
            <ExpandedTile key={current.id} tile={current} onClose={closeTile} inert={paletteOpen}>
              {current.id === "posture" && <PostureDetail />}
              {current.id === "ontology" && <OntologyLens selected={lensSel} onSelect={setLensSel} />}
              {current.id === "governed" && <GovernedDetail />}
              {current.id === "models" && <ModelsDetail />}
              {current.id === "blast" && <BlastDetail onTrace={traceInLens} />}
              {current.id === "source" && <SourceDetail />}
            </ExpandedTile>
          )}
        </AnimatePresence>
      </LayoutGroup>

      <AnimatePresence>
        {paletteOpen && <CommandPalette onClose={() => closePalette()} tiles={TILES} onOpenTile={runTile} onSelectEntity={selectEntity} />}
      </AnimatePresence>
    </div>
  );
}

/* ── Top bar ───────────────────────────────────────────────────────────── */

function TopBar({ onPalette, inert }: { onPalette: () => void; inert: boolean }) {
  const { spring } = useCanvasMotion();
  return (
    <header
      inert={inert}
      className="sticky top-0 z-40 border-b border-[color:var(--c-line)]"
      style={{ background: "color-mix(in oklab, var(--c-bg) 78%, transparent)", backdropFilter: "saturate(1.6) blur(14px)" }}
    >
      <div className="mx-auto flex h-14 w-full max-w-[1440px] items-center gap-3 px-4 md:px-8">
        <Link href="/concepts" className={clsx("flex shrink-0 items-center gap-2 rounded-[10px]", FOCUS_RING)} aria-label="Revora, design concepts index">
          <span aria-hidden className="size-6 rounded-[8px]" style={{ background: GRADIENT, boxShadow: "inset 0 0 0 1px color-mix(in oklab, var(--c-surface) 30%, transparent)" }} />
          <span className="font-[family-name:var(--cv-font-display)] text-[15px] font-semibold tracking-[-0.02em] text-[color:var(--c-ink)]">Revora</span>
        </Link>
        <span aria-hidden className="hidden text-[color:var(--c-faint)] sm:inline">/</span>
        <span className="hidden truncate text-[13px] font-medium text-[color:var(--c-body)] sm:inline">IT Operations</span>

        <nav aria-label="Product areas" className="ml-4 hidden min-w-0 lg:block">
          <ul className="flex items-center gap-0.5">
            {TABS.map((t) => (
              <li key={t.href}>
                <Link
                  href={t.href}
                  aria-current={t.current ? "page" : undefined}
                  className={clsx("relative block rounded-full px-3 py-1.5 text-[13px] font-medium", FOCUS_RING, t.current ? "text-[color:var(--c-ink)]" : "text-[color:var(--c-muted)] hover:text-[color:var(--c-ink)]")}
                >
                  {t.current && <motion.span layoutId="cv-tab" transition={spring} className="absolute inset-0 rounded-full bg-[var(--c-surface)]" style={{ boxShadow: "0 0 0 1px var(--c-line), 0 1px 2px var(--c-shadow)" }} />}
                  <span className="relative">{t.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <button
          type="button"
          onClick={onPalette}
          aria-keyshortcuts="Meta+K Control+K"
          aria-haspopup="dialog"
          className={clsx(
            "ml-auto flex h-9 items-center gap-2 rounded-full border border-[color:var(--c-line)] bg-[var(--c-surface)] pl-3 pr-1.5 text-[13px] text-[color:var(--c-muted)] shadow-[0_1px_2px_var(--c-shadow)] hover:border-[color:var(--c-line-strong)] md:w-[300px]",
            FOCUS_RING,
          )}
        >
          <Search className="size-4" aria-hidden />
          <span className="hidden sm:inline">Search or jump to…</span>
          <span className="sr-only sm:hidden">Open command palette</span>
          <span className="ml-auto flex items-center gap-0.5">
            <Kbd>⌘</Kbd>
            <Kbd>K</Kbd>
          </span>
        </button>
      </div>
    </header>
  );
}

/* ── Focused view ──────────────────────────────────────────────────────── */

function ExpandedTile({ tile, onClose, inert, children }: { tile: TileDef; onClose: () => void; inert: boolean; children: React.ReactNode }) {
  const { spring, reduce } = useCanvasMotion();
  const ref = useRef<HTMLElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    backRef.current?.focus({ preventScroll: true });
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    trapTab(e, ref.current);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-center p-2 md:p-6 xl:px-10 xl:py-8" onKeyDown={onKeyDown} inert={inert}>
      <motion.div
        aria-hidden
        className="absolute inset-0"
        style={{ background: "color-mix(in oklab, var(--c-bg) 70%, transparent)", backdropFilter: "blur(10px)" }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={reduce ? { duration: 0 } : { duration: 0.2 }}
        onClick={onClose}
      />
      <motion.section
        ref={ref}
        layoutId={`cv-tile-${tile.id}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`cv-x-${tile.id}-title`}
        aria-describedby={`cv-x-${tile.id}-sub`}
        transition={spring}
        className="relative flex w-full max-w-[1360px] flex-col overflow-hidden border border-[color:var(--c-line)] bg-[var(--c-bg)]"
        style={{ borderRadius: 28, boxShadow: LIFT_SHADOW }}
      >
        <div className="flex flex-wrap items-start gap-3 border-b border-[color:var(--c-line)] bg-[var(--c-surface)] px-4 py-4 md:px-6">
          <button
            ref={backRef}
            type="button"
            onClick={onClose}
            className={clsx("inline-flex items-center gap-1.5 rounded-full border border-[color:var(--c-line)] bg-[var(--c-surface)] py-1.5 pl-2 pr-3 text-[13px] font-medium text-[color:var(--c-ink)] hover:bg-[var(--c-surface-2)]", FOCUS_RING)}
          >
            <ArrowLeft className="size-4" aria-hidden /> Canvas
          </button>
          <div className="min-w-0 flex-1">
            <h2 id={`cv-x-${tile.id}-title`} className="font-[family-name:var(--cv-font-display)] text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[color:var(--c-ink)]">
              {tile.title}
            </h2>
            <p id={`cv-x-${tile.id}-sub`} className="mt-0.5 text-[13px] text-[color:var(--c-body)]">
              {tile.subtitle}
            </p>
          </div>
          <span className="hidden items-center gap-1.5 text-[12px] text-[color:var(--c-muted)] md:flex">
            <Kbd>Esc</Kbd> to return
          </span>
        </div>
        <motion.div
          className="min-h-0 flex-1 overflow-y-auto p-4 md:p-6"
          initial={reduce ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: { duration: 0.08 } }}
          transition={reduce ? { duration: 0 } : { ...spring, delay: 0.08 }}
        >
          {children}
        </motion.div>
      </motion.section>
    </div>
  );
}
