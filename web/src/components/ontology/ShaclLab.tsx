"use client";

import { ArrowDown, CheckCircle2, FlaskConical, Minus, Plus, RotateCcw, ShieldAlert, ShieldCheck } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { useShacl, useShaclExperiment, useShaclScenarios, useSource } from "@/lib/api/hooks";
import type { ShaclExperiment, Triple } from "@/lib/api/types";

import { CodeBlock, SubHeading } from "../governance/ui";
import { Evidence, Term, useMotionPresets } from "../ui/canvas";
import { cx } from "../ui/cx";
import { Button, Chip, LoadingBlock, Mono } from "../ui/primitives";
import { ErrorState, ProvenanceBar } from "../ui/states";

import { Chapter, TryIt } from "./Chapter";
import { shapeBlocks } from "./lab";

function ChangeLine({ t, kind }: { t: Triple; kind: "removed" | "added" }) {
  const removed = kind === "removed";
  return (
    <li className={cx("flex items-start gap-2 rounded-[10px] px-2.5 py-1.5 font-mono text-[13px]", removed ? "bg-danger-soft text-danger" : "bg-verified-soft text-verified")}>
      {removed ? <Minus size={13} aria-hidden className="mt-0.5 shrink-0" /> : <Plus size={13} aria-hidden className="mt-0.5 shrink-0" />}
      <span className="sr-only">{removed ? "Removed:" : "Added:"}</span>
      <span className={cx("min-w-0 break-all", removed && "line-through decoration-1")}>
        {t.subject} {t.predicate} {t.object}
      </span>
    </li>
  );
}

function Outcome({ exp, shapesTtl, baselineViolations }: { exp: ShaclExperiment; shapesTtl?: string; baselineViolations: number }) {
  const { fade, reduce } = useMotionPresets();
  const r = exp.report;
  const caused = r.results.filter((x) => x.severity === "violation" && x.node_id === exp.target);
  return (
    <motion.div initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={fade} className="space-y-3 rounded-[16px] bg-recessed p-4">
      <div>
        <SubHeading>1 · The change, on a copy of the live graph</SubHeading>
        <p className="mt-1 text-[14px] text-body">
          Applied to <span className="font-medium text-ink">{exp.target_label}</span> <Mono>{exp.target}</Mono>.
        </p>
        <ul className="mt-2 space-y-1">
          {exp.removed.map((t) => <ChangeLine key={`r${t.predicate}${t.object}`} t={t} kind="removed" />)}
          {exp.added.map((t) => <ChangeLine key={`a${t.predicate}${t.object}`} t={t} kind="added" />)}
        </ul>
      </div>
      <ArrowDown size={16} aria-hidden className="mx-auto text-muted" />
      <div>
        <SubHeading>2 · What pySHACL reports</SubHeading>
        <p className={cx("mt-1.5 flex items-center gap-2 text-[15px] font-medium", r.conforms ? "text-verified" : "text-danger")}>
          {r.conforms ? <ShieldCheck size={17} aria-hidden /> : <ShieldAlert size={17} aria-hidden />}
          {r.conforms ? "Still conforms" : `Does not conform: ${r.violations} violation${r.violations === 1 ? "" : "s"} (the live graph has ${baselineViolations})`}
        </p>
        <ul className="mt-2 space-y-2">
          {caused.map((v) => (
            <li key={`${v.shape}${v.path}`} className="rounded-[12px] border border-hairline bg-panel p-3 text-[14px]">
              <p className="font-medium text-ink">{v.message}</p>
              <p className="mt-1 flex flex-wrap gap-1.5 text-[13px] text-muted">
                <Chip tone="danger">{v.constraint?.replace(/^sh:/, "").replace(/ConstraintComponent$/, "") ?? "constraint"}</Chip>
                <span>shape <Mono>{v.shape}</Mono></span>
                {v.path && <span>path <Mono>{v.path}</Mono></span>}
                {v.value && <span>value <Mono>{v.value}</Mono></span>}
              </p>
            </li>
          ))}
        </ul>
      </div>
      <Evidence title="The shape that caught it" summary={exp.scenario.expected_shape}>
        {shapeBlocks(shapesTtl, exp.scenario.expected_shape).map((b) => <CodeBlock key={b.slice(0, 40)} label="SHACL shape">{b}</CodeBlock>)}
        <p className="mt-2 text-[13px] text-muted">
          {exp.note} Engine: {r.engine}; {r.data_triples} data triples, {r.node_shapes} node shapes.
        </p>
      </Evidence>
    </motion.div>
  );
}

export function ShaclChapter() {
  const live = useShacl();
  const scenarios = useShaclScenarios();
  const run = useShaclExperiment();
  const shapesTtl = useSource("shapes").data;
  const exp = run.data;
  const L = live.data;
  return (
    <Chapter
      id="shacl"
      number={5}
      title="SHACL constraints: rules the data must follow"
      icon={<CheckCircle2 size={15} />}
      guided={
        <>
          The ontology says what <em>can</em> be true. <Term id="shacl">SHACL</Term> says what <em>must</em> be true for the data to be trusted: every
          application needs an owner, every incident must affect a technology asset, severities come from a fixed list. Break a rule below and watch the
          validator catch it. Each experiment runs on a temporary copy, so the real data is never changed.
        </>
      }
      expert={
        <>
          W3C SHACL shapes in <Mono>ontology/shapes.ttl</Mono> run with pySHACL (inference none; the asserted <Mono>rdfs:subClassOf</Mono> triples are supplied
          as <Mono>ont_graph</Mono> so <Mono>sh:targetClass</Mono> follows SHACL instance semantics). A scenario mutates an in-memory copy of the live RDF view
          and re-validates it. Scenarios are a closed list: no visitor-supplied RDF, shapes or SPARQL reach the engine.
        </>
      }
    >
      <div aria-live="polite">
        {live.isLoading && <LoadingBlock label="Validating the live graph" rows={1} />}
        {live.error && <ErrorState error={live.error} onRetry={() => void live.refetch()} />}
        {L && (
          <p className={cx("flex flex-wrap items-center gap-2 rounded-[14px] px-3.5 py-2.5 text-[14.5px]", L.conforms ? "bg-verified-soft text-verified" : "bg-warning-soft text-warning")}>
            {L.conforms ? <ShieldCheck size={16} aria-hidden /> : <ShieldAlert size={16} aria-hidden />}
            <span className="font-medium">{L.conforms ? "The live graph conforms." : `The live graph has ${L.violations} violation(s).`}</span>
            <span className="text-body">
              {L.focus_nodes} entities, {L.data_triples} triples, {L.node_shapes} node shapes, {L.warnings} warning{L.warnings === 1 ? "" : "s"}.
            </span>
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TryIt>Break a rule</TryIt>
        {exp && (
          <Button variant="ghost" onClick={() => run.reset()}>
            <RotateCcw size={14} aria-hidden /> Back to the live data
          </Button>
        )}
      </div>
      {scenarios.error && <ErrorState error={scenarios.error} onRetry={() => void scenarios.refetch()} />}
      <ul className="grid gap-2.5 sm:grid-cols-2">
        {(scenarios.data ?? []).map((s) => {
          const on = exp?.scenario.id === s.id || (run.isPending && run.variables === s.id);
          return (
            <li key={s.id}>
              <button
                type="button"
                aria-pressed={on}
                disabled={run.isPending}
                onClick={() => run.mutate(s.id)}
                className={cx(
                  "flex h-full w-full items-start gap-3 rounded-[14px] border p-3 text-left transition-colors disabled:cursor-wait",
                  on ? "border-[color:var(--accent-fill)] bg-accent-soft" : "border-hairline bg-recessed hover:border-hairline-strong",
                )}
              >
                <FlaskConical size={16} aria-hidden className="mt-0.5 shrink-0 text-accent" />
                <span className="min-w-0">
                  <span className="block text-[14.5px] font-medium text-ink">{s.title}</span>
                  <span className="mt-0.5 block text-[13.5px] text-muted">{s.description}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div aria-live="polite">
        {run.isPending && <LoadingBlock label="Validating the changed copy with pySHACL" rows={2} />}
        {run.error && <ErrorState error={run.error} />}
        <AnimatePresence mode="wait">{exp && !run.isPending && <Outcome key={exp.scenario.id} exp={exp} shapesTtl={shapesTtl} baselineViolations={L?.violations ?? 0} />}</AnimatePresence>
      </div>
      {L && <ProvenanceBar provenance={L.provenance} compact />}
    </Chapter>
  );
}
