"use client";

import { CheckCircle2, Circle, FileDiff, GitBranch, Repeat, ShieldCheck, Snowflake, XCircle } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { useCompare, useModelLibrary, useRoundTrip } from "@/lib/api/hooks";
import type { CompareRequest, ModelEntry, RoundTrip } from "@/lib/api/types";

import { AnimatedNumber, Evidence, GuidedNote, Segmented, Term, Tile, useMotionPresets } from "../ui/canvas";
import { cx } from "../ui/cx";
import { Button, Chip, LoadingBlock, PageContainer, PageHeader } from "../ui/primitives";
import { ErrorState } from "../ui/states";
import { CompareResult } from "./Compare";
import { SectionLabel, StudioNextSteps } from "./shared";

type Test = RoundTrip["tests"][number];

/** The three stages a model travels through, mapped onto the stages of the Snowflake test log. */
export const JOURNEY: { key: string; stages: string[]; step: string; title: string; plain: string; technical: string; icon: ReactNode }[] = [
  {
    key: "git",
    stages: ["source"],
    step: "1",
    title: "Git model",
    plain: "The definition as written: an Ossie file in version control, registered with its fingerprint.",
    technical: "Source Ossie YAML registered with its SHA-256; synthetic tables seeded.",
    icon: <GitBranch size={15} aria-hidden />,
  },
  {
    key: "view",
    stages: ["import_gen1"],
    step: "2",
    title: "Snowflake semantic view",
    plain: "Snowflake builds a semantic view from the file and answers with real numbers.",
    technical: "SYSTEM$CREATE_SEMANTIC_VIEW_FROM_OSSIE_YAML into QUALITY; metrics queried natively.",
    icon: <Snowflake size={15} aria-hidden />,
  },
  {
    key: "export",
    stages: ["export", "import_gen2"],
    step: "3",
    title: "Snowflake's Ossie export",
    plain: "Snowflake writes the view back out as Ossie. Re-importing that export must give the same numbers.",
    technical: "SYSTEM$READ_OSSIE_YAML_FROM_SEMANTIC_VIEW to Ossie 0.1.1, then re-imported as a second view.",
    icon: <Repeat size={15} aria-hidden />,
  },
];

export interface StageStatus {
  tests: Test[];
  passed: number;
  state: "pass" | "fail" | "missing";
}

export function stageStatus(tests: Test[], stages: string[]): StageStatus {
  const ts = tests.filter((t) => stages.includes(t.stage));
  const passed = ts.filter((t) => t.status === "PASS").length;
  const state = ts.length === 0 || ts.every((t) => t.status === "MISSING") ? "missing" : passed === ts.length ? "pass" : "fail";
  return { tests: ts, passed, state };
}

/** A plain-English verdict for the whole round trip. */
export function plainVerdict(r: Pick<RoundTrip, "verdict" | "passed" | "total">): { ok: boolean; headline: string } {
  const ok = r.verdict === "ROUND-TRIP VERIFIED" && r.passed === r.total && r.total > 0;
  if (ok) return { ok, headline: "Nothing was lost. The model went to Snowflake and came back with the same metrics and the same numbers." };
  if (r.total === 0) return { ok, headline: "No round-trip evidence has been recorded yet." };
  return { ok, headline: `${r.total - r.passed} of ${r.total} checks did not pass, so the round trip is not proven.` };
}

function StatusIcon({ status }: { status: string }) {
  if (status === "PASS") return <CheckCircle2 size={15} className="shrink-0 text-verified" aria-label="pass" />;
  if (status === "MISSING") return <Circle size={15} className="shrink-0 text-muted" aria-label="missing" />;
  return <XCircle size={15} className="shrink-0 text-danger" aria-label={status.toLowerCase()} />;
}

function StatePill({ s }: { s: StageStatus }) {
  if (s.state === "pass") return <Chip tone="verified"><CheckCircle2 size={12} aria-hidden />Passed {s.passed}/{s.tests.length}</Chip>;
  if (s.state === "missing") return <Chip>No evidence</Chip>;
  return <Chip tone="danger"><XCircle size={12} aria-hidden />{s.tests.length - s.passed} of {s.tests.length} failed</Chip>;
}

function TestList({ tests }: { tests: Test[] }) {
  return (
    <ul className="space-y-1">
      {tests.map((t) => (
        <li key={t.test_id} className="flex min-w-0 items-start gap-1.5 text-[12.5px]">
          <StatusIcon status={t.status} />
          <span className="min-w-0 text-body">{t.name}</span>
        </li>
      ))}
    </ul>
  );
}

function TestDetails({ tests }: { tests: Test[] }) {
  return (
    <ul className="space-y-2">
      {tests.map((t) => (
        <li key={t.test_id} className="min-w-0">
          <p className="text-[12px] font-medium text-ink"><span className="font-mono text-muted">{t.test_id}</span> {t.name} · {t.status}</p>
          {t.detail && (
            <pre className="mt-0.5 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-[10px] bg-panel p-2 font-mono text-[11px] leading-relaxed text-body">{t.detail}</pre>
          )}
        </li>
      ))}
    </ul>
  );
}

function Journey({ data }: { data: RoundTrip }) {
  const { reduce } = useMotionPresets();
  return (
    <ol aria-label="Round-trip journey" className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-3 lg:gap-6">
      {JOURNEY.map((j, i) => {
        const s = stageStatus(data.tests, j.stages);
        return (
          <motion.li
            key={j.key}
            className="relative min-w-0"
            initial={reduce ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reduce ? { duration: 0 } : { duration: 0.42, delay: i * 0.28, ease: [0.16, 1, 0.3, 1] }}
          >
            {i > 0 && (
              <motion.span
                aria-hidden
                className={cx(
                  "absolute rounded-full",
                  "-top-3 left-6 h-3 w-[2px] origin-top lg:-left-6 lg:top-9 lg:h-[2px] lg:w-6 lg:origin-left",
                  s.state === "fail" ? "bg-danger-fill" : "bg-hairline-strong",
                )}
                initial={reduce ? false : { scaleX: 0, scaleY: 0 }}
                animate={{ scaleX: 1, scaleY: 1 }}
                transition={reduce ? { duration: 0 } : { duration: 0.4, delay: i * 0.28 - 0.1, ease: [0.16, 1, 0.3, 1] }}
              />
            )}
            <div className={cx("flex h-full flex-col rounded-[14px] border bg-panel p-4 shadow-[var(--shadow-1)]", s.state === "fail" ? "border-danger" : "border-hairline")}>
              <div className="flex items-center gap-2.5">
                <span aria-hidden className={cx("grid size-9 shrink-0 place-items-center rounded-[12px]", s.state === "pass" ? "bg-verified-soft text-verified" : s.state === "fail" ? "bg-danger-soft text-danger" : "bg-recessed text-muted")}>
                  {j.icon}
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Stage {j.step}</p>
                  <h3 className="font-display text-[15px] font-semibold leading-snug text-ink">{j.title}</h3>
                </div>
              </div>
              <p className="mt-2.5 text-[13px] leading-relaxed text-body">{j.plain}</p>
              <div className="mt-2.5"><StatePill s={s} /></div>
              <div className="mt-2.5 flex-1"><TestList tests={s.tests} /></div>
              <Evidence className="mt-3" title="Test details" summary={`${s.tests.length} tests`}>
                <p className="mb-2 text-[12px] text-muted">{j.technical}</p>
                <TestDetails tests={s.tests} />
              </Evidence>
            </div>
          </motion.li>
        );
      })}
    </ol>
  );
}

interface DiffOption {
  id: string;
  label: string;
  hint: string;
  request: CompareRequest;
}

/** The comparisons the page can run: the tested fixture against its logged export, and each Git model against a captured export. */
export function diffOptions(data: RoundTrip | undefined, entries: ModelEntry[]): DiffOption[] {
  const out: DiffOption[] = [];
  const exportTest = data?.tests.find((t) => t.stage === "export" && t.status === "PASS" && t.detail && /semantic_model\s*:/.test(t.detail));
  if (data?.source_model_id && exportTest?.detail) {
    out.push({
      id: "fixture",
      label: "Tested model",
      hint: `${data.source_model_id.replace(/^git:/, "")} against the export in test ${exportTest.test_id}`,
      request: { a_id: data.source_model_id, b_yaml: exportTest.detail, mode: "export" },
    });
  }
  for (const git of entries.filter((e) => e.origin === "git")) {
    for (const cap of entries.filter((e) => e.origin === "capture")) {
      const name = git.models.map((m) => m.name).find((n) => n && cap.models.some((c) => c.name === n));
      if (!name) continue;
      out.push({
        id: `${git.id}|${cap.id}`,
        label: name,
        hint: `${git.location} against ${cap.location}`,
        request: { a_id: git.id, b_id: cap.id, mode: "export" },
      });
    }
  }
  return out;
}

function Differences({ data }: { data: RoundTrip }) {
  const lib = useModelLibrary();
  const options = diffOptions(data, lib.data?.models ?? []);
  const [pick, setPick] = useState<string>("");
  const cmp = useCompare();
  const [run, setRun] = useState(0);
  const current = options.find((o) => o.id === pick) ?? options[0];
  if (!current) return null;
  return (
    <Tile title="What changed on the way?" icon={<FileDiff size={15} />}>
      <p className="max-w-3xl text-[13px] leading-relaxed text-body">
        Compare where the journey started with what Snowflake gave back. Formatting and Snowflake-only details may differ; what matters is that every metric still
        means the same thing.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {options.length > 1 && (
          <Segmented
            label="Model to compare"
            size="sm"
            className="max-w-full overflow-x-auto"
            value={current.id}
            onChange={(v) => { setPick(v); cmp.reset(); }}
            options={options.map((o) => ({ value: o.id, label: o.label, title: o.hint }))}
          />
        )}
        <Button variant="primary" disabled={cmp.isPending} onClick={() => cmp.mutate(current.request, { onSuccess: () => setRun((n) => n + 1) })}>
          {cmp.isPending ? "Comparing…" : "Show the differences"}
        </Button>
      </div>
      <p className="mt-1.5 break-all font-mono text-[11.5px] text-muted">{current.hint}</p>
      {cmp.error && <div className="mt-3"><ErrorState error={cmp.error} compact /></div>}
      {cmp.data && <div className="mt-4"><CompareResult key={run} r={cmp.data} /></div>}
    </Tile>
  );
}

export function RoundTripLab() {
  const q = useRoundTrip();
  const d = q.data;
  const v = d ? plainVerdict(d) : null;
  const baseline = d ? stageStatus(d.tests, ["baseline"]) : null;
  return (
    <PageContainer>
      <PageHeader />
      <div className="space-y-5">
        <GuidedNote title="Why this matters">
          A definition is only useful if it means the same thing everywhere. This page follows one model from Git into Snowflake and back, and
          shows the evidence that nothing was lost: a <Term id="round-trip">round-trip</Term>.
        </GuidedNote>
        {q.isLoading && <LoadingBlock rows={6} label="Loading round-trip evidence" />}
        {q.error && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
        {d && v && (
          <>
            <Tile accent eyebrow="Verdict" title={v.headline} icon={v.ok ? <CheckCircle2 size={15} /> : <XCircle size={15} />}>
              <div aria-live="polite" className="flex flex-wrap items-center gap-x-6 gap-y-3">
                <p className="flex items-baseline gap-2">
                  <span className="font-display text-[30px] font-semibold leading-none tracking-[-0.03em] text-ink">
                    <AnimatedNumber value={d.passed} />/<span className="tnum">{d.total}</span>
                  </span>
                  <span className="text-[13px] text-muted">checks passed in Snowflake</span>
                </p>
                <Chip tone={v.ok ? "verified" : "warning"}>{d.verdict}</Chip>
                <span className="font-mono text-[12px] text-muted">batch {d.batch_version}</span>
              </div>
              <p className="mt-3 max-w-3xl text-[12.5px] leading-relaxed text-muted">{d.scope}</p>
              <Evidence className="mt-3" title="Where this evidence comes from" summary={d.evidence_origin ?? "none"}>
                <p>Evidence origin: <span className="font-mono text-ink">{d.evidence_origin ?? "none"}</span></p>
                {d.note && <p className="mt-1 text-muted">{d.note}</p>}
                <p className="mt-1 text-muted">Read from the Snowflake test log or its capture, never from a local simulation.</p>
              </Evidence>
            </Tile>

            <section aria-labelledby="rt-journey" className="space-y-3">
              <SectionLabel as="h2" className="px-1"><span id="rt-journey">The journey</span></SectionLabel>
              <Journey data={d} />
            </section>

            {baseline && baseline.tests.length > 0 && (
              <div className="flex flex-wrap items-start gap-3 rounded-[16px] border border-hairline bg-panel p-4 shadow-[var(--shadow-1)]">
                <ShieldCheck size={18} aria-hidden className={cx("mt-0.5 shrink-0", baseline.state === "pass" ? "text-verified" : "text-danger")} />
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-medium text-ink">
                    {baseline.state === "pass" ? "The protected production view was not touched." : "The protected production view check did not pass."}
                  </p>
                  <p className="mt-0.5 text-[12.5px] text-muted">The test ran in a separate schema; the reference semantic view is compared before and after.</p>
                </div>
                <StatePill s={baseline} />
              </div>
            )}

            <Differences data={d} />

            <Tile title="Known limits">
              <ul className="list-disc space-y-1 pl-5 text-[13px] text-body">
                {d.known_incompatibilities.map((k) => <li key={k}>{k}</li>)}
              </ul>
            </Tile>

            {d.source_model_id && (
              <Link href={`/studio?model=${encodeURIComponent(d.source_model_id)}`} className="inline-flex min-h-11 items-center text-[13px] font-medium text-accent hover:underline sm:min-h-0">
                Inspect the source model →
              </Link>
            )}
          </>
        )}
        <StudioNextSteps className="pt-4" />
      </div>
    </PageContainer>
  );
}
