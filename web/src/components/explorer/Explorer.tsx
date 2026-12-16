"use client";

import { Panel } from "@xyflow/react";
import { ChevronDown, ChevronUp, Columns3, Crosshair, List, Maximize2, Minimize2, Minus, Network, Plus, RotateCcw, SlidersHorizontal, Sparkles, X } from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import { fetchNeighborhood, fetchPath, useGraph, useInferences, useInsight, useOntology } from "@/lib/api/hooks";
import type { IncidentImpact, Inferences, NodeOut } from "@/lib/api/types";
import { useExperience } from "@/lib/experience";
import { findingSummary, orderFindings, severityTone } from "@/lib/graph/findings";
import { impactSequence } from "@/lib/graph/impact";
import { inferredEdges } from "@/lib/graph/inferred";
import { CLASS_MEANING, classCounts, mapExample, relationshipCounts } from "@/lib/graph/legend";
import { alertText, applyMode, GRAPH_MODES, incidentAlerts, MODE_COPY, type GraphMode } from "@/lib/graph/modes";
import { initialState, neighbourhoodOf, pathNodeIds, reducer, visibleGraph } from "@/lib/graph/state";
import { displayName, visualFor } from "@/lib/graph/visual";
import { DESKTOP_QUERY, DOCKED_QUERY, PHONE_QUERY, useMedia } from "@/lib/ui/useMedia";
import { rovingKeyDown } from "@/lib/ui/roving";
import { cx } from "../ui/cx";

import { GuidedNote, Term, useMotionPresets } from "../ui/canvas";
import { Button, Chip, EmptyState, Skeleton } from "../ui/primitives";
import { ErrorState, ProvenanceBar } from "../ui/states";
import { ClassBadge } from "./ClassBadge";
import { ColumnsLens } from "./ColumnsLens";
import { EntitySearch } from "./EntitySearch";
import { ExplorerSkeleton, FRAME, FRAME_H } from "./ExplorerFrame";
import { GraphCanvas } from "./GraphCanvas";
import { HierarchyOutline } from "./HierarchyOutline";
import { EdgeInspector, ImpactPanel, InferredEdgeInspector, NodeInspector, PathPanel } from "./Inspector";
import { MapLegend } from "./MapLegend";
import { ClassTree, RelationshipFilter } from "./OntologySidebar";

export const MODE_KEY = "revora.explorer.mode";
/** Deepest neighbourhood Focus expands to, hop by hop. */
export const MAX_FOCUS_DEPTH = 4;

type View = "graph" | "columns" | "list";
type InferenceState = { data?: Inferences; loading: boolean; error: unknown };

// This tab's choice, so switching still works when storage is unavailable.
let memoryMode: GraphMode | null = null;
function readSavedMode(): GraphMode | null {
  try {
    const saved = window.localStorage.getItem(MODE_KEY);
    return saved && (GRAPH_MODES as string[]).includes(saved) ? (saved as GraphMode) : memoryMode;
  } catch {
    return memoryMode;
  }
}
const modeListeners = new Set<() => void>();
function subscribeMode(cb: () => void) {
  modeListeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    modeListeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}
function saveMode(m: GraphMode) {
  memoryMode = m;
  try {
    window.localStorage.setItem(MODE_KEY, m);
  } catch {
    /* not persisted */
  }
  modeListeners.forEach((l) => l());
}

/** Fetches inferred relationships only while the toggle is on (the hook has no enabled flag). */
function InferenceLoader({ onChange }: { onChange: (s: InferenceState) => void }) {
  const q = useInferences({ includeTypes: false });
  useEffect(() => onChange({ data: q.data, loading: q.isLoading, error: q.error }), [q.data, q.isLoading, q.error, onChange]);
  return null;
}

function ModeRadios({ mode, onChange }: { mode: GraphMode; onChange: (m: GraphMode) => void }) {
  const { spring } = useMotionPresets();
  return (
    <div role="radiogroup" aria-label="Graph detail" className="order-last flex w-full rounded-full border border-hairline bg-recessed p-0.5 sm:order-none sm:w-auto">
      {GRAPH_MODES.map((m) => (
        <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => onChange(m)}
          tabIndex={mode === m ? 0 : -1} onKeyDown={(e) => rovingKeyDown(e, GRAPH_MODES, mode, onChange)}
          title={MODE_COPY[m].hint}
          className={cx(
            "relative z-10 h-11 flex-1 rounded-full px-3.5 text-[13px] font-medium transition-colors duration-[var(--dur-fast)] sm:h-8 sm:flex-none sm:text-[12.5px]",
            mode === m ? "text-ink" : "text-muted hover:text-ink",
          )}>
          {mode === m && <motion.span layoutId="rv-graph-mode" transition={spring} aria-hidden className="absolute inset-0 -z-10 rounded-full border border-hairline bg-panel shadow-[var(--shadow-1)]" />}
          {MODE_COPY[m].label}
        </button>
      ))}
    </div>
  );
}

/** "How to read this map", with a real chain from the loaded data. */
function MapGuide({ example, mode }: { example: ReturnType<typeof mapExample>; mode: GraphMode }) {
  return (
    <GuidedNote title="How to read this map" className="lg:min-h-[104px]">
      <p>
        Each card is a real <Term id="entity">entity</Term> from your data and each line is a recorded <Term id="relationship">relationship</Term>.
        Read it left to right: departments own applications, and applications run on cloud resources.{" "}
        {example ? (
          <>
            For example, <strong className="font-semibold text-ink">{example.department.label}</strong> owns{" "}
            <strong className="font-semibold text-ink">{example.application.label}</strong>
            {example.resource && <>, which runs on <strong className="font-semibold text-ink">{example.resource.label}</strong></>}.{" "}
            {example.incident && (mode === "simple"
              ? <>The red badge on {example.application.label} counts open incidents, such as “{displayName(example.incident)}”.{" "}</>
              : <>The incident “{displayName(example.incident)}” is linked to {example.application.label} because it affects it.{" "}</>)}
          </>
        ) : null}
        Select any card to see what it is connected to, and why.
      </p>
    </GuidedNote>
  );
}

export function Explorer({ initialEntity }: { initialEntity?: string | null }) {
  const graphQ = useGraph();
  const ontoQ = useOntology();
  const { expert, guided } = useExperience();
  const [state, dispatch] = useReducer(reducer, initialState);
  const [busy, setBusy] = useState(false);
  const [opError, setOpError] = useState<unknown>(null);
  const [view, setView] = useState<View>("graph");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [full, setFull] = useState(false);
  const [minimisedFor, setMinimisedFor] = useState<string | null>(null);
  // A mode the visitor chose survives reloads. Without one, Guided starts in Simple and Expert in
  // Expert. Read through an external store with a server snapshot: the mode switch is
  // server-rendered, so hydration must see "no saved mode" first, as the server did.
  const chosenMode = useSyncExternalStore(subscribeMode, readSavedMode, () => null);
  // A temporary override (e.g. Show impact needs incidents drawn); never persisted.
  const [tempMode, setTempMode] = useState<GraphMode | null>(null);
  const mode: GraphMode = tempMode ?? chosenMode ?? (expert ? "expert" : "simple");
  const wide = useMedia(DESKTOP_QUERY);
  const docked = useMedia(DOCKED_QUERY);
  const phone = useMedia(PHONE_QUERY, false);
  // Phones show Simple mode as a readable outline unless the user asks for the diagram.
  const [phoneDiagram, setPhoneDiagram] = useState(false);
  const [showInferred, setShowInferred] = useState(false);
  const [inference, setInference] = useState<InferenceState>({ loading: false, error: null });
  const [focusRoot, setFocusRoot] = useState<string | null>(null);
  const [impactFor, setImpactFor] = useState<string | null>(null);
  const [impactRun, setImpactRun] = useState(0);
  const impactQ = useInsight<IncidentImpact>(impactFor ? "incident" : null, impactFor);

  const setMode = (m: GraphMode) => {
    setTempMode(null);
    saveMode(m);
  };

  // Full-screen graph: Escape leaves it unless a dialog inside handles Escape first.
  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector('[aria-modal="true"]')) setFull(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [full]);
  const abortRef = useRef<AbortController | null>(null);
  // Keyboard flow: Enter on a node moves focus to the details heading; Escape there returns it.
  const returnFocusTo = useRef<string | null>(null);
  const [focusDetails, setFocusDetails] = useState(0);
  useEffect(() => {
    if (!focusDetails) return;
    const t = setTimeout(() => document.getElementById("inspector-heading")?.focus(), 30);
    return () => clearTimeout(t);
  }, [focusDetails]);
  const activateNode = (id: string) => {
    returnFocusTo.current = id;
    dispatch({ type: "select-node", id });
    setFocusDetails((n) => n + 1);
  };
  const [restoreFocus, setRestoreFocus] = useState<string | null>(null);
  // Runs after the commit that closed the details, so the focused button is already gone.
  useEffect(() => {
    if (!restoreFocus || state.selectedNode || state.selectedEdge) return;
    // A timer, not requestAnimationFrame: rAF is paused for pages that aren't painting.
    const t = setTimeout(() => {
      document.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(restoreFocus)}"]`)?.focus();
      setRestoreFocus(null);
    }, 0);
    return () => clearTimeout(t);
  }, [restoreFocus, state.selectedNode, state.selectedEdge]);
  const closeDetails = () => {
    const back = returnFocusTo.current ?? state.selectedNode;
    dispatch({ type: "select-node", id: null });
    returnFocusTo.current = null;
    setRestoreFocus(back);
  };

  useEffect(() => {
    if (graphQ.data) dispatch({ type: "load", graph: graphQ.data });
  }, [graphQ.data]);

  useEffect(() => {
    if (initialEntity && graphQ.data && state.nodes[initialEntity] && !state.selectedNode) {
      dispatch({ type: "select-node", id: initialEntity });
    }
  }, [initialEntity, graphQ.data, state.nodes, state.selectedNode]);

  /** One in-flight traversal at a time; a new one cancels the previous request. */
  const run = useCallback(async (fn: (signal: AbortSignal) => Promise<void>) => {
    abortRef.current?.abort();
    const ctl = new AbortController();
    abortRef.current = ctl;
    setBusy(true);
    setOpError(null);
    try {
      await fn(ctl.signal);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) setOpError(e);
    } finally {
      if (abortRef.current === ctl) setBusy(false);
    }
  }, []);

  const expand = (id: string) => run(async (signal) => dispatch({ type: "expand", id, graph: await fetchNeighborhood(id, 1, signal) }));
  const focus = (id: string, depth = 1) => run(async (signal) => {
    const graph = await fetchNeighborhood(id, depth, signal);
    setFocusRoot(id);
    dispatch({ type: "focus", id, depth, graph });
  });
  const findPath = (from: string, to: NodeOut) =>
    run(async (signal) => {
      const p = await fetchPath(from, to.id, signal);
      dispatch({ type: "set-path", from, to: to.id, steps: p.steps, found: p.found,
        graph: { nodes: p.nodes, edges: p.edges, findings: [], provenance: p.provenance, truncated: false } });
    });
  const reset = () => {
    if (graphQ.data) dispatch({ type: "reset", graph: graphQ.data });
    setFocusRoot(null);
    setImpactFor(null);
    setTempMode(null);
  };
  const showImpact = (id: string) => {
    if (impactFor === id) setImpactRun((n) => n + 1);
    else {
      setImpactFor(id);
      setImpactRun((n) => n + 1);
    }
    if (mode === "simple") setTempMode("explore");
    if (view !== "graph") setView("graph");
  };
  const clearImpact = () => {
    setImpactFor(null);
    setTempMode(null);
  };

  const filtered = useMemo(() => visibleGraph(state), [state]);
  const { nodes, edges } = useMemo(() => applyMode(mode, filtered.nodes, filtered.edges), [mode, filtered]);
  // Alerts count every loaded incident link, so hiding incidents never hides an outage.
  const alerts = useMemo(() => incidentAlerts(state.nodes, Object.values(state.edges)), [state.nodes, state.edges]);
  const inferred = useMemo(() => {
    if (!showInferred || !inference.data) return [];
    return inferredEdges(inference.data.items, new Set(nodes.map((n) => n.id)), Object.values(state.edges));
  }, [showInferred, inference.data, nodes, state.edges]);
  const inferredById = useMemo(() => new Map(inferred.map((e) => [e.id, e])), [inferred]);
  const impact = useMemo(
    () => (impactFor && impactQ.data ? impactSequence(impactFor, impactQ.data.paths) : null),
    [impactFor, impactQ.data],
  );
  const drawnIds = useMemo(() => new Set(nodes.map((n) => n.id)), [nodes]);
  const impactMissing = useMemo(
    () => (impact ? impact.hops.flatMap((h) => h.steps).filter((s) => !drawnIds.has(s.from) || !drawnIds.has(s.to)).length : 0),
    [impact, drawnIds],
  );

  const highlight = useMemo(() => {
    const se = state.selectedEdge ? state.edges[state.selectedEdge] ?? inferredById.get(state.selectedEdge) : undefined;
    return se ? new Set([se.source, se.target]) : neighbourhoodOf(state.selectedNode, edges);
  }, [state.selectedNode, state.selectedEdge, state.edges, inferredById, edges]);
  const pathNodes = useMemo(() => new Set(pathNodeIds(state)), [state]);
  const pathEdges = useMemo(() => new Set(state.path?.steps.map((s) => s.edge_id) ?? []), [state.path]);
  const expanded = useMemo(() => new Set(Object.keys(state.expansions)), [state.expansions]);
  const fitKey = `${state.mode}:${state.focusDepth}:${mode}:${nodes.length}:${state.hidden.classes.join(",")}:${view}`;
  const fitTo = useMemo(
    () => (impact ? { key: `impact:${impact.root}:${impactRun}`, ids: [...impact.nodes.keys()].filter((id) => drawnIds.has(id)) } : null),
    [impact, impactRun, drawnIds],
  );

  // Legend counts: what this mode can draw, before class filters.
  const legendClasses = useMemo(() => {
    const loaded = state.visible.map((id) => state.nodes[id]).filter(Boolean);
    return classCounts(loaded);
  }, [state.visible, state.nodes]);
  const legendRelationships = useMemo(() => {
    const keep = new Set(state.visible);
    return relationshipCounts(Object.values(state.edges).filter((e) => keep.has(e.source) && keep.has(e.target)));
  }, [state.visible, state.edges]);
  const example = useMemo(() => mapExample(Object.values(state.nodes), Object.values(state.edges)), [state.nodes, state.edges]);

  const selected = state.selectedNode ? state.nodes[state.selectedNode] : null;
  const selectedEdge = state.selectedEdge ? state.edges[state.selectedEdge] : null;
  const selectedInferred = state.selectedEdge ? inferredById.get(state.selectedEdge) ?? null : null;
  const detailKey = state.selectedNode ?? state.selectedEdge ?? (impactFor ? "impact" : state.path ? "path" : null);
  const hasDetail = detailKey !== null;
  // A new selection re-opens the phone sheet; minimising applies only to what was showing.
  const sheetMin = hasDetail && minimisedFor === detailKey;

  if (graphQ.isLoading) return <ExplorerSkeleton />;
  if (graphQ.error) {
    return (
      <div className={cx(FRAME, "p-6")}>
        <ErrorState error={graphQ.error} onRetry={() => void graphQ.refetch()} />
        <p className="mt-3 text-[12.5px] text-muted">The ontology itself is still available on the Overview page; only instance data needs the data source.</p>
      </div>
    );
  }
  const graph = graphQ.data!;
  const selectNode = (id: string | null) => dispatch({ type: "select-node", id });
  const selectOrFocus = (id: string) => (state.nodes[id] ? selectNode(id) : focus(id));

  const filters = (
    <>
      <div>
        <p className="font-display text-[15px] font-semibold text-ink">Ontology</p>
        <p className="mt-0.5 text-[12px] text-muted">Entities from CORE tables, joined by asserted relationships.</p>
      </div>
      <div>
        <h2 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Class hierarchy</h2>
        {ontoQ.data ? (
          <ClassTree classes={ontoQ.data.classes} roots={ontoQ.data.roots} hidden={state.hidden.classes}
            onToggle={(c) => dispatch({ type: "toggle-class", className: c })} />
        ) : ontoQ.error ? <ErrorState error={ontoQ.error} compact /> : <Skeleton className="h-24" />}
      </div>
      <div>
        <h2 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Relationships</h2>
        <RelationshipFilter edges={Object.values(state.edges)} hidden={state.hidden.relationships}
          onToggle={(k) => dispatch({ type: "toggle-relationship", key: k })} />
      </div>
      {graph.findings.length > 0 && (
        <details className="text-[12px]">
          <summary className="cursor-pointer text-muted">Graph findings ({findingSummary(graph.findings)})</summary>
          <ul className="mt-1.5 space-y-1">
            {orderFindings(graph.findings).map((f, i) => (
              <li key={i} className="text-body">
                <span className={cx("mr-1 font-medium uppercase tracking-wide text-[10.5px]", severityTone(f.severity))}>{f.severity}</span>
                <span className="font-mono text-muted">{f.code}</span> {f.message}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );

  const focusName = focusRoot ? state.nodes[focusRoot]?.label ?? focusRoot : null;
  const viewButton = (v: View, label: string, icon: ReactNode) => (
    <button type="button" aria-label={label} aria-pressed={view === v} title={label} onClick={() => setView(v)}
      className={cx("grid size-11 place-items-center rounded-full transition-colors sm:size-8", view === v ? "bg-panel text-ink shadow-[var(--shadow-1)]" : "text-muted hover:text-ink")}>
      {icon}
    </button>
  );

  return (
    <div className="space-y-4">
      {guided && !full && <MapGuide example={example} mode={mode} />}
      <div
        data-tour="graph"
        className={cx(
          FRAME,
          "grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px]",
          expert && !full && "2xl:grid-cols-[260px_minmax(0,1fr)_350px]",
          full ? "!fixed inset-0 z-40 h-dvh !rounded-none !border-0 pt-[var(--safe-top)]" : FRAME_H,
        )}
        onKeyDown={(e) => {
          // Escape steps back: selection first, then impact, then focus.
          if (e.key !== "Escape" || e.defaultPrevented) return;
          if (state.selectedNode || state.selectedEdge) {
            e.preventDefault();
            dispatch({ type: "select-node", id: null });
          } else if (impactFor) {
            e.preventDefault();
            clearImpact();
          } else if (state.mode === "focus") {
            e.preventDefault();
            reset();
          }
        }}
      >
        {/* Left: ontology hierarchy and filters (Expert, static on 2xl, drawer below) */}
        {expert && (
          <aside className={cx("hidden space-y-5 overflow-y-auto border-r border-hairline p-4", !full && "2xl:block")} aria-label="Explorer filters">
            {filters}
          </aside>
        )}
        {/* Centre: canvas, columns or accessible list */}
        <section className="relative flex min-h-0 min-w-0 flex-col" aria-label="Entity graph">
          {filtersOpen && expert && (
            <div className={cx("absolute inset-y-0 left-0 z-20 w-[280px] max-w-[85%] space-y-5 overflow-y-auto border-r border-hairline bg-panel p-4 shadow-[var(--shadow-3)]", !full && "2xl:hidden")}
              role="dialog" aria-label="Explorer filters">
              <div className="flex justify-end"><Button variant="ghost" onClick={() => setFiltersOpen(false)}>Close</Button></div>
              {filters}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 border-b border-hairline px-3 py-2.5">
            {expert && (
              <Button className={full ? undefined : "2xl:hidden"} onClick={() => setFiltersOpen((o) => !o)} ariaPressed={filtersOpen}>
                <SlidersHorizontal size={13} aria-hidden /> Filters
              </Button>
            )}
            <div className="w-full min-w-0 sm:w-[220px]">
              <EntitySearch onPick={(n) => selectOrFocus(n.id)} placeholder="Find an entity…" />
            </div>
            <ModeRadios mode={mode} onChange={setMode} />
            <div role="group" aria-label="View" className="flex items-center rounded-full border border-hairline bg-recessed p-0.5">
              {viewButton("graph", "Show graph", <Network size={14} aria-hidden />)}
              {viewButton("columns", "Show as columns", <Columns3 size={14} aria-hidden />)}
              {viewButton("list", "Show as list", <List size={14} aria-hidden />)}
            </div>
            <button type="button" role="switch" aria-checked={showInferred} onClick={() => setShowInferred((s) => !s)}
              title="Draw relationships the ontology rules infer, as dashed lines with their proof"
              className={cx("inline-flex h-11 items-center gap-2 rounded-full border px-3 text-[12.5px] font-medium transition-colors sm:h-8",
                showInferred ? "border-[color:var(--magenta)] bg-magenta-soft text-magenta-ink" : "border-hairline text-body hover:border-hairline-strong hover:text-ink")}>
              <span aria-hidden className={cx("relative h-4 w-7 rounded-full transition-colors", showInferred ? "bg-[var(--magenta)]" : "bg-hairline-strong")}>
                <span className={cx("absolute top-0.5 size-3 rounded-full bg-panel shadow-[var(--shadow-1)] transition-[left]", showInferred ? "left-3.5" : "left-0.5")} />
              </span>
              <Sparkles size={13} aria-hidden />
              <span>Show inferred<span className="hidden xl:inline"> relationships</span></span>
            </button>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              {busy && <span role="status" className="text-[12px] text-muted">Traversing…</span>}
              <span className="hidden sm:contents"><Chip><span className="tnum">{nodes.length}</span> entities · <span className="tnum">{edges.length + inferred.length}</span> links</Chip></span>
              {phone && mode === "simple" && view === "graph" && (
                <Button variant="ghost" ariaPressed={phoneDiagram} onClick={() => setPhoneDiagram((d) => !d)}>
                  Diagram
                </Button>
              )}
              <Button variant="ghost" onClick={reset} ariaLabel="Reset the map"><RotateCcw size={13} aria-hidden /> <span className="hidden md:inline">Reset</span></Button>
              <Button variant="ghost" ariaLabel={full ? "Exit full screen" : "Full-screen graph"} ariaPressed={full} onClick={() => setFull((f) => !f)}>
                {full ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              </Button>
            </div>
          </div>
          {showInferred && <InferenceLoader onChange={setInference} />}
          {showInferred && (inference.loading || inference.error != null) ? (
            <div className="border-b border-hairline px-3 py-2" aria-live="polite">
              {inference.loading ? <p className="text-[12.5px] text-muted">Running the ontology rules…</p> : <ErrorState error={inference.error} compact />}
            </div>
          ) : null}
          {opError ? <div className="p-3"><ErrorState error={opError} compact /></div> : null}
          <div className="relative min-h-0 flex-1">
            {nodes.length === 0 ? (
              <div className="p-6"><EmptyState title="Nothing to show" icon={<Network size={22} />}>
                Every class or relationship is filtered out, or the data source returned no entities.
              </EmptyState></div>
            ) : view === "graph" && phone && mode === "simple" && !phoneDiagram ? (
              <HierarchyOutline nodes={nodes} edges={edges} alerts={alerts} selected={state.selectedNode}
                onSelect={(id) => selectNode(id)} />
            ) : view === "graph" ? (
              <GraphCanvas nodes={nodes} edges={edges} inferred={inferred} selectedNode={state.selectedNode} selectedEdge={state.selectedEdge}
                highlight={highlight} pathNodes={pathNodes} pathEdges={pathEdges} expanded={expanded} impact={impact} impactRun={impactRun}
                onSelectNode={selectNode} onSelectEdge={(id) => dispatch({ type: "select-edge", id })}
                onActivateNode={activateNode} onExpand={expand} fitKey={`${fitKey}|${full}`} fitTo={fitTo} compact={!wide} mode={mode} alerts={alerts}>
                {state.mode === "focus" && focusName && (
                  <Panel position="top-center" className="nopan nowheel nodrag !mt-3">
                    <div className="rv-glass flex items-center gap-1.5 rounded-full border border-hairline py-1 pl-3 pr-1 text-[12.5px] shadow-[var(--shadow-2)]" aria-live="polite">
                      <Crosshair size={13} aria-hidden className="text-accent" />
                      <span className="text-body">Focused on <strong className="font-semibold text-ink">{focusName}</strong> · <span className="tnum">{state.focusDepth}</span> hop{state.focusDepth === 1 ? "" : "s"}</span>
                      <button type="button" aria-label="One hop fewer" disabled={busy || state.focusDepth <= 1} onClick={() => focusRoot && focus(focusRoot, state.focusDepth - 1)}
                        className="grid size-7 place-items-center rounded-full text-muted hover:bg-recessed hover:text-ink disabled:opacity-40"><Minus size={13} aria-hidden /></button>
                      <button type="button" aria-label="One hop more" disabled={busy || state.focusDepth >= MAX_FOCUS_DEPTH} onClick={() => focusRoot && focus(focusRoot, state.focusDepth + 1)}
                        className="grid size-7 place-items-center rounded-full text-muted hover:bg-recessed hover:text-ink disabled:opacity-40"><Plus size={13} aria-hidden /></button>
                      <button type="button" onClick={reset} className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-accent hover:bg-accent-soft">
                        <X size={12} aria-hidden /> Show everything
                      </button>
                    </div>
                  </Panel>
                )}
                <MapLegend classes={legendClasses} hiddenClasses={state.hidden.classes} onToggleClass={(c) => dispatch({ type: "toggle-class", className: c })}
                  relationships={legendRelationships} hiddenRelationships={state.hidden.relationships}
                  onToggleRelationship={(k) => dispatch({ type: "toggle-relationship", key: k })}
                  inferredCount={showInferred && inference.data ? inferred.length : null} simple={mode === "simple"} compact={!wide} />
              </GraphCanvas>
            ) : view === "columns" ? (
              <ColumnsLens nodes={filtered.nodes} edges={filtered.edges} selected={state.selectedNode} onSelect={selectNode} alerts={alerts} expert={expert} />
            ) : (
              <div className="h-full overflow-auto p-3">
                <table className="w-full text-left text-[13px]">
                  <caption className="sr-only">Visible entities</caption>
                  <thead className="text-[11px] uppercase tracking-[0.12em] text-muted">
                    <tr><th className="px-2 py-2">Entity</th><th className="pr-3">Class</th><th className="pr-3">Id</th><th className="pr-3">Open incidents</th><th className="pr-2 text-right">Links</th></tr>
                  </thead>
                  <tbody>
                    {[...nodes].sort((a, b) => a.class_name.localeCompare(b.class_name) || a.label.localeCompare(b.label)).map((n) => (
                      <tr key={n.id} className={`border-t border-hairline ${n.id === state.selectedNode ? "bg-accent-soft" : "hover:bg-recessed/60"}`}>
                        <td className="px-2 py-1.5">
                          <span className="flex items-center gap-2">
                            <ClassBadge cls={n.class_name} size={20} />
                            <button type="button" className="text-left font-medium text-ink hover:underline" onClick={() => selectNode(n.id)}>{n.label}</button>
                          </span>
                        </td>
                        <td className="pr-3 text-body">{visualFor(n.class_name).label}</td>
                        <td className="pr-3 font-mono text-[12px] text-muted">{n.entity_id}</td>
                        <td className="pr-3 text-[12px]">{alerts.get(n.id) ? <span className={alerts.get(n.id)!.critical ? "text-danger" : "text-warning"}>{alertText(alerts.get(n.id)!)}</span> : <span className="text-muted">None</span>}</td>
                        <td className="tnum pr-2 text-right text-body">{n.degree}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-hairline px-3 py-1.5">
            <p className="hidden text-[11.5px] text-muted sm:block" aria-live="polite">
              <span className="font-medium text-body">{MODE_COPY[mode].label}:</span> {MODE_COPY[mode].hint}{" "}
              <span className="text-faint" aria-hidden>·</span> Click to select · double-click or <kbd className="font-mono">E</kbd> to expand · <kbd className="font-mono">Esc</kbd> to step back
              {mode === "expert" && <> · amber dotted links violate the ontology&apos;s domain/range</>}
            </p>
            <ProvenanceBar provenance={graph.provenance} compact />
          </div>
        </section>

        {/* Right: inspector */}
        {(docked || hasDetail) && (
          <aside
            aria-label="Inspector"
            onKeyDown={(e) => {
              if (e.key === "Escape" && !e.defaultPrevented && (state.selectedNode || state.selectedEdge)) {
                e.preventDefault();
                closeDetails();
              }
            }}
            className={cx(
              "overflow-y-auto bg-panel",
              docked
                ? "border-l border-hairline"
                : "rv-sheet fixed inset-x-0 bottom-0 z-30 rounded-t-[var(--radius-sheet)] border-t border-hairline pb-[var(--safe-bottom)] shadow-[var(--shadow-3)] lg:inset-x-auto lg:bottom-5 lg:right-5 lg:w-[380px] lg:rounded-[var(--radius-sheet)] lg:border",
              !docked && (sheetMin ? "max-h-[112px] overflow-hidden" : "max-h-[62dvh]"),
            )}
          >
            {!docked && (
              <div className="sticky top-0 z-10 flex justify-center bg-panel">
                <button type="button" onClick={() => setMinimisedFor(sheetMin ? null : detailKey)} aria-expanded={!sheetMin}
                  aria-label={sheetMin ? "Expand details" : "Minimise details"}
                  className="flex h-7 w-full items-center justify-center text-muted">
                  <span aria-hidden className="mr-2 h-1 w-9 rounded-full bg-hairline" />
                  {sheetMin ? <ChevronUp size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}
                </button>
              </div>
            )}
            {impactFor && (
              <ImpactPanel incident={state.nodes[impactFor]?.label ?? impactFor} loading={impactQ.isLoading} error={impactQ.error}
                sequence={impact} missing={impactMissing} onReplay={() => setImpactRun((n) => n + 1)} onClear={clearImpact}
                onSelectEdge={(id) => dispatch({ type: "select-edge", id })} />
            )}
            {state.path && <PathPanel path={state.path} onClear={() => dispatch({ type: "clear-path" })} onSelectEdge={(id) => dispatch({ type: "select-edge", id })} />}
            {selected ? (
              <NodeInspector node={selected} expanded={Boolean(state.expansions[selected.id])} busy={busy}
                onExpand={() => expand(selected.id)} onCollapse={() => dispatch({ type: "collapse", id: selected.id })}
                onFocus={() => focus(selected.id)} onSelectNode={selectOrFocus}
                onSelectEdge={(id) => dispatch({ type: "select-edge", id })} onFindPath={(t) => findPath(selected.id, t)}
                onShowImpact={selected.class_name === "Incident" ? () => showImpact(selected.id) : undefined}
                impactActive={impactFor === selected.id}
                onClose={closeDetails} />
            ) : selectedEdge ? (
              <EdgeInspector edge={selectedEdge} nodes={state.nodes} properties={ontoQ.data?.properties ?? []}
                onSelectNode={selectNode} onClose={() => dispatch({ type: "select-edge", id: null })} />
            ) : selectedInferred ? (
              <InferredEdgeInspector edge={selectedInferred} nodes={state.nodes} rules={inference.data?.rules}
                onSelectNode={selectNode} onClose={() => dispatch({ type: "select-edge", id: null })} />
            ) : !impactFor && !state.path ? (
              <StartHere classes={legendClasses} onPick={selectNode} example={example} />
            ) : null}
          </aside>
        )}
      </div>
    </div>
  );
}

/** The inspector before anything is selected: what each kind of card means, with real counts. */
function StartHere({ classes, example, onPick }: { classes: { className: string; count: number }[]; example: ReturnType<typeof mapExample>; onPick: (id: string) => void }) {
  return (
    <div className="p-5">
      <span aria-hidden className="rv-grad-bg mb-4 block h-1.5 w-12 rounded-full" />
      <h2 className="font-display text-[16px] font-semibold text-ink">Select any card to trace its connections</h2>
      <p className="mt-1.5 text-[13px] leading-relaxed text-body">
        Its plain-English summary, the questions you can ask about it, and the evidence for every link appear here.
      </p>
      <ul className="mt-4 space-y-2">
        {classes.map((c) => (
          <li key={c.className} className="flex items-center gap-3 rounded-[12px] bg-recessed px-3 py-2">
            <ClassBadge cls={c.className} size={26} />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium text-ink">{visualFor(c.className).label}{c.count === 1 ? "" : "s"}</span>
              <span className="block text-[12px] text-muted">{CLASS_MEANING[c.className] ?? "An entity class in the ontology"}</span>
            </span>
            <span className="tnum font-display text-[18px] font-semibold text-ink">{c.count}</span>
          </li>
        ))}
      </ul>
      {example && (
        <p className="mt-4 text-[12.5px] text-muted">
          Try{" "}
          <button type="button" className="font-medium text-accent hover:underline" onClick={() => onPick(example.application.id)}>{example.application.label}</button>
          {example.incident && <>{" "}or the incident{" "}<button type="button" className="font-medium text-accent hover:underline" onClick={() => onPick(example.incident!.id)}>{displayName(example.incident)}</button></>}.
        </p>
      )}
    </div>
  );
}
