"use client";

import {
  AnimatePresence,
  MotionConfig,
  motion,
  useReducedMotion,
} from "motion/react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import {
  insightKind,
  useGraph,
  useIncidents,
  useIncidentSummary,
  useInsight,
  useNativeSummary,
} from "@/lib/api/hooks";
import type { EdgeOut, IncidentImpact, NodeOut } from "@/lib/api/types";

import {
  CommandPalette,
  Glass,
  Kicker,
  Mono,
  OrbitBar,
  ProvenanceMark,
  Storyline,
} from "./Chrome";
import { Constellation, Starfield, useLayout } from "./Constellation";
import {
  BlastBrief,
  EntityDetail,
  Failure,
  LineageBrief,
  Loading,
  MetricsBrief,
  PostureBrief,
} from "./Drawer";
import {
  CLASS_TONE,
  CHAPTERS,
  bestFit,
  isUnresolved,
  pathEdges,
  type ChapterId,
  type Rect,
  type Pos,
} from "./model";

const EMPTY_NODES: NodeOut[] = [];
const EMPTY_EDGES: EdgeOut[] = [];

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) =>
      setSize({
        w: Math.round(e.contentRect.width),
        h: Math.round(e.contentRect.height),
      }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

export function Observatory({ fontClass }: { fontClass: string }) {
  const reduced = useReducedMotion() ?? false;
  const router = useRouter();
  const [chapter, setChapter] = useState<ChapterId>("posture");
  const [picked, setPicked] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [palette, setPalette] = useState(false);
  const [replay, setReplay] = useState(0);

  /* live data */
  const summary = useIncidentSummary();
  const nativeEnabled = summary.data?.provenance.source === "snowflake";
  const native = useNativeSummary(nativeEnabled);
  const graph = useGraph(500);
  const incidents = useIncidents();

  const nodes = graph.data?.nodes ?? EMPTY_NODES;
  const edges = graph.data?.edges ?? EMPTY_EDGES;
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const positions = useLayout(nodes, edges);

  // Blast-radius chapter traces the oldest unresolved critical incident in the live list.
  const blastTarget = useMemo(() => {
    if (!incidents.data) return undefined;
    const crit = incidents.data.incidents
      .filter(
        (i) => i.unresolved && (i.severity ?? "").toUpperCase() === "CRITICAL",
      )
      .sort((a, b) => (a.opened_at ?? "").localeCompare(b.opened_at ?? ""));
    const id = crit
      .map((i) => `Incident:${i.incident_id}`)
      .find((x) => byId.has(x));
    return id ?? null;
  }, [incidents.data, byId]);

  const selectedId =
    picked ?? (chapter === "blast" ? (blastTarget ?? null) : null);
  const selected = selectedId ? byId.get(selectedId) : undefined;
  const kind = selected ? insightKind(selected.class_name) : null;
  const insight = useInsight<IncidentImpact>(
    kind,
    selected ? selected.id : null,
  ); // same cache key the drawer reads
  const impact = useMemo(() => pathEdges(insight.data?.paths), [insight.data]);

  const goChapter = useCallback((c: ChapterId) => {
    setChapter(c);
    setPicked(null);
    setReplay((r) => r + 1);
  }, []);
  const select = useCallback((id: string | null) => {
    setPicked(id);
    setReplay((r) => r + 1);
  }, []);
  const closeDetail = () => {
    setPicked(null);
    if (chapter === "blast") setChapter("posture");
  };

  /* keyboard: ⌘K palette, Escape clears */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      } else if (e.key === "Escape" && !palette) {
        setPicked(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [palette]);

  /* what the chapter (or the selection) lights up */
  const datasetIds = useMemo(() => {
    const objects = new Set([
      ...(summary.data?.provenance.objects ?? []),
      ...(native.data?.provenance.objects ?? []),
    ]);
    return new Set(
      nodes.filter((n) => objects.has(n.source_table)).map((n) => n.id),
    );
  }, [nodes, summary.data, native.data]);

  const highlight = useMemo<Set<string> | null>(() => {
    if (selected) {
      const s = new Set([selected.id]);
      if (impact.length) impact.forEach((e) => (s.add(e.from), s.add(e.to)));
      else
        edges.forEach((e) =>
          e.source === selected.id
            ? s.add(e.target)
            : e.target === selected.id
              ? s.add(e.source)
              : null,
        );
      return s;
    }
    if (chapter === "metrics" || chapter === "lineage")
      return datasetIds.size ? datasetIds : null;
    return null;
  }, [selected, impact, edges, chapter, datasetIds]);

  /* camera: frame the lit set inside the free area between the glass panels */
  const [stageRef, size] = useSize<HTMLDivElement>();
  const focusPoints = useMemo(() => {
    const ids = new Set(highlight ?? nodes.map((n) => n.id));
    if (chapter === "metrics" && !selected) {
      // include the applications those incidents affect, so the story has context
      edges.forEach(
        (e) =>
          ids.has(e.source) && e.property === "affects" && ids.add(e.target),
      );
    }
    return [...ids]
      .map((id) => positions.get(id))
      .filter((p): p is Pos => Boolean(p));
  }, [highlight, nodes, edges, positions, chapter, selected]);
  const hasSelection = Boolean(selected);

  /* measure the overlay panels, so the camera frames only what is actually visible */
  const rootRef = useRef<HTMLDivElement>(null);
  const [regions, setRegions] = useState<Rect[] | null>(null);
  useLayoutEffect(() => {
    const root = rootRef.current;
    const stage = stageRef.current;
    if (!root || !stage) return;
    const M = 16; // margin to the stage edge
    const G = 18; // gap to a panel
    const measure = () => {
      const s = stage.getBoundingClientRect();
      const w = s.width;
      const h = s.height;
      const rect = (key: string): Rect | null => {
        const el = root.querySelector(`[data-o-panel="${key}"]`);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const box = { left: r.left - s.left, top: r.top - s.top, right: r.right - s.left, bottom: r.bottom - s.top };
        // only panels floating over the stage matter (on narrow screens they stack outside it)
        return box.right > 0 && box.left < w && box.bottom > 0 && box.top < h && r.width > 0 ? box : null;
      };
      const base: Rect = { left: M, top: M, right: w - M, bottom: h - M };
      const nav = rect("nav");
      const drawer = rect("drawer");
      const rail = rect("rail");
      const head = rect("headline");
      if (nav) base.top = Math.max(base.top, nav.bottom + G);
      if (drawer) base.right = Math.min(base.right, drawer.left - G);
      if (rail) base.bottom = Math.min(base.bottom, rail.top - G);
      // the headline sits in the top-left corner: frame either below it or beside it, whichever is larger
      const next = head
        ? [
            { ...base, top: Math.max(base.top, head.bottom + G) },
            { ...base, left: Math.max(base.left, head.right + G) },
          ]
        : [base];
      setRegions((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(stage);
    root.querySelectorAll("[data-o-panel]").forEach((el) => ro.observe(el));
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [stageRef, size?.w, size?.h]);

  const camera = useMemo(() => {
    if (!size || !regions) return { x: 0, y: 0, k: 1 };
    // cap zoom: a 3–4 node trace should read as a close-up, not fill the screen
    return bestFit(focusPoints, size.w, size.h, regions, hasSelection ? 1.25 : 1.15);
  }, [focusPoints, size, regions, hasSelection]);

  const impactTone =
    selected?.class_name === "Incident" ? "var(--o-rose)" : "var(--o-cyan)";
  const m = summary.data?.metrics;
  const classCounts = useMemo(() => {
    const c = new Map<string, number>();
    nodes.forEach((n) => c.set(n.class_name, (c.get(n.class_name) ?? 0) + 1));
    return c;
  }, [nodes]);
  const openIncidents = nodes.filter(
    (n) => n.class_name === "Incident" && isUnresolved(n),
  ).length;

  const notes: Partial<Record<ChapterId, string>> = {
    posture: m
      ? `${m.unresolved_incidents} open across ${nodes.length || "…"} entities`
      : undefined,
    blast: blastTarget
      ? `Trace ${blastTarget.split(":")[1]} through the estate`
      : undefined,
    metrics: native.data
      ? native.data.reconciliation.equal
        ? "Semantic view = CORE, reconciled"
        : "Engines disagree"
      : undefined,
  };

  return (
    <MotionConfig reducedMotion="user">
      <div
        ref={rootRef}
        data-concept="observatory"
        className={`${fontClass} relative flex min-h-dvh flex-col overflow-x-hidden bg-[var(--o-bg)] font-(family-name:--font-o-ui) text-[color:var(--o-body)] antialiased lg:h-dvh lg:overflow-hidden`}
      >
        {/* atmosphere */}
        <div
          className="pointer-events-none absolute inset-0"
          aria-hidden="true"
          style={{
            background:
              "radial-gradient(60% 50% at 38% 42%, color-mix(in oklab, var(--o-violet) 13%, transparent), transparent 70%), radial-gradient(40% 40% at 70% 70%, color-mix(in oklab, var(--o-cyan) 8%, transparent), transparent 70%), radial-gradient(120% 90% at 50% 120%, var(--o-bg-2), transparent 60%)",
          }}
        />
        {size && <Starfield reduced={reduced} />}

        <OrbitBar
          onOverview={() => goChapter("posture")}
          onCommand={() => setPalette(true)}
        />

        <main
          className="relative z-10 flex flex-1 flex-col lg:block"
          aria-label="Revora observatory"
        >
          {/* headline */}
          <Glass
            aria-labelledby="o-headline"
            data-o-panel="headline"
            className="order-1 mx-3 mt-3 p-5 lg:absolute lg:left-6 lg:top-24 lg:z-20 lg:mx-0 lg:mt-0 lg:w-[340px]"
          >
            <Kicker>IT operations · semantic intelligence</Kicker>
            {summary.isPending && (
              <Loading label="Reading the governed incident metrics…" />
            )}
            {summary.isError && (
              <Failure
                title="Incident summary unavailable"
                error={summary.error}
              />
            )}
            {m && (
              <motion.h1
                id="o-headline"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                className="mt-2 text-[36px] leading-[1] tracking-[-0.01em] text-[color:var(--o-ink)] font-(family-name:--font-o-display)"
              >
                {m.unresolved_incidents} incident
                {m.unresolved_incidents === 1 ? "" : "s"} open
                <span className="text-[color:var(--o-faint)]"> · </span>
                <em
                  style={{
                    color: m.unresolved_critical_incidents
                      ? "var(--o-rose)"
                      : "var(--o-mint)",
                    textShadow: m.unresolved_critical_incidents
                      ? "0 0 24px var(--o-glow-rose)"
                      : undefined,
                  }}
                >
                  {m.unresolved_critical_incidents} critical
                </em>
              </motion.h1>
            )}
            {!m && !summary.isPending && (
              <h1 id="o-headline" className="sr-only">
                Revora observatory
              </h1>
            )}
            {graph.data && (
              <p className="mt-3 text-[13px] leading-relaxed text-[color:var(--o-body)]">
                {nodes.length} entities and {edges.length} relationships in the
                live ontology
                {openIncidents
                  ? `; ${openIncidents} unresolved incident${openIncidents === 1 ? "" : "s"} pulse below.`
                  : "."}
              </p>
            )}
            {nodes.length > 0 && (
              <ul
                className="mt-3 flex flex-wrap gap-x-3 gap-y-1"
                aria-label="Legend"
              >
                {Object.entries(CLASS_TONE)
                  .filter(([cls]) => classCounts.has(cls))
                  .map(([cls, t]) => (
                    <li
                      key={cls}
                      className="inline-flex items-center gap-1.5 text-[11.5px] text-[color:var(--o-muted)]"
                    >
                      <span
                        className="size-1.5 rounded-full"
                        style={{
                          background: t.color,
                          boxShadow: `0 0 6px ${t.color}`,
                        }}
                        aria-hidden="true"
                      />
                      {t.label}{" "}
                      <Mono className="text-[color:var(--o-faint)]">
                        {classCounts.get(cls)}
                      </Mono>
                    </li>
                  ))}
                <li className="inline-flex items-center gap-1.5 text-[11.5px] text-[color:var(--o-muted)]">
                  <span
                    className="size-1.5 rounded-full"
                    style={{
                      background: "var(--o-rose)",
                      boxShadow: "0 0 6px var(--o-rose)",
                    }}
                    aria-hidden="true"
                  />
                  critical
                </li>
              </ul>
            )}
            <div className="mt-4 border-t border-[color:var(--o-line)] pt-3">
              <ProvenanceMark provenance={summary.data?.provenance} />
              {graph.data && graph.data.provenance.source !== summary.data?.provenance.source && (
                <div className="mt-2">
                  <Kicker className="mb-1">Graph source</Kicker>
                  <ProvenanceMark provenance={graph.data.provenance} compact />
                </div>
              )}
              {graph.data?.truncated && (
                <p className="mt-2 text-[11px] text-[color:var(--o-amber)]">Graph truncated by the server limit.</p>
              )}
            </div>
          </Glass>

          {/* constellation */}
          <div
            ref={stageRef}
            className="relative order-2 mt-3 h-[62vh] min-h-[360px] lg:absolute lg:inset-0 lg:mt-0 lg:h-auto"
          >
            {size && nodes.length > 0 && (
              <Constellation
                nodes={nodes}
                edges={edges}
                positions={positions}
                width={size.w}
                height={size.h}
                camera={camera}
                highlight={highlight}
                impact={impact}
                impactTone={impactTone}
                playKey={`${selectedId}:${replay}`}
                selectedId={selectedId}
                hoverId={hoverId}
                reduced={reduced}
                onSelect={select}
                onHover={setHoverId}
              />
            )}
            {(graph.isPending ||
              graph.isError ||
              (graph.data && nodes.length === 0)) && (
              <div className="absolute inset-0 flex items-center justify-center p-6">
                <Glass className="max-w-[360px] p-5 text-center">
                  {graph.isPending && (
                    <Loading label="Charting the ontology constellation…" />
                  )}
                  {graph.isError && (
                    <Failure
                      title="The live graph could not be read"
                      error={graph.error}
                    />
                  )}
                  {graph.data && nodes.length === 0 && (
                    <p className="text-[13px]">
                      The live graph returned no entities.
                    </p>
                  )}
                </Glass>
              </div>
            )}
          </div>

          {/* detail drawer */}
          <Glass
            as="aside"
            aria-label={
              selected
                ? `Details for ${selected.label}`
                : `${CHAPTERS.find((c) => c.id === chapter)?.title} briefing`
            }
            strong
            data-o-panel="drawer"
            className="order-4 mx-3 mt-3 overflow-hidden lg:absolute lg:bottom-[134px] lg:right-6 lg:top-24 lg:z-20 lg:mx-0 lg:mt-0 lg:w-[420px]"
          >
            <div className="h-full overflow-y-auto overscroll-contain p-5 [scrollbar-color:var(--o-line-strong)_transparent] [scrollbar-width:thin]">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={selected ? `e:${selected.id}` : `c:${chapter}`}
                  initial={reduced ? false : { opacity: 0, x: 14 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, x: -10 }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                >
                  {selected ? (
                    <EntityDetail
                      node={selected}
                      onSelect={select}
                      onClose={closeDetail}
                      onReplay={() => setReplay((r) => r + 1)}
                    />
                  ) : chapter === "posture" ? (
                    <PostureBrief
                      summary={summary.data}
                      nodes={nodes}
                      onSelect={select}
                    />
                  ) : chapter === "blast" ? (
                    <BlastBrief
                      hasTarget={
                        blastTarget === undefined ? null : Boolean(blastTarget)
                      }
                    />
                  ) : chapter === "metrics" ? (
                    <MetricsBrief
                      summary={summary.data}
                      native={native}
                      nativeEnabled={nativeEnabled}
                    />
                  ) : (
                    <LineageBrief />
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          </Glass>

          {/* storyline rail */}
          <div data-o-panel="rail" className="order-3 mx-3 mt-3 lg:absolute lg:bottom-6 lg:left-6 lg:right-6 lg:z-20 lg:mx-0 lg:mt-0">
            <Storyline chapter={chapter} onChapter={goChapter} notes={notes} />
          </div>
          <div className="order-5 h-6 lg:hidden" aria-hidden="true" />
        </main>

        <CommandPalette
          open={palette}
          onClose={() => setPalette(false)}
          nodes={nodes}
          onChapter={goChapter}
          onSelect={select}
          onNavigate={(href) => router.push(href)}
        />
      </div>
    </MotionConfig>
  );
}
