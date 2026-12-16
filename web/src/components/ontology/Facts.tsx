"use client";

import { Brain, Quote } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";

import { useGraph, useInferences, useTriples } from "@/lib/api/hooks";
import type { NodeOut, Triple } from "@/lib/api/types";

import { ClassBadge } from "../explorer/ClassBadge";
import { factSentence, parseProof, type Fact } from "../governance/logic";
import { ProofTree } from "../governance/Reasoning";
import { CodeBlock, GrowBar, SubHeading } from "../governance/ui";
import { Evidence, Segmented, Term, useMotionPresets } from "../ui/canvas";
import { cx } from "../ui/cx";
import { Chip, LoadingBlock, Mono } from "../ui/primitives";
import { ErrorState, ProvenanceBar } from "../ui/states";

import { Chapter, TryIt } from "./Chapter";

const CLASS_ORDER = ["Department", "Application", "CloudResource", "Incident"];

/** Choose the entity the triples and reasoning chapters study. */
export function EntityPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const g = useGraph();
  const nodes = [...(g.data?.nodes ?? [])].sort(
    (a, b) => CLASS_ORDER.indexOf(a.class_name) - CLASS_ORDER.indexOf(b.class_name) || a.label.localeCompare(b.label),
  );
  const current = nodes.find((n) => n.id === value);
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-[16px] border border-hairline bg-panel p-3 shadow-[var(--shadow-1)]">
      {current ? <ClassBadge cls={current.class_name} size={34} /> : <span className="size-[34px]" />}
      <label className="min-w-0 flex-1 text-[12px] text-muted">
        Studying this entity (used by concepts 3 and 4)
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="mt-1 block w-full min-w-0 rounded-[10px] border border-hairline bg-recessed px-2.5 py-1.5 text-[14px] font-medium text-ink"
        >
          {!current && <option value={value}>{value}</option>}
          {CLASS_ORDER.map((cls) => {
            const group = nodes.filter((n) => n.class_name === cls);
            if (!group.length) return null;
            return (
              <optgroup key={cls} label={cls}>
                {group.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label} ({n.entity_id})
                  </option>
                ))}
              </optgroup>
            );
          })}
        </select>
      </label>
      {g.error && <ErrorState error={g.error} compact />}
    </div>
  );
}

function useLabels(): (id: string) => string {
  const g = useGraph();
  const byId = new Map((g.data?.nodes ?? []).map((n: NodeOut) => [n.id, n.label]));
  return (id) => byId.get(id) ?? id;
}

function TermCell({ text, kind }: { text: string; kind: "subject" | "predicate" | "iri" | "literal" }) {
  return (
    <span
      className={cx(
        "inline-block whitespace-nowrap rounded-[7px] px-1.5 py-0.5 font-mono text-[12px]",
        kind === "subject" && "bg-accent-soft text-accent",
        kind === "predicate" && "bg-panel text-ink shadow-[var(--shadow-1)]",
        kind === "iri" && "bg-recessed text-ink",
        kind === "literal" && "bg-verified-soft text-verified",
      )}
    >
      {text}
    </span>
  );
}

function TripleRows({ triples, focus }: { triples: Triple[]; focus: string }) {
  const { reduce } = useMotionPresets();
  return (
    <div className="overflow-x-auto rounded-[14px] border border-hairline">
      <table className="w-full min-w-[520px] border-collapse text-left">
        <caption className="sr-only">RDF triples about the selected entity</caption>
        <thead>
          <tr className="text-[11px] uppercase tracking-[0.1em] text-muted">
            <th scope="col" className="px-3 py-2 font-semibold">Subject</th>
            <th scope="col" className="px-3 py-2 font-semibold">Predicate</th>
            <th scope="col" className="px-3 py-2 font-semibold">Object</th>
          </tr>
        </thead>
        <tbody>
          {triples.map((t, i) => (
            <motion.tr
              key={`${t.subject}|${t.predicate}|${t.object}`}
              initial={reduce ? false : { opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.25, delay: reduce ? 0 : Math.min(i, 12) * 0.035 }}
              className="border-t border-hairline"
            >
              <td className="px-3 py-1.5 align-top"><TermCell text={t.subject} kind={t.subject === focus ? "subject" : "iri"} /></td>
              <td className="px-3 py-1.5 align-top"><TermCell text={t.predicate} kind="predicate" /></td>
              <td className="px-3 py-1.5 align-top"><TermCell text={t.object} kind={t.object === focus ? "subject" : t.object_kind === "literal" ? "literal" : "iri"} /></td>
            </motion.tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TriplesChapter({ entity }: { entity: string }) {
  const q = useTriples(entity);
  const [view, setView] = useState<"table" | "turtle">("table");
  const d = q.data;
  const focus = d ? d.triples[0]?.subject ?? "" : "";
  return (
    <Chapter
      id="triples"
      number={3}
      title="RDF triples: every fact is a three-part sentence"
      icon={<Quote size={15} />}
      guided={
        <>
          Underneath the map, every fact is stored as an <Term id="triple">RDF triple</Term>: a subject, a predicate and an object, like a short sentence.
          “Orion Identity runs on orion-auth-01” is one triple. Because every system that speaks <Term id="rdf-owl">RDF</Term> reads the same three-part
          form, the facts can move between tools without being re-explained. These are the real triples Revora builds from Snowflake for the entity you picked.
        </>
      }
      expert={
        <>
          The asserted RDF view of the entity graph, built from CORE rows and mapped <Mono>ENTITY_RELATIONSHIPS</Mono> edges with IRIs{" "}
          <Mono>https://revora.dev/data/&lt;Class&gt;/&lt;id&gt;</Mono> (the R2RML subject template). It is the exact graph pySHACL validates in concept 5;
          inferred triples are kept apart (concept 4).
        </>
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TryIt>Read the facts</TryIt>
        <Segmented label="Show triples as" size="sm" value={view} onChange={setView} options={[{ value: "table", label: "Table" }, { value: "turtle", label: "Turtle" }]} />
      </div>
      <div aria-live="polite" className="space-y-3">
        {q.isLoading && <LoadingBlock label="Building the triples" rows={4} />}
        {q.error && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
        {d && (
          <>
            <p className="text-[13.5px] text-body">
              <span className="tnum font-semibold text-ink">{d.triples.length}</span> triples mention <span className="font-medium text-ink">{d.label}</span>, out of{" "}
              <span className="tnum font-semibold text-ink">{d.graph_triples}</span> in the whole graph. Highlighted terms are the entity itself;{" "}
              <span className="rounded-[6px] bg-verified-soft px-1 text-verified">green</span> objects are plain values (literals), the rest are links to other entities.
            </p>
            {view === "table" ? <TripleRows triples={d.triples} focus={focus} /> : <CodeBlock label={`Turtle for ${d.label}`}>{d.turtle}</CodeBlock>}
            <Evidence title="How these triples are built" summary={d.iri}>
              <p className="text-[12.5px] leading-relaxed">{d.method}</p>
              <ProvenanceBar provenance={d.provenance} compact className="mt-2" />
            </Evidence>
          </>
        )}
      </div>
    </Chapter>
  );
}

export function ReasoningChapter({ entity }: { entity: string }) {
  const q = useInferences({ entity, includeTypes: true, limit: 200 });
  const triples = useTriples(entity);
  const label = useLabels();
  const [open, setOpen] = useState<number | null>(0);
  const d = q.data;
  const asserted = (triples.data?.triples ?? []).filter((t) => t.object_kind === "iri");
  const rules = d ? Object.entries(d.by_rule).sort((a, b) => b[1] - a[1]) : [];
  const mine = d?.items ?? [];
  const byRule = mine.reduce<Record<string, number>>((m, i) => ({ ...m, [i.rule]: (m[i.rule] ?? 0) + 1 }), {});
  return (
    <Chapter
      id="reasoning"
      number={4}
      title="OWL reasoning: asserted and inferred facts"
      icon={<Brain size={15} />}
      guided={
        <>
          Some facts are written in the data (asserted). Others follow from the ontology&rsquo;s rules (<Term id="inference">inferred</Term>). If the data says
          an incident <em>affects</em> an application, and the ontology says <em>affected by</em> is its inverse, then the application <em>is affected by</em> the
          incident, though no table says so. Because an Application is a Technology Asset, it is also a Business Entity. Open any inferred fact to see its proof.
        </>
      }
      expert={
        <>
          Bounded forward chaining with OWL 2 RL/RDF rules (cax-sco, prp-dom, prp-rng, prp-inv1/2, prp-trp) and the cax-dw disjointness check, run over the
          asserted graph to a fixpoint. Inferred facts are never merged into the asserted graph; each carries its rule and a proof down to asserted leaves.
          This is not OWL 2 DL: no cardinality, property chains, equality or existentials.
        </>
      }
    >
      <TryIt>Compare what is stored with what follows</TryIt>
      <div aria-live="polite">
        {q.isLoading && <LoadingBlock label="Running the reasoner" rows={4} />}
        {q.error && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
        {d && (
          <div className="grid gap-4 lg:grid-cols-2">
            <section aria-labelledby="asserted-h" className="min-w-0 rounded-[16px] bg-recessed p-4">
              <div className="flex items-center justify-between gap-2">
                <SubHeading id="asserted-h">Asserted · read from Snowflake</SubHeading>
                <Chip tone="verified">{asserted.length}</Chip>
              </div>
              <ul className="mt-3 space-y-1.5">
                {asserted.map((t) => (
                  <li key={`${t.subject}${t.predicate}${t.object}`} className="rounded-[10px] bg-panel px-3 py-2 text-[13px] text-body shadow-[var(--shadow-1)]">
                    {t.subject.replace(/^data:/, "")} <span className="font-medium text-ink">{t.predicate.replace(/^\w+:/, "")}</span> {t.object.replace(/^(data|rev):/, "")}
                  </li>
                ))}
                {triples.isLoading && <LoadingBlock rows={2} />}
              </ul>
            </section>
            <section aria-labelledby="inferred-h" className="min-w-0 rounded-[16px] border border-dashed border-[color:var(--accent-fill)] p-4">
              <div className="flex items-center justify-between gap-2">
                <SubHeading id="inferred-h">Inferred · derived by the rules</SubHeading>
                <Chip tone="accent">{d.total_matching}</Chip>
              </div>
              {mine.length === 0 ? (
                <p className="mt-3 text-[13px] text-muted">Nothing new follows about this entity.</p>
              ) : (
                <ul className="mt-3 space-y-1.5">
                  {mine.map((i, n) => {
                    const proof = parseProof(i.explanation);
                    const isOpen = open === n;
                    return (
                      <li key={`${i.subject}${i.predicate}${i.object}`} className="rounded-[10px] bg-panel shadow-[var(--shadow-1)]">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => setOpen(isOpen ? null : n)}
                          className="flex w-full flex-wrap items-center gap-2 px-3 py-2 text-left text-[13px] text-body"
                        >
                          <span className="min-w-0 flex-1">{factSentence([label(i.subject), i.predicate, i.predicate === "rdf:type" ? i.object : label(i.object)] as Fact)}</span>
                          <Chip tone="accent">{i.rule}</Chip>
                        </button>
                        {isOpen && proof && (
                          <div className="border-t border-hairline px-3 py-2.5">
                            <p className="mb-1.5 text-[12px] text-muted">{i.rule_description}</p>
                            <ul>
                              <ProofTree node={proof} />
                            </ul>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        )}
        {d && (
          <Evidence className="mt-4" title="Reasoner profile and counts" summary={`${d.asserted_facts} asserted → ${d.inferred_facts} inferred in ${d.rounds} rounds`}>
            <p className="text-[12.5px] leading-relaxed">{d.profile}</p>
            <ul className="mt-3 space-y-2">
              {rules.map(([rule, n], k) => (
                <li key={rule} className="grid grid-cols-[88px_minmax(0,1fr)_auto] items-center gap-2 text-[12.5px]">
                  <Mono>{rule}</Mono>
                  <GrowBar value={n} max={Math.max(1, ...rules.map(([, v]) => v))} delay={k * 0.05} />
                  <span className="tnum text-muted">
                    {n} in the graph{byRule[rule] ? ` · ${byRule[rule]} here` : ""}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[12px] text-muted">
              Contradictions found by the disjointness check: {d.inconsistencies.length}. Completed: {d.complete ? "yes" : `no (${d.stopped_by})`}, in {d.duration_ms} ms.
            </p>
            <ProvenanceBar provenance={d.provenance} compact className="mt-2" />
          </Evidence>
        )}
      </div>
    </Chapter>
  );
}
