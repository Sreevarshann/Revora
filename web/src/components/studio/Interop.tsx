"use client";

import { ArrowRight, CheckCircle2, ChevronRight, CircleSlash, FileCode2, Pause, Play, RotateCcw, Scale, Snowflake, XCircle } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

import { useIncidentSummary, useModel, useNativeSummary, useRoundTrip } from "@/lib/api/hooks";

import { CodeBlock, SubHeading } from "../governance/ui";
import { agreement } from "../overview/TrustTile";
import { ByMode, Evidence, GuidedNote, Segmented, Term, Tile, useMotionPresets } from "../ui/canvas";
import { cx } from "../ui/cx";
import { Button, Chip, LoadingBlock, Mono, PageContainer, PageHeader } from "../ui/primitives";
import { ErrorState, ProvenanceBar } from "../ui/states";

import { StudioNextSteps } from "./shared";

type Placement = "table" | "model";

interface Stage {
  title: string;
  call?: string;
  where: Record<Placement, string>;
  ok: Record<Placement, boolean>;
  explain: Record<Placement, string>;
}

/**
 * The metric's journey, as documented in docs/OSSIE_ROUNDTRIP.md (Snowflake export/import docs
 * plus Batch 002). Table-scoped behaviour is documented, not captured in this repository;
 * model-level behaviour is what Batch 002 and the SERVICE_HEALTH_V2 export show.
 */
const STAGES: Stage[] = [
  {
    title: "Defined in Snowflake",
    where: { table: "incidents.total_incidents (table-scoped)", model: "total_incidents (model-level)" },
    ok: { table: true, model: true },
    explain: {
      table: "The original SERVICE_HEALTH view defines each metric on a table: incidents.total_incidents. Snowflake can query it.",
      model: "The metric is defined once for the whole model, as an aggregate of declared fields: COUNT(incidents.incident_id).",
    },
  },
  {
    title: "Exported to Ossie",
    call: "SYSTEM$READ_OSSIE_YAML_FROM_SEMANTIC_VIEW",
    where: { table: "datasets[].custom_extensions", model: "semantic_model[].metrics" },
    ok: { table: false, model: true },
    explain: {
      table: "Ossie 0.1.1 has no place for table-level metrics, so Snowflake moves them into the dataset's custom_extensions: vendor metadata, not a metric.",
      model: "Ossie 0.1.1 keeps model-level metrics under semantic_model[].metrics, the place both Ossie and Snowflake import understand.",
    },
  },
  {
    title: "Imported back",
    call: "SYSTEM$CREATE_SEMANTIC_VIEW_FROM_OSSIE_YAML",
    where: { table: "extension metadata only", model: "DERIVED_METRIC" },
    ok: { table: false, model: true },
    explain: {
      table: "On import, custom_extensions are preserved as-is but not rebuilt as native metrics. The view is created, but the metric is not in it.",
      model: "Top-level metrics become native derived metrics of the new view (Batch 002: 4 of 4 DERIVED_METRIC, in both generations).",
    },
  },
  {
    title: "Queried",
    call: "SELECT … FROM SEMANTIC_VIEW(… METRICS total_incidents)",
    where: { table: "not queryable", model: "5 / 4 / 2 / 3" },
    ok: { table: false, model: true },
    explain: {
      table: "Querying the metric fails: it no longer exists as a metric. This was the SERVICE_HEALTH_OSSIE_TEST defect.",
      model: "The re-imported view answers with the same values as the source (expected 5/4/2/3, got 5/4/2/3) after export and a second import.",
    },
  },
];

function JourneyDiagram({ placement, step }: { placement: Placement; step: number }) {
  const { reduce } = useMotionPresets();
  return (
    <ol className="grid gap-2 md:grid-cols-4" aria-label="The metric's journey">
      {STAGES.map((s, i) => {
        const reached = i <= step;
        const ok = s.ok[placement];
        return (
          <li key={s.title} className="relative min-w-0" aria-current={i === step ? "step" : undefined}>
            {i > 0 && <ChevronRight size={16} aria-hidden className="absolute -left-[13px] top-[42px] hidden text-faint md:block" />}
            <div
              className={cx(
                "flex h-full flex-col gap-2 rounded-[14px] border p-3 transition-colors duration-300",
                !reached && "border-dashed border-hairline-strong bg-recessed",
                reached && ok && "border-[color:var(--verified-fill)] bg-verified-soft/40",
                reached && !ok && "border-[color:var(--danger-fill)] bg-danger-soft/40",
              )}
            >
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
                {i + 1} · {s.title}
              </p>
              <div className="relative min-h-[46px]">
                <AnimatePresence mode="wait">
                  {reached && (
                    <motion.p
                      key={`${placement}-${i}`}
                      initial={reduce ? false : { opacity: 0, y: -10, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                      className={cx(
                        "inline-flex max-w-full items-center gap-1.5 rounded-[10px] px-2 py-1 font-mono text-[11.5px]",
                        ok ? "bg-panel text-ink shadow-[var(--shadow-1)]" : "border border-dashed border-[color:var(--danger-fill)] text-danger",
                      )}
                    >
                      {ok ? <CheckCircle2 size={13} aria-hidden className="shrink-0 text-verified" /> : <XCircle size={13} aria-hidden className="shrink-0" />}
                      <span className="min-w-0 break-all">{s.where[placement]}</span>
                    </motion.p>
                  )}
                </AnimatePresence>
              </div>
              {s.call && <p className="break-all font-mono text-[10.5px] leading-snug text-muted">{s.call}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function JourneyTile() {
  const [placement, setPlacement] = useState<Placement>("table");
  const [step, setStep] = useState(0);
  const [autoplay, setPlaying] = useState(false);
  const { reduce } = useMotionPresets();
  // Playing stops by itself at the last stage.
  const playing = autoplay && step < STAGES.length - 1;
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => setStep((s) => s + 1), reduce ? 0 : 1300);
    return () => clearTimeout(t);
  }, [playing, step, reduce]);
  const choose = (p: Placement) => {
    setPlacement(p);
    setStep(0);
    setPlaying(true);
  };
  const stage = STAGES[step];
  return (
    <Tile eyebrow="1 · The problem and the fix" title="Follow one metric through Snowflake and back" icon={<Scale size={15} />} accent>
      <div className="space-y-4">
        <p className="max-w-3xl text-[14px] leading-relaxed text-body">
          <ByMode
            guided={
              <>
                A <Term id="governed-metric">governed metric</Term> is only portable if it survives being exported from Snowflake as{" "}
                <Term id="ossie">Apache Ossie</Term> and imported again. Where the metric is defined decides whether it does. Pick a placement and watch the metric travel.
              </>
            }
            expert={
              <>
                Ossie 0.1.1 has only model-level metrics (<Mono>semantic_model[].metrics</Mono>; datasets forbid a <Mono>metrics</Mono> key). Snowflake exports
                table-scoped metrics into dataset <Mono>custom_extensions</Mono>, and import preserves extensions as metadata without recreating native metrics.
              </>
            }
          />
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            label="Where the metric is defined"
            value={placement}
            onChange={choose}
            options={[
              { value: "table", label: "Table-scoped (original SERVICE_HEALTH)" },
              { value: "model", label: "Model-level (Revora's approach)" },
            ]}
          />
          <Button variant="ghost" onClick={() => (step >= STAGES.length - 1 ? (setStep(0), setPlaying(true)) : setPlaying((p) => !p))}>
            {playing ? <Pause size={14} aria-hidden /> : step >= STAGES.length - 1 ? <RotateCcw size={14} aria-hidden /> : <Play size={14} aria-hidden />}
            {playing ? "Pause" : step >= STAGES.length - 1 ? "Replay" : "Play"}
          </Button>
          <Button variant="ghost" disabled={step >= STAGES.length - 1} onClick={() => (setPlaying(false), setStep((s) => Math.min(s + 1, STAGES.length - 1)))}>
            Next step <ArrowRight size={14} aria-hidden />
          </Button>
        </div>
        <JourneyDiagram placement={placement} step={step} />
        <p aria-live="polite" className={cx("rounded-[14px] px-3.5 py-3 text-[13.5px] leading-relaxed", stage.ok[placement] ? "bg-recessed text-body" : "bg-danger-soft text-danger")}>
          <span className="font-medium">{stage.title}. </span>
          {stage.explain[placement]}
        </p>
        <Evidence title="Where this behaviour is documented" summary="docs/OSSIE_ROUNDTRIP.md">
          <ul className="list-disc space-y-1 pl-5 text-[12.5px]">
            <li>Ossie 0.1.1 schema: metrics exist only at <Mono>semantic_model[].metrics</Mono>; datasets have <Mono>additionalProperties: false</Mono>.</li>
            <li>Snowflake export documentation: table-level metrics are moved to dataset <Mono>custom_extensions</Mono>.</li>
            <li>Snowflake import documentation: custom extensions are preserved as-is in metadata; only top-level metrics map to native (derived) metrics.</li>
            <li>The table-scoped path is the documented behaviour behind the observed SERVICE_HEALTH_OSSIE_TEST defect; no export of that view is captured in this repository.</li>
          </ul>
        </Evidence>
      </div>
    </Tile>
  );
}

export function metricBlock(yaml: string | undefined, name: string): string | null {
  if (!yaml) return null;
  const lines = yaml.split("\n");
  const start = lines.findIndex((l) => new RegExp(`^\\s*- name: ${name}\\s*$`, "i").test(l));
  if (start < 0) return null;
  const indent = lines[start].search(/\S/);
  let end = start + 1;
  while (end < lines.length && (lines[end].trim() === "" || lines[end].search(/\S/) > indent)) end++;
  const block = lines.slice(start, end);
  return block.map((l) => l.slice(Math.min(indent, l.search(/\S|$/)))).join("\n").replace(/\s+$/, "");
}

function EvidenceTile() {
  const rt = useRoundTrip();
  const git = useModel("git:semantic/service_health_v2.ossie.yaml");
  const cap = useModel("capture:snowflake/captures/003/service_health_v2_export.yaml");
  const sum = useIncidentSummary();
  const live = Boolean(sum.data && sum.data.computation !== "fixture" && sum.data.provenance.source === "snowflake");
  const native = useNativeSummary(live);
  const agree = native.data ? agreement(native.data) : null;
  const d = rt.data;
  const gitBlock = metricBlock(git.data?.yaml, "critical_incidents");
  const capBlock = metricBlock(cap.data?.yaml, "CRITICAL_INCIDENTS");
  const capMetrics = cap.data?.models.reduce((n, m) => n + m.metrics, 0);
  return (
    <Tile eyebrow="2 · Execution evidence" title="What actually ran in Snowflake" icon={<Snowflake size={15} />}>
      <div className="space-y-5">
        <section aria-labelledby="ev-rt">
          <SubHeading id="ev-rt">Round-trip test, fixture model</SubHeading>
          {rt.isLoading && <LoadingBlock label="Reading the Snowflake test log" rows={3} />}
          {rt.error && <ErrorState error={rt.error} onRetry={() => void rt.refetch()} />}
          {d && (
            <>
              <p className="mt-1.5 text-[13.5px] text-body">
                <Chip tone={d.passed === d.total ? "verified" : "danger"}>{d.verdict}</Chip>{" "}
                <span className="tnum font-semibold text-ink">
                  {d.passed}/{d.total}
                </span>{" "}
                checks passed in batch <Mono>{d.batch_version}</Mono>, read from <Mono>{d.evidence_origin}</Mono>.
              </p>
              <ol className="mt-2 grid gap-1.5 sm:grid-cols-2">
                {d.tests.map((t, i) => (
                  <li key={i} className="flex min-w-0 items-start gap-2 rounded-[10px] bg-recessed px-2.5 py-1.5 text-[12px]">
                    {t.status === "PASS" ? <CheckCircle2 size={14} aria-hidden className="mt-px shrink-0 text-verified" /> : <XCircle size={14} aria-hidden className="mt-px shrink-0 text-danger" />}
                    <span className="min-w-0">
                      <span className="font-medium text-ink">{t.stage.replace("_", " ")}</span>{" "}
                      <span className="break-words text-muted">{String(t.detail ?? "").split("\n")[0].slice(0, 120)}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>

        <section aria-labelledby="ev-prod">
          <SubHeading id="ev-prod">The production model, SERVICE_HEALTH_V2</SubHeading>
          <p className="mt-1.5 text-[13.5px] text-body">
            Snowflake&rsquo;s own export of the promoted view keeps{" "}
            <span className="tnum font-semibold text-ink">{capMetrics ?? "…"}</span> metrics under <Mono>semantic_model[].metrics</Mono>
            {agree ? (
              <>
                , and the native view&rsquo;s answers agree with direct SQL on CORE for{" "}
                <span className="tnum font-semibold text-ink">
                  {agree.agree}/{agree.total}
                </span>{" "}
                governed metrics right now.
              </>
            ) : (
              "."
            )}{" "}
            The only vendor extension left on a metric is Snowflake&rsquo;s access modifier.
          </p>
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <div className="min-w-0">
              <p className="mb-1 flex items-center gap-1.5 text-[12px] text-muted">
                <FileCode2 size={13} aria-hidden /> In Git: <Mono>semantic/service_health_v2.ossie.yaml</Mono>
              </p>
              <CodeBlock label="Metric as written in Git">{gitBlock ?? (git.isLoading ? "Loading…" : "Not found.")}</CodeBlock>
            </div>
            <div className="min-w-0">
              <p className="mb-1 flex items-center gap-1.5 text-[12px] text-muted">
                <Snowflake size={13} aria-hidden /> Exported by Snowflake: <Mono>captures/003/service_health_v2_export.yaml</Mono>
              </p>
              <CodeBlock label="Metric as exported by Snowflake">{capBlock ?? (cap.isLoading ? "Loading…" : "Not found.")}</CodeBlock>
            </div>
          </div>
          <p className="mt-2 text-[12.5px] text-muted">
            Same metric, same place, same expression. Snowflake upper-cases the unquoted name and keeps only the SNOWFLAKE dialect (the ANSI_SQL entry is a
            documented portability loss, not a change of meaning).
          </p>
          {native.data && <ProvenanceBar provenance={native.data.provenance} compact className="mt-2" />}
        </section>
      </div>
    </Tile>
  );
}

function ScopeTile() {
  const rt = useRoundTrip().data;
  const row = (icon: ReactNode, text: string) => (
    <li key={text} className="flex items-start gap-2 text-[13px] leading-relaxed text-body">
      {icon}
      <span>{text}</span>
    </li>
  );
  return (
    <Tile eyebrow="3 · Scope" title="What is claimed, and what is not" icon={<CircleSlash size={15} />}>
      <div className="grid gap-4 lg:grid-cols-3">
        <section aria-labelledby="sc-proven" className="rounded-[16px] bg-verified-soft/50 p-4">
          <SubHeading id="sc-proven">Proven for the tested models</SubHeading>
          <ul className="mt-2 space-y-1.5">
            {row(<CheckCircle2 size={14} aria-hidden className="mt-1 shrink-0 text-verified" />, "Model-level COUNT and SUM(CASE …) metrics over declared dataset.field references import as native DERIVED_METRICs.")}
            {row(<CheckCircle2 size={14} aria-hidden className="mt-1 shrink-0 text-verified" />, "They survive export and a second import with identical values (5/4/2/3).")}
            {row(<CheckCircle2 size={14} aria-hidden className="mt-1 shrink-0 text-verified" />, "SERVICE_HEALTH_V2's eight metrics stay model-level in Snowflake's export and agree with CORE.")}
          </ul>
        </section>
        <section aria-labelledby="sc-not" className="rounded-[16px] bg-recessed p-4">
          <SubHeading id="sc-not">Not proven, not claimed</SubHeading>
          <ul className="mt-2 space-y-1.5">
            {[
              "Time-dimension semantics; multiple or composite relationships.",
              "ASOF and RANGE joins, field labels and data types (documented as dropped).",
              "Synonyms, PRIVATE metrics, NON ADDITIVE BY and other Snowflake-only features (they become extensions).",
              "Any other tool's import of Snowflake's export.",
            ].map((t) => row(<CircleSlash size={14} aria-hidden className="mt-1 shrink-0 text-muted" />, t))}
          </ul>
        </section>
        <section aria-labelledby="sc-unsup" className="rounded-[16px] bg-danger-soft/50 p-4">
          <SubHeading id="sc-unsup">Known incompatibilities</SubHeading>
          <ul className="mt-2 space-y-1.5">
            {(rt?.known_incompatibilities ?? ["Table-scoped (dataset-level) metrics are exported into custom_extensions and are not rebuilt as native metrics on import."]).map((t) =>
              row(<XCircle size={14} aria-hidden className="mt-1 shrink-0 text-danger" />, t),
            )}
          </ul>
        </section>
      </div>
      {rt && <p className="mt-3 text-[12.5px] text-muted">{rt.scope}</p>}
    </Tile>
  );
}

export function Interop() {
  return (
    <PageContainer>
      <PageHeader />
      <GuidedNote className="mb-4" title="Why this page exists">
        Moving a metric definition between systems sounds simple. During testing, metrics defined on a table vanished after a trip through Ossie. This page
        shows why, how defining metrics at model level fixed it for the models Revora tested, and the evidence from Snowflake.
      </GuidedNote>
      <div className="space-y-4">
        <JourneyTile />
        <EvidenceTile />
        <ScopeTile />
      </div>
      <p className="mt-4 text-[13px]">
        <Link href="/studio/roundtrip" className="inline-flex items-center gap-1 font-medium text-accent hover:underline">
          Open the full round-trip lab <ArrowRight size={13} aria-hidden />
        </Link>
      </p>
      <StudioNextSteps className="mt-8" />
    </PageContainer>
  );
}
