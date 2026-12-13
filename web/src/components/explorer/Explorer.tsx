"use client";

import { ChevronDown, ChevronUp, LayoutGrid, List, Maximize2, Minimize2, Network, RotateCcw, SlidersHorizontal } from "lucide-react";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";

import { fetchNeighborhood, fetchPath, useGraph, useOntology } from "@/lib/api/hooks";
import type { NodeOut } from "@/lib/api/types";
import { findingSummary, orderFindings, severityTone } from "@/lib/graph/findings";
import { alertText, applyMode, GRAPH_MODES, incidentAlerts, MODE_COPY, type GraphMode } from "@/lib/graph/modes";
import { initialState, neighbourhoodOf, pathNodeIds, reducer, visibleGraph } from "@/lib/graph/state";
import { visualFor } from "@/lib/graph/visual";
import { DESKTOP_QUERY, PHONE_QUERY, useMedia } from "@/lib/ui/useMedia";
import { rovingKeyDown } from "@/lib/ui/roving";
import { cx } from "../ui/cx";

import { Button, Chip, EmptyState, LoadingBlock } from "../ui/primitives";
import { ErrorState, ProvenanceBar } from "../ui/states";
import { EntitySearch } from "./EntitySearch";
import { GraphCanvas } from "./GraphCanvas";
import { HierarchyOutline } from "./HierarchyOutline";
import { EdgeInspector, NodeInspector, PathPanel } from "./Inspector";
import { ClassTree, RelationshipFilter } from "./OntologySidebar";

const MODE_KEY = "revora.explorer.mode";

export function Explorer({ initialEntity }: { initialEntity?: string | null }) {
  const graphQ = useGraph();
  const ontoQ = useOntology();
  const [state, dispatch] = useReducer(reducer, initialState);
  const [busy, setBusy] = useState(false);
  const [opError, setOpError] = useState<unknown>(null);
  const [view, setView] = useState<"graph" | "list">("graph");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [full, setFull] = useState(false);
  const [minimisedFor, setMinimisedFor] = useState<string | null>(null);
  // The chosen mode survives reloads; Simple is the default for first-time visitors. The graph
  // is never server-rendered (it waits on a query), so reading storage here can't mismatch hydration.
  const [mode, setModeState] = useState<GraphMode>(() => {
    const saved = typeof window === "undefined" ? null : window.localStorage.getItem(MODE_KEY);
    return saved && (GRAPH_MODES as string[]).includes(saved) ? (saved as GraphMode) : "simple";
  });
  const wide = useMedia(DESKTOP_QUERY);
  const phone = useMedia(PHONE_QUERY, false);
  // Phones show Simple mode as a readable outline unless the user asks for the diagram.
  const [phoneDiagram, setPhoneDiagram] = useState(false);

  const setMode = (m: GraphMode) => {
    setModeState(m);
    window.localStorage.setItem(MODE_KEY, m);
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
  const focus = (id: string) => run(async (signal) => dispatch({ type: "focus", id, graph: await fetchNeighborhood(id, 1, signal) }));
  const findPath = (from: string, to: NodeOut) =>
    run(async (signal) => {
      const p = await fetchPath(from, to.id, signal);
      dispatch({ type: "set-path", from, to: to.id, steps: p.steps, found: p.found,
        graph: { nodes: p.nodes, edges: p.edges, findings: [], provenance: p.provenance, truncated: false } });
    });

  const filtered = useMemo(() => visibleGraph(state), [state]);
  const { nodes, edges } = useMemo(() => applyMode(mode, filtered.nodes, filtered.edges), [mode, filtered]);
  // Alerts count every loaded incident link, so hiding incidents never hides an outage.
  const alerts = useMemo(() => incidentAlerts(state.nodes, Object.values(state.edges)), [state.nodes, state.edges]);
  const highlight = useMemo(
    () => (state.selectedEdge && state.edges[state.selectedEdge]
      ? new Set([state.edges[state.selectedEdge].source, state.edges[state.selectedEdge].target])
      : neighbourhoodOf(state.selectedNode, edges)),
    [state.selectedNode, state.selectedEdge, state.edges, edges],
  );
  const pathNodes = useMemo(() => new Set(pathNodeIds(state)), [state]);
  const pathEdges = useMemo(() => new Set(state.path?.steps.map((s) => s.edge_id) ?? []), [state.path]);
  const expanded = useMemo(() => new Set(Object.keys(state.expansions)), [state.expansions]);
  const fitKey = `${state.mode}:${mode}:${nodes.length}:${state.hidden.classes.join(",")}`;

  const selected = state.selectedNode ? state.nodes[state.selectedNode] : null;
  const selectedEdge = state.selectedEdge ? state.edges[state.selectedEdge] : null;
  const detailKey = state.selectedNode ?? state.selectedEdge ?? (state.path ? "path" : null);
  const hasDetail = detailKey !== null;
  // A new selection re-opens the phone sheet; minimising applies only to what was showing.
  const sheetMin = hasDetail && minimisedFor === detailKey;

  if (graphQ.isLoading) {
    return <div className="p-6"><LoadingBlock rows={6} label="Loading the entity graph" /></div>;
  }
  if (graphQ.error) {
    return (
      <div className="p-6">
        <ErrorState error={graphQ.error} onRetry={() => void graphQ.refetch()} />
        <p className="mt-3 text-[12.5px] text-muted">The ontology itself is still available on the Overview page; only instance data needs the data source.</p>
      </div>
    );
  }
  const graph = graphQ.data!;

  const filters = (
    <>
        <div>
          <p className="font-display text-[18px] font-semibold text-ink">Ontology Explorer</p>
          <p className="mt-0.5 text-[12px] text-muted">Entities from CORE tables, joined by asserted relationships.</p>
        </div>
        <EntitySearch onPick={(n) => (state.nodes[n.id] ? dispatch({ type: "select-node", id: n.id }) : focus(n.id))} />
        <div>
          <h2 className="mb-1.5 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-muted">Classes</h2>
          {ontoQ.data ? (
            <ClassTree classes={ontoQ.data.classes} roots={ontoQ.data.roots} hidden={state.hidden.classes}
              onToggle={(c) => dispatch({ type: "toggle-class", className: c })} />
          ) : ontoQ.error ? <ErrorState error={ontoQ.error} compact /> : <LoadingBlock rows={4} />}
        </div>
        <div>
          <h2 className="mb-1.5 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-muted">Relationships</h2>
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

  return (
    <div className={cx(
      "grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px]",
      !full && "2xl:grid-cols-[250px_minmax(0,1fr)_330px]",
      full ? "fixed inset-0 z-40 h-dvh bg-bg pt-[var(--safe-top)]" : "h-[calc(100dvh-56px)] lg:h-[calc(100dvh-48px)]",
    )}>
      {/* Left: search, ontology, filters (static on xl, drawer below) */}
      <aside className={cx("hidden space-y-5 overflow-y-auto border-r border-hairline p-4", !full && "2xl:block")} aria-label="Explorer filters">
        {filters}
      </aside>
      {/* Centre: canvas or accessible list */}
      <section className="relative flex min-h-0 flex-col" aria-label="Entity graph">
        <h1 className="sr-only">Ontology Explorer</h1>
        {filtersOpen && (
          <div className={cx("absolute inset-y-0 left-0 z-20 w-[280px] max-w-[85%] space-y-5 overflow-y-auto border-r border-hairline bg-panel p-4 shadow-elev-3", !full && "2xl:hidden")}
            role="dialog" aria-label="Explorer filters">
            <div className="flex justify-end"><Button variant="ghost" onClick={() => setFiltersOpen(false)}>Close</Button></div>
            {filters}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-3 py-2">
          <div className="flex items-center gap-2">
            <Button className={full ? undefined : "2xl:hidden"} onClick={() => setFiltersOpen((o) => !o)} ariaPressed={filtersOpen}>
              <SlidersHorizontal size={13} aria-hidden /> Filters
            </Button>
            <ProvenanceBar provenance={graph.provenance} compact />
          </div>
          <div role="radiogroup" aria-label="Graph detail" className="order-last flex w-full rounded-[8px] bg-recessed p-0.5 sm:order-none sm:w-auto">
            {GRAPH_MODES.map((m) => (
              <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
                tabIndex={mode === m ? 0 : -1} onKeyDown={(e) => rovingKeyDown(e, GRAPH_MODES, mode, setMode)}
                title={MODE_COPY[m].hint}
                className={cx(
                  "h-11 flex-1 rounded-[6px] px-3 text-[13px] font-medium transition-colors duration-[var(--dur-fast)] sm:h-7 sm:flex-none sm:text-[12.5px]",
                  mode === m ? "bg-panel text-ink shadow-elev-1" : "text-muted hover:text-ink",
                )}>
                {MODE_COPY[m].label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {busy && <span role="status" className="text-[12px] text-muted">Traversing…</span>}
            <span className="hidden sm:contents"><Chip>{nodes.length} entities · {edges.length} links</Chip></span>
            {phone && mode === "simple" && view === "graph" && (
              <Button variant="ghost" ariaPressed={phoneDiagram} onClick={() => setPhoneDiagram((d) => !d)}>
                Diagram
              </Button>
            )}
            <Button variant="ghost" ariaLabel="Show graph" ariaPressed={view === "graph"} onClick={() => setView("graph")}><LayoutGrid size={14} /></Button>
            <Button variant="ghost" ariaLabel="Show as list" ariaPressed={view === "list"} onClick={() => setView("list")}><List size={14} /></Button>
            <Button onClick={() => dispatch({ type: "reset", graph })}><RotateCcw size={13} aria-hidden /> Reset</Button>
            <Button variant="ghost" ariaLabel={full ? "Exit full screen" : "Full-screen graph"} ariaPressed={full} onClick={() => setFull((f) => !f)}>
              {full ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </Button>
          </div>
        </div>
        {opError ? <div className="p-3"><ErrorState error={opError} compact /></div> : null}
        <div className="min-h-0 flex-1">
          {nodes.length === 0 ? (
            <div className="p-6"><EmptyState title="Nothing to show" icon={<Network size={22} />}>
              Every class or relationship is filtered out, or the data source returned no entities.
            </EmptyState></div>
          ) : view === "graph" && phone && mode === "simple" && !phoneDiagram ? (
            <HierarchyOutline nodes={nodes} edges={edges} alerts={alerts} selected={state.selectedNode}
              onSelect={(id) => dispatch({ type: "select-node", id })} />
          ) : view === "graph" ? (
            <GraphCanvas nodes={nodes} edges={edges} selectedNode={state.selectedNode} selectedEdge={state.selectedEdge}
              highlight={highlight} pathNodes={pathNodes} pathEdges={pathEdges} expanded={expanded}
              onSelectNode={(id) => dispatch({ type: "select-node", id })} onSelectEdge={(id) => dispatch({ type: "select-edge", id })}
              onActivateNode={activateNode} onExpand={expand} fitKey={`${fitKey}|${full}`} compact={!wide} mode={mode} alerts={alerts} />
          ) : (
            <div className="h-full overflow-auto p-3">
              <table className="w-full text-left text-[13px]">
                <caption className="sr-only">Visible entities</caption>
                <thead className="text-[11.5px] uppercase tracking-[0.06em] text-muted">
                  <tr><th className="py-1.5 pr-3">Entity</th><th className="pr-3">Class</th><th className="pr-3">Id</th><th className="pr-3">Open incidents</th><th className="text-right">Links</th></tr>
                </thead>
                <tbody>
                  {[...nodes].sort((a, b) => a.class_name.localeCompare(b.class_name) || a.label.localeCompare(b.label)).map((n) => (
                    <tr key={n.id} className={`border-t border-hairline ${n.id === state.selectedNode ? "bg-accent-soft" : ""}`}>
                      <td className="py-1.5 pr-3">
                        <button type="button" className="text-ink hover:underline" onClick={() => dispatch({ type: "select-node", id: n.id })}>{n.label}</button>
                      </td>
                      <td className="pr-3 text-body"><span aria-hidden className="mr-1 text-muted">{visualFor(n.class_name).glyph}</span>{visualFor(n.class_name).label}</td>
                      <td className="pr-3 font-mono text-[12px] text-muted">{n.entity_id}</td>
                      <td className="pr-3 text-[12px]">{alerts.get(n.id) ? <span className={alerts.get(n.id)!.critical ? "text-danger" : "text-warning"}>{alertText(alerts.get(n.id)!)}</span> : <span className="text-muted">None</span>}</td>
                      <td className="tnum text-right text-body">{n.degree}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <p className="hidden border-t border-hairline px-3 py-1.5 text-[11.5px] text-muted sm:block" aria-live="polite">
          <span className="font-medium text-body">{MODE_COPY[mode].label}:</span> {MODE_COPY[mode].hint}{" "}
          <span className="text-faint" aria-hidden>·</span> Click to select · double-click or <kbd className="font-mono">E</kbd> to expand
          {mode === "expert" && <> · dashed links violate the ontology&apos;s domain/range</>}
        </p>
      </section>

      {/* Right: inspector */}
      {(wide || hasDetail) && (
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
          wide
            ? "border-l border-hairline"
            : "rv-sheet fixed inset-x-0 bottom-0 z-30 rounded-t-[var(--radius-sheet)] border-t border-hairline pb-[var(--safe-bottom)] shadow-elev-3",
          !wide && (sheetMin ? "max-h-[112px] overflow-hidden" : "max-h-[62dvh]"),
        )}
      >
        {!wide && (
          <div className="sticky top-0 z-10 flex justify-center bg-panel">
            <button type="button" onClick={() => setMinimisedFor(sheetMin ? null : detailKey)} aria-expanded={!sheetMin}
              aria-label={sheetMin ? "Expand details" : "Minimise details"}
              className="flex h-7 w-full items-center justify-center text-muted">
              <span aria-hidden className="mr-2 h-1 w-9 rounded-full bg-hairline" />
              {sheetMin ? <ChevronUp size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}
            </button>
          </div>
        )}
        {state.path && <PathPanel path={state.path} onClear={() => dispatch({ type: "clear-path" })} onSelectEdge={(id) => dispatch({ type: "select-edge", id })} />}
        {selected ? (
          <NodeInspector node={selected} expanded={Boolean(state.expansions[selected.id])} busy={busy}
            onExpand={() => expand(selected.id)} onCollapse={() => dispatch({ type: "collapse", id: selected.id })}
            onFocus={() => focus(selected.id)} onSelectNode={(id) => (state.nodes[id] ? dispatch({ type: "select-node", id }) : focus(id))}
            onSelectEdge={(id) => dispatch({ type: "select-edge", id })} onFindPath={(t) => findPath(selected.id, t)}
            onClose={closeDetails} />
        ) : selectedEdge ? (
          <EdgeInspector edge={selectedEdge} nodes={state.nodes} properties={ontoQ.data?.properties ?? []}
            onSelectNode={(id) => dispatch({ type: "select-node", id })} onClose={() => dispatch({ type: "select-edge", id: null })} />
        ) : (
          <div className="p-5">
            <EmptyState title="Select an entity or relationship" icon={<Network size={22} />}>
              Its properties, lineage, evidence and explainable insight appear here.
            </EmptyState>
          </div>
        )}
      </aside>
      )}
    </div>
  );
}
