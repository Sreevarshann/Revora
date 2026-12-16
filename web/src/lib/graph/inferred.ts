/**
 * Inferred relationships for the diagram, from GET /api/v1/ontology/inferences
 * (include_types=false). Only relationship predicates between two entities already drawn are
 * kept; class memberships (rdf:type) are never drawn as edges, and an inferred fact that the
 * data already asserts is not drawn twice. Each edge keeps its full proof for the inspector.
 */
import type { EdgeOut, Inferences } from "@/lib/api/types";

export type Inference = Inferences["items"][number];

export interface InferredEdge {
  id: string;
  source: string;
  target: string;
  predicate: string;
  label: string;
  inference: Inference;
}

const TYPE_PREDICATES = new Set(["type", "rdf:type", "a", "http://www.w3.org/1999/02/22-rdf-syntax-ns#type"]);

const LABELS: Record<string, string> = {
  owns: "owns",
  ownedBy: "owned by",
  runsOn: "runs on",
  hosts: "hosts",
  affects: "affects",
  affectedBy: "affected by",
  dependsOn: "depends on",
  dependencyOf: "needed by",
};

const local = (p: string) => p.replace(/^.*[#/:]/, "");

/** "affectedBy" → "affected by"; known ontology properties use their established phrase. */
export function predicateLabel(predicate: string): string {
  const p = local(predicate);
  return LABELS[p] ?? p.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
}

export const inferredId = (s: string, p: string, o: string) => `inf:${s}|${local(p)}|${o}`;

export function inferredEdges(items: readonly Inference[], drawn: ReadonlySet<string>, asserted: readonly EdgeOut[]): InferredEdge[] {
  const have = new Set(asserted.map((e) => `${e.source}|${e.property ?? e.relationship}|${e.target}`));
  const out = new Map<string, InferredEdge>();
  for (const it of items) {
    if (TYPE_PREDICATES.has(it.predicate)) continue;
    if (!drawn.has(it.subject) || !drawn.has(it.object) || it.subject === it.object) continue;
    const p = local(it.predicate);
    if (have.has(`${it.subject}|${p}|${it.object}`)) continue;
    const id = inferredId(it.subject, p, it.object);
    if (!out.has(id)) out.set(id, { id, source: it.subject, target: it.object, predicate: p, label: predicateLabel(p), inference: it });
  }
  return [...out.values()].sort((a, b) => a.id.localeCompare(b.id));
}

/** One node of a proof tree, as returned in an inference's `explanation`. */
export interface ProofNode {
  fact: [string, string, string];
  rule: string;
  source?: string;
  premises: ProofNode[];
}

/** Normalises the loosely typed `explanation` object into a proof tree; tolerant of missing parts. */
export function proofTree(x: unknown): ProofNode | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const fact = Array.isArray(o.fact) && o.fact.length === 3 ? (o.fact.map(String) as [string, string, string]) : null;
  if (!fact) return null;
  const premises = Array.isArray(o.premises) ? o.premises.map(proofTree).filter((p): p is ProofNode => p !== null) : [];
  return { fact, rule: typeof o.rule === "string" ? o.rule : "unknown", source: typeof o.source === "string" ? o.source : undefined, premises };
}
