/**
 * Pure helpers for the Trust centre: plain-English verdicts and sentences computed only from
 * live API responses. Nothing here invents a number; every count comes from the response.
 */
import type { DataQuality, IncidentSummary, Inferences, ModelLibrary, NativeMetrics, RoundTrip, ShaclReport, ShaclResult } from "@/lib/api/types";

export type VerdictTone = "ok" | "warn" | "bad" | "neutral";

export interface Verdict {
  tone: VerdictTone;
  text: string;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "unresolved_critical_incidents" → "Unresolved critical incidents". */
export function humanizeKey(key: string): string {
  const s = key.replaceAll("_", " ").toLowerCase().trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "TechnologyAsset" → "technology asset", "CLOUD_RESOURCES" → "cloud resources". */
export function humanizeName(name: string): string {
  if (name.includes("_") || name === name.toUpperCase()) return name.replaceAll("_", " ").toLowerCase();
  return name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
}

/* ── Reconciliation ─────────────────────────────────────────────────── */

export interface MetricRow {
  key: string;
  native: number | undefined;
  core: number | undefined;
  agree: boolean;
}

export function metricRows(n: NativeMetrics): MetricRow[] {
  const keys = [...new Set([...Object.keys(n.metrics), ...Object.keys(n.reconciliation.core_metrics)])];
  return keys.map((key) => {
    const native = n.metrics[key];
    const core = n.reconciliation.core_metrics[key];
    return { key, native, core, agree: native !== undefined && native === core };
  });
}

/** On fixture data the native view is never queried, so there is no agreement to report. */
/** True when the CORE summary was read from Snowflake, so the native semantic view can be asked too. */
export function isLiveSummary(summary: IncidentSummary | undefined): boolean {
  return Boolean(summary && summary.computation !== "fixture" && summary.provenance.source === "snowflake");
}

export function reconciliationVerdict(summary: IncidentSummary | undefined, native: NativeMetrics | undefined): Verdict | null {
  if (summary && !isLiveSummary(summary)) return { tone: "neutral", text: "Not checked: needs Snowflake" };
  if (!native) return null;
  const rows = metricRows(native);
  const agree = rows.filter((r) => r.agree).length;
  if (agree === rows.length && native.reconciliation.equal) return { tone: "ok", text: `All ${rows.length} governed metrics agree` };
  return { tone: "bad", text: `${rows.length - agree} of ${rows.length} governed metrics differ` };
}

/* ── Data quality ───────────────────────────────────────────────────── */

export function qualityCounts(q: DataQuality) {
  const total = q.checks.length;
  const passed = q.checks.filter((c) => c.passed).length;
  const failedErrors = q.checks.filter((c) => !c.passed && c.severity === "error").length;
  const failedWarnings = q.checks.filter((c) => !c.passed && c.severity !== "error").length;
  return { total, passed, failedErrors, failedWarnings, flaggedRows: q.warnings, rejectedRows: q.errors };
}

export function qualityVerdict(q: DataQuality): Verdict {
  const c = qualityCounts(q);
  if (c.passed === c.total) return { tone: "ok", text: `All ${c.total} data-quality checks pass` };
  if (c.failedErrors > 0) return { tone: "bad", text: `${plural(c.failedErrors, "blocking check")} failed of ${c.total}` };
  return { tone: "warn", text: `${c.passed} of ${c.total} checks pass, ${plural(c.failedWarnings, "warning")}` };
}

export function shaclVerdict(r: ShaclReport): Verdict {
  if (r.conforms && r.warnings === 0) return { tone: "ok", text: `All ${r.focus_nodes} entities follow the rules` };
  if (r.conforms) return { tone: "warn", text: `Rules followed, ${plural(r.warnings, "warning")}` };
  return { tone: "bad", text: `${plural(r.violations, "rule violation")}` };
}

const CONSTRAINT_PLAIN: Record<string, string> = {
  MinCount: "is missing something it must have",
  MaxCount: "has more values than allowed",
  Class: "points to the wrong kind of thing",
  Datatype: "has a value of the wrong type",
  NodeKind: "has a value of the wrong kind",
  In: "has a value outside the allowed list",
  Pattern: "has a value in the wrong format",
  MinLength: "has a value that is too short",
  MaxLength: "has a value that is too long",
  HasValue: "is missing a required value",
};

/** "Application:A-FERRO" → "Application A-FERRO". */
export function entityLabel(id: string): string {
  const i = id.indexOf(":");
  if (i <= 0) return id;
  return `${id.slice(0, i)} ${id.slice(i + 1)}`;
}

/** A plain sentence for one SHACL result. It deliberately does not repeat the rule's own message. */
export function shaclPlain(r: ShaclResult, subject?: string): string {
  const who = subject ?? (r.node_id ? entityLabel(r.node_id) : "An entity");
  const key = (r.constraint ?? "").replace(/^sh:/, "").replace(/ConstraintComponent$/, "");
  const what = CONSTRAINT_PLAIN[key] ?? "breaks a rule";
  const urgency = r.severity === "violation" ? "This must be fixed for the data to be valid." : "This is a warning; the data is still valid.";
  return `${who} ${what}. ${urgency}`;
}

/* ── Reasoning ──────────────────────────────────────────────────────── */

export type Fact = [string, string, string];

function term(s: string): string {
  return s.includes(":") && !s.startsWith("rdf") ? entityLabel(s) : s;
}

function article(word: string): string {
  return /^[aeiou]/i.test(word) ? "an" : "a";
}

/** "affectedBy" → "is affected by", "dependsOn" → "depends on". */
export function predicatePlain(p: string): string {
  const words = p.replace(/^[a-z]+:/, "").replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  return /\bby$/.test(words) && !words.startsWith("is ") ? `is ${words}` : words;
}

/** A fact as a sentence: "Application APP001 is a technology asset." */
export function factSentence([s, p, o]: Fact): string {
  if (p === "rdf:type" || p === "a") {
    const cls = humanizeName(o);
    return `${term(s)} is ${article(cls)} ${cls}.`;
  }
  if (p === "rdfs:subClassOf") {
    const a = humanizeName(s);
    const b = humanizeName(o);
    return `Every ${a} is ${article(b)} ${b}.`;
  }
  return `${term(s)} ${predicatePlain(p)} ${term(o)}.`;
}

export interface ProofNode {
  fact: Fact;
  rule: string;
  source?: string;
  premises: ProofNode[];
}

/** Reads the API's recursive explanation defensively; malformed parts are dropped, never invented. */
export function parseProof(raw: unknown): ProofNode | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const f = o.fact;
  if (!Array.isArray(f) || f.length !== 3 || !f.every((x) => typeof x === "string")) return null;
  const premises = Array.isArray(o.premises) ? o.premises.map(parseProof).filter((x): x is ProofNode => x !== null) : [];
  return {
    fact: f as Fact,
    rule: typeof o.rule === "string" ? o.rule : "unknown",
    source: typeof o.source === "string" ? o.source : undefined,
    premises,
  };
}

/** Up to `n` examples, one per rule first so each rule is illustrated. */
export function pickExamples(inf: Inferences, n = 4): Inferences["items"] {
  const out: Inferences["items"] = [];
  const seen = new Set<string>();
  for (const it of inf.items) {
    if (out.length >= n) break;
    if (!seen.has(it.rule)) {
      seen.add(it.rule);
      out.push(it);
    }
  }
  for (const it of inf.items) {
    if (out.length >= n) break;
    if (!out.includes(it)) out.push(it);
  }
  return out;
}

export function reasoningVerdict(inf: Inferences): Verdict {
  if (inf.inconsistencies.length > 0) return { tone: "bad", text: plural(inf.inconsistencies.length, "contradiction") + " found" };
  if (!inf.complete) return { tone: "warn", text: `Stopped early: ${inf.inferred_facts} facts inferred` };
  return { tone: "ok", text: `${inf.inferred_facts} facts inferred, no contradictions` };
}

/* ── Lineage ────────────────────────────────────────────────────────── */

export type LineageStage = "git" | "snowflake_registry" | "capture";
export const LINEAGE_STAGES: LineageStage[] = ["git", "snowflake_registry", "capture"];

export function byOrigin(lib: ModelLibrary): Record<LineageStage | "other", ModelLibrary["models"]> {
  const out: Record<LineageStage | "other", ModelLibrary["models"]> = { git: [], snowflake_registry: [], capture: [], other: [] };
  for (const m of lib.models) {
    const k = (LINEAGE_STAGES as string[]).includes(m.origin) ? (m.origin as LineageStage) : "other";
    out[k].push(m);
  }
  return out;
}

export function lineageVerdict(lib: ModelLibrary, rt: RoundTrip | undefined): Verdict {
  const valid = lib.models.filter((m) => m.validation?.status === "pass").length;
  const total = lib.models.length;
  const rtOk = rt ? rt.passed === rt.total : true;
  const tone: VerdictTone = valid === total && rtOk ? "ok" : valid < total ? "bad" : "warn";
  const rtText = rt ? `, round-trip ${rt.passed}/${rt.total}` : "";
  return { tone, text: `${valid} of ${plural(total, "model copy", "model copies")} valid${rtText}` };
}

/* ── Roles ──────────────────────────────────────────────────────────── */

/** What each Revora role adds. Mirrors the server's role order (backend auth/model.py); the server enforces it. */
export const ROLES: { id: string; label: string; allows: string }[] = [
  { id: "viewer", label: "Viewer", allows: "Read everything: entities, the map, models and evidence." },
  { id: "analyst", label: "Analyst", allows: "Also run validations and comparisons on submitted models." },
  { id: "semantic_model_editor", label: "Semantic model editor", allows: "Also propose new versions of a semantic model." },
  { id: "administrator", label: "Administrator", allows: "Also record review decisions on other people's proposals." },
];

