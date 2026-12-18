"use client";

import { Sparkles } from "lucide-react";

import { useInferences } from "@/lib/api/hooks";

import { AnimatedNumber, Evidence, GuidedNote, Reveal, Term, Tile } from "../ui/canvas";
import { Clamp, Chip, LoadingBlock, Mono } from "../ui/primitives";
import { ErrorState, ProvenanceBar } from "../ui/states";

import { factSentence, parseProof, pickExamples, reasoningVerdict, type ProofNode } from "./logic";
import { GrowBar, SubHeading, VerdictLine } from "./ui";

export function ProofTree({ node, depth = 0 }: { node: ProofNode; depth?: number }) {
  const asserted = node.rule === "asserted";
  return (
    <li className="min-w-0">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-[13.5px] text-ink">{factSentence(node.fact)}</span>
        {asserted ? <Chip tone="verified">recorded</Chip> : <Chip tone="accent">rule {node.rule}</Chip>}
      </div>
      <p className="mt-0.5 break-all font-mono text-[12px] text-muted">
        {node.fact.join("  ")}
        {node.source && <> · from {node.source}</>}
      </p>
      {node.premises.length > 0 && depth < 6 && (
        <ul className="mt-1.5 space-y-1.5 border-l-2 border-hairline pl-3">
          {node.premises.map((p, i) => <ProofTree key={i} node={p} depth={depth + 1} />)}
        </ul>
      )}
    </li>
  );
}

export function ReasoningSection() {
  const q = useInferences({ includeTypes: true });
  const d = q.data;
  const rules = d ? Object.entries(d.by_rule).sort((a, b) => b[1] - a[1]) : [];
  const max = Math.max(1, ...rules.map(([, n]) => n));
  return (
    <Tile id="reasoning" className="scroll-mt-24" title="What follows from the recorded facts?" eyebrow="Reasoning" icon={<Sparkles size={15} />}>
      <div className="space-y-4">
        <Clamp className="max-w-3xl text-[15px] leading-relaxed text-body">
          Some facts are never written down but follow from the ontology&rsquo;s rules. If an incident affects an application, the application
          is affected by the incident. This is <Term id="inference">inference</Term>. Every inferred fact below carries its proof, back to the
          recorded rows it came from. Inferred facts are kept separate and never mixed into the recorded data.
        </Clamp>
        <div aria-live="polite" className="space-y-4">
          {q.isLoading && <LoadingBlock label="Running the reasoner" rows={3} />}
          {q.error && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
          {d && (
            <>
              <VerdictLine verdict={reasoningVerdict(d)} large />
              <ProvenanceBar provenance={d.provenance} compact />
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { label: "Recorded facts", value: d.asserted_facts, hint: "read from the data" },
                  { label: "Inferred facts", value: d.inferred_facts, hint: "derived by the rules" },
                  { label: "Schema rules used", value: d.schema_axioms_used, hint: "from the ontology" },
                  { label: "Contradictions", value: d.inconsistencies.length, hint: "disjoint-class check" },
                ].map((s) => (
                  <div key={s.label} className="min-w-0 rounded-[14px] bg-recessed px-3 py-2.5">
                    <dt className="text-[13px] text-muted">{s.label}</dt>
                    <dd className="mt-0.5 font-display text-[22px] font-semibold leading-none tracking-[-0.02em] text-ink"><AnimatedNumber value={s.value} /></dd>
                    <dd className="mt-1 text-[12.5px] text-muted">{s.hint}</dd>
                  </div>
                ))}
              </dl>

              {d.inconsistencies.length > 0 && (
                <div className="rounded-[14px] bg-danger-soft px-3.5 py-3 text-[14px] text-danger">
                  <p className="font-medium">Contradictions found</p>
                  <pre className="mt-1 whitespace-pre-wrap break-words font-mono text-[12.5px]">{JSON.stringify(d.inconsistencies, null, 2)}</pre>
                </div>
              )}

              <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
                <section aria-labelledby="rules-h" className="min-w-0 space-y-2.5">
                  <SubHeading id="rules-h">Which rules produced them</SubHeading>
                  <ul className="space-y-3">
                    {rules.map(([rule, n], i) => (
                      <li key={rule} className="min-w-0">
                        <div className="flex items-baseline justify-between gap-3 text-[14px]">
                          <span className="min-w-0 text-body">{d.rules[rule] ?? rule}</span>
                          <span className="tnum shrink-0 font-semibold text-ink">{n}</span>
                        </div>
                        <GrowBar value={n} max={max} delay={0.06 * i} className="mt-1" />
                        <Mono className="mt-0.5 block text-[12px] text-muted">{rule}</Mono>
                      </li>
                    ))}
                  </ul>
                  <p className="text-[13px] text-muted">
                    Finished {d.complete ? "completely" : `early (${d.stopped_by ?? "limit reached"})`} in {d.rounds} rounds, {d.duration_ms} ms.
                  </p>
                </section>

                <section aria-labelledby="examples-h" className="min-w-0 space-y-2.5">
                  <SubHeading id="examples-h">Examples, with their proof</SubHeading>
                  <GuidedNote>Open a proof to see each step, down to the table or ontology file it was read from.</GuidedNote>
                  <ul className="space-y-2">
                    {pickExamples(d).map((it, i) => {
                      const proof = parseProof(it.explanation);
                      return (
                        <Reveal as="li" index={i} key={`${it.subject}-${it.predicate}-${it.object}`} className="min-w-0 space-y-2 rounded-[14px] border border-hairline px-3.5 py-3">
                          <p className="text-[14.5px] font-medium text-ink">{factSentence([it.subject, it.predicate, it.object])}</p>
                          <p className="text-[13.5px] text-muted">Because: {it.rule_description}</p>
                          {proof && (
                            <Evidence title="Show the proof" summary={it.rule}>
                              <ul className="space-y-1.5">
                                <ProofTree node={proof} />
                              </ul>
                            </Evidence>
                          )}
                        </Reveal>
                      );
                    })}
                  </ul>
                  {d.total_matching > d.items.length && (
                    <p className="text-[13px] text-muted">
                      Showing examples from the first {d.items.length} of {d.total_matching} inferred facts.
                    </p>
                  )}
                </section>
              </div>

              <Evidence title="How the reasoner works" summary="OWL 2 RL profile">
                <p className="leading-relaxed">{d.profile}</p>
                <p className="mt-2 font-mono text-[12.5px] text-muted">
                  Limits: {Object.entries(d.limits).map(([k, v]) => `${k}=${v}`).join(" · ")}
                </p>
              </Evidence>
            </>
          )}
        </div>
      </div>
    </Tile>
  );
}
