"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, ChevronDown, ChevronRight, CircleAlert, GitCompareArrows, Link2, Table2 } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { buildUrl } from "@/lib/api/client";
import { useCreateProposal, useModel, useModelLibrary, useProposalDiff, useProposals, useReviewProposal, useReviews, useValidate, useWhoAmI } from "@/lib/api/hooks";
import type { Proposal, ReviewRequest } from "@/lib/api/types";
import { inventory, modelSentence } from "@/lib/ossie/summary";
import { rovingKeyDown } from "@/lib/ui/roving";

import { Evidence, ExpertOnly, GuidedNote, Term, useMotionPresets } from "../ui/canvas";
import { cx } from "../ui/cx";
import { Button, Chip, EmptyState, LoadingBlock } from "../ui/primitives";
import { ErrorState } from "../ui/states";
import { ChangeList, ChangeSummary } from "./Compare";
import { fieldRole, humanise, semanticModels, type OssieDataset, type OssieMetric, type OssieModel } from "./model";
import { CodeView, Dialects, Findings, OriginChip, ValidationChip } from "./shared";

const ROLE_LABEL: Record<ReturnType<typeof fieldRole>, { label: string; help: string }> = {
  category: { label: "category", help: "Used to group and filter, such as severity or status" },
  time: { label: "time", help: "A point in time, used for trends" },
  number: { label: "number", help: "A value that can be added up" },
};

function MetricRow({ m }: { m: OssieMetric }) {
  const [open, setOpen] = useState(false);
  const dialects = m.expression?.dialects?.length ?? 0;
  return (
    <li className="min-w-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="group grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-0.5 px-1 py-3.5 text-left sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto]"
      >
        <span className="col-start-1 row-start-1 min-w-0">
          <span className="block text-[15px] font-semibold tracking-[-0.01em] text-ink group-hover:text-accent">{humanise(m.name)}</span>
          <span className="block truncate font-mono text-[12px] text-muted">{m.name}</span>
        </span>
        <span className="col-span-2 col-start-1 row-start-2 min-w-0 text-[14.5px] leading-snug text-body sm:col-span-1 sm:col-start-2 sm:row-start-1">
          {m.description ?? <span className="text-muted">No description in the model.</span>}
        </span>
        <span className="col-start-2 row-start-1 inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] text-muted sm:col-start-3">
          {dialects} dialect{dialects === 1 ? "" : "s"}
          <ChevronDown size={15} aria-hidden className={cx("transition-transform duration-200", open && "rotate-180")} />
        </span>
      </button>
      {open && (
        <div className="rv-enter mb-3.5 ml-1 rounded-[10px] bg-recessed/70 px-4 py-3">
          <p className="mb-2 text-[13px] font-medium text-muted">Calculation</p>
          <Dialects expr={m.expression} />
        </div>
      )}
    </li>
  );
}

function DatasetBlock({ ds }: { ds: OssieDataset }) {
  const pk = ds.primary_key ?? [];
  const fields = ds.fields ?? [];
  return (
    <div className="min-w-0 rounded-[12px] border border-hairline p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Table2 size={14} aria-hidden className="text-muted" />
        <p className="text-[15px] font-semibold text-ink">{humanise(ds.name)}</p>
        <span className="break-all font-mono text-[12px] text-muted">{ds.source}</span>
        {ds.custom_extensions ? <Chip tone="warning">custom extensions</Chip> : null}
      </div>
      {ds.description && <p className="mt-1 text-[14px] text-body">{ds.description}</p>}
      <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label={`Fields of ${ds.name}`}>
        {fields.map((f) => {
          const r = ROLE_LABEL[fieldRole(f)];
          return (
            <li key={f.name} title={r.help} className="inline-flex items-center gap-1.5 rounded-[6px] bg-recessed px-2 py-0.5 text-[13px]">
              <span className="font-mono text-ink">{f.name}</span>
              <span className="text-muted">{r.label}</span>
              {pk.includes(String(f.name)) && <span className="rounded-[4px] bg-accent-soft px-1 text-[11.5px] font-medium text-accent" title="Primary key: identifies each row">key</span>}
            </li>
          );
        })}
      </ul>
      <Evidence className="mt-3" title="Field expressions" summary={`${fields.length} fields`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-[13.5px]">
            <thead className="text-left text-[13px] font-medium text-muted">
              <tr><th className="pb-1 pr-3">Field</th><th className="pr-3">Role</th><th>Expression</th></tr>
            </thead>
            <tbody>
              {fields.map((f) => (
                <tr key={f.name} className="border-t border-hairline align-top">
                  <td className="py-1.5 pr-3 font-mono text-ink">{f.name}</td>
                  <td className="py-1.5 pr-3 text-body">{fieldRole(f) === "number" ? "fact" : fieldRole(f) === "time" ? "time dimension" : "dimension"}</td>
                  <td className="py-1.5"><Dialects expr={f.expression} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[13px] text-muted">Primary key: <span className="font-mono text-ink">{pk.join(", ") || "none"}</span></p>
        </div>
      </Evidence>
    </div>
  );
}

function Structure({ model }: { model: OssieModel }) {
  const metrics = model.metrics ?? [];
  const datasets = model.datasets ?? [];
  const rels = model.relationships ?? [];
  return (
    <div className="space-y-9">
      {model.description && <p className="max-w-3xl text-[15px] leading-relaxed text-body">{model.description}</p>}
      <div>
        <h3 className="mb-1 flex items-baseline gap-2 text-[17px] font-semibold tracking-[-0.015em] text-ink">
          Metrics <span className="tnum text-[14px] font-normal text-muted">{metrics.length}</span>
        </h3>
        {metrics.length === 0 ? (
          <p className="text-[14px] text-muted">This model declares no model-level metrics.</p>
        ) : (
          <ul className="divide-y divide-[color:var(--hairline)] border-y border-hairline">
            {metrics.map((m, i) => <MetricRow key={m.name ?? i} m={m} />)}
          </ul>
        )}
      </div>
      <div>
        <h3 className="mb-3 text-[17px] font-semibold tracking-[-0.015em] text-ink">Datasets</h3>
        <div className="space-y-2.5">{datasets.map((ds) => <DatasetBlock key={ds.name} ds={ds} />)}</div>
      </div>
      <div>
        <h3 className="mb-3 text-[17px] font-semibold tracking-[-0.015em] text-ink">Relationships</h3>
        {rels.length === 0 ? (
          <p className="text-[14px] text-muted">No relationships: every metric reads a single dataset.</p>
        ) : (
          <ul className="space-y-1.5">
            {rels.map((r) => (
              <li key={r.name} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 py-1 text-[14.5px] text-body">
                <Link2 size={14} aria-hidden className="text-muted" />
                <span>
                  Each <span className="font-medium text-ink">{humanise(r.from)}</span> row points to one <span className="font-medium text-ink">{humanise(r.to)}</span> row through{" "}
                  <span className="font-mono text-[13px] text-ink">{(r.from_columns ?? []).join(", ")}</span>.
                </span>
                <ExpertOnly>
                  <span className="font-mono text-[12.5px] text-muted">
                    {r.name}: {r.from}({(r.from_columns ?? []).join(", ")}) → {r.to}({(r.to_columns ?? []).join(", ")})
                  </span>
                </ExpertOnly>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Scratchpad({ initial, baseId, baseSha256, onProposed }: { initial: string; baseId: string; baseSha256: string; onProposed: () => void }) {
  const [text, setText] = useState(initial);
  const [message, setMessage] = useState("");
  const v = useValidate();
  const propose = useCreateProposal();
  const qc = useQueryClient();
  const changed = text !== initial;
  return (
    <div className="space-y-3">
      <GuidedNote title="Suggest a better definition">
        Edit a copy of the model, validate it, then propose it with a reason. Validating saves nothing. A proposal is stored for
        someone else to review (<Term id="proposal">how proposals work</Term>); nothing is ever applied to Snowflake from here.
      </GuidedNote>
      <p className="text-[13.5px] text-muted">
        Validation uses the pinned schema and Revora&apos;s lint. Proposing stores an immutable, validated version (semantic model editors only).
      </p>
      <label htmlFor="ossie-scratch" className="sr-only">Ossie YAML</label>
      <textarea id="ossie-scratch" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false}
        className="h-[360px] w-full rounded-[14px] border border-hairline bg-recessed p-3 font-mono text-[13px] leading-relaxed text-ink" />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={() => v.mutate(text)} disabled={v.isPending}>{v.isPending ? "Checking…" : "Check"}</Button>
        <Button variant="ghost" onClick={() => { setText(initial); v.reset(); propose.reset(); }}>Reset to original</Button>
        <span aria-live="polite">{v.data && <ValidationChip v={v.data} />}</span>
      </div>
      {v.error && <ErrorState error={v.error} compact />}
      {v.data && <Findings report={v.data} />}
      <div className="flex flex-wrap items-end gap-2 border-t border-hairline pt-3">
        <div className="min-w-[220px] flex-1">
          <label htmlFor="proposal-msg" className="mb-1 block text-[13px] font-medium text-muted">Why this change?</label>
          <input id="proposal-msg" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={500}
            className="h-11 w-full rounded-[12px] border border-hairline bg-panel px-3 text-[14px] text-ink sm:h-9" placeholder="e.g. Count only unresolved critical incidents" />
        </div>
        <Button disabled={!changed || propose.isPending}
          onClick={() => propose.mutate({ base_id: baseId, yaml: text, message, base_sha256: baseSha256 }, {
            onSuccess: () => { void qc.invalidateQueries({ queryKey: ["semantic", "proposals"] }); onProposed(); },
          })}>
          {propose.isPending ? "Proposing…" : "Propose this version"}
        </Button>
      </div>
      {!changed && <p className="text-[13px] text-muted">Edit the YAML to propose a new version.</p>}
      {propose.error && <ErrorState error={propose.error} compact />}
      <div aria-live="polite">
        {propose.data && (
          <p className="text-[13.5px] text-verified">
            {propose.data.created ? "Stored" : "Already proposed"} as <span className="font-mono">{propose.data.id}</span>. It appears under Changes.
          </p>
        )}
      </div>
    </div>
  );
}

const DECISION_LABEL: Record<string, string> = { approved: "Approved", changes_requested: "Changes requested", rejected: "Rejected", pending: "Awaiting review" };
const DECISION_TONE: Record<string, "verified" | "warning" | "danger" | undefined> = { approved: "verified", changes_requested: "warning", rejected: "danger" };

/** Review history for one proposal, plus the decision form for administrators who did not author it.
 *  The backend enforces the same rules (ADMIN role, SELF_REVIEW); the UI only avoids offering what would be refused. */
export function Reviews({ p }: { p: Proposal }) {
  const q = useReviews(p.id);
  const who = useWhoAmI();
  const review = useReviewProposal(p.id);
  const [decision, setDecision] = useState<ReviewRequest["decision"]>("approved");
  const [comment, setComment] = useState("");
  const isAdmin = who.data?.roles.includes("administrator") ?? false;
  const isAuthor = who.data?.subject === p.author;
  const state = q.data?.state ?? "pending";
  return (
    <section aria-label="Review" className="space-y-2.5 rounded-[14px] border border-hairline bg-recessed/60 p-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-display text-[14.5px] font-semibold text-ink">Review</p>
        {q.data && <Chip tone={DECISION_TONE[state]}>{DECISION_LABEL[state] ?? state}</Chip>}
        <span className="text-[12.5px] text-muted">A decision is recorded only; nothing is applied to Snowflake.</span>
      </div>
      {q.isLoading && <LoadingBlock rows={1} label="Loading reviews" />}
      {q.error && <ErrorState error={q.error} compact />}
      {q.data && q.data.reviews.length > 0 && (
        <ol className="space-y-1.5 border-l-2 border-hairline pl-3 text-[13.5px]">
          {q.data.reviews.map((r, i) => (
            <li key={i}>
              <span className="font-medium text-ink">{DECISION_LABEL[r.decision] ?? r.decision}</span>
              <span className="text-muted"> · {r.reviewer} · {new Date(r.created_at).toLocaleString()}</span>
              {r.comment && <p className="text-body">{r.comment}</p>}
            </li>
          ))}
        </ol>
      )}
      {isAdmin && !isAuthor ? (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); review.mutate({ decision, comment: comment.trim() }, { onSuccess: () => setComment("") }); }}>
          <label className="flex items-center gap-2 text-[13px] text-muted">Decision
            <select aria-label="Decision" value={decision} onChange={(e) => setDecision(e.target.value as ReviewRequest["decision"])}
              className="h-11 rounded-[12px] border border-hairline bg-panel px-2.5 text-[13.5px] text-ink sm:h-9">
              <option value="approved">Approve</option>
              <option value="changes_requested">Request changes</option>
              <option value="rejected">Reject</option>
            </select>
          </label>
          <input aria-label="Review comment" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} placeholder="Comment (optional)"
            className="h-11 min-w-[200px] flex-1 rounded-[12px] border border-hairline bg-panel px-3 text-[13.5px] text-ink sm:h-9" />
          <Button type="submit" disabled={review.isPending}>{review.isPending ? "Recording…" : "Record decision"}</Button>
          {review.error && <div className="basis-full"><ErrorState error={review.error} compact /></div>}
        </form>
      ) : (
        <p className="text-[13px] text-muted">
          {isAuthor ? "You proposed this version, so someone else must review it." : "Administrators record review decisions. Sign in with an administrator account to review."}
        </p>
      )}
    </section>
  );
}

function ProposalRow({ p }: { p: Proposal }) {
  const [open, setOpen] = useState(false);
  const diff = useProposalDiff(open ? p.id : null);
  const parent = useModel(open && !p.parent_id.startsWith("prop_") ? p.parent_id : null);
  const changes = diff.data?.pairs.flatMap((x) => x.changes) ?? [];
  return (
    <li className="overflow-hidden rounded-[14px] border border-hairline bg-panel">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="flex min-h-11 w-full flex-wrap items-center gap-2 px-3.5 py-2.5 text-left hover:bg-recessed">
        <ChevronRight size={14} aria-hidden className={cx("text-muted transition-transform duration-200", open && "rotate-90")} />
        <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-ink">{p.message || <span className="text-muted">No message</span>}</span>
        <ValidationChip v={p.validation} />
        <span className="text-[12.5px] text-muted">v{p.generation + 1} · {p.author} · {new Date(p.created_at).toLocaleString()}</span>
      </button>
      {open && (
        <div className="space-y-3 border-t border-hairline p-3.5">
          {diff.isLoading && <LoadingBlock rows={2} label="Loading changes" />}
          {diff.error && <ErrorState error={diff.error} compact />}
          {diff.data && (
            <>
              <ChangeSummary changes={changes} baseline={parent.data ? inventory(parent.data.document) : undefined} />
              {changes.length > 0 && <ChangeList changes={changes} />}
              {/* Through the same-origin proxy: the backend's /api/v1 paths don't exist on this origin. */}
              <a href={buildUrl(`api/v1/semantic/proposals/${p.id}/export`)} download className="inline-flex min-h-11 items-center gap-1 text-[13.5px] font-medium text-accent hover:underline sm:min-h-0">
                Download this version (YAML)
              </a>
              <Reviews p={p} />
            </>
          )}
        </div>
      )}
    </li>
  );
}

function Changes({ id }: { id: string }) {
  const q = useProposals(id);
  return (
    <div className="space-y-3">
      <p className="text-[14px] leading-relaxed text-body">
        Suggested new versions of this model, oldest first. Each <Term id="proposal">proposal</Term> is validated and immutable, and none is applied anywhere until
        it is reviewed.{" "}
        {q.data && <span className="text-muted">Stored in {q.data.storage} ({q.data.used} of {q.data.capacity} slots used).</span>}
      </p>
      {q.isLoading && <LoadingBlock rows={3} label="Loading proposals" />}
      {q.error && <ErrorState error={q.error} compact />}
      {q.data && q.data.proposals.length === 0 && (
        <EmptyState title="No proposed changes" icon={<GitCompareArrows size={20} />}>
          Use <span className="font-medium">Try an edit</span> to propose a version, or compare this model with another.
        </EmptyState>
      )}
      <ul className="space-y-2">{q.data?.proposals.map((p) => <ProposalRow key={p.id} p={p} />)}</ul>
      <Link href="/studio/compare" className="inline-flex min-h-11 items-center gap-1 text-[13.5px] font-medium text-accent hover:underline sm:min-h-0">
        Compare with another model <ArrowRight size={13} aria-hidden />
      </Link>
    </div>
  );
}

const TABS = ["Definition", "Validation", "Changes", "YAML", "Propose a change"] as const;
type Tab = (typeof TABS)[number];

function Glance({ label, value, onClick, dot }: { label: string; value: ReactNode; onClick: () => void; dot?: string }) {
  return (
    // The visible value leads the accessible name (WCAG 2.5.3); the tab it opens follows for screen readers.
    <button type="button" onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-[8px] px-2 py-1 text-[14px] text-body transition-colors duration-150 hover:bg-hover hover:text-ink">
      {dot && <span aria-hidden className={cx("size-2 rounded-full", dot)} />}
      {value}
      <span className="sr-only">, open {label}</span>
    </button>
  );
}

export function ModelInspector({ id }: { id: string }) {
  const q = useModel(id);
  const lib = useModelLibrary();
  const props = useProposals(id);
  const [tab, setTab] = useState<Tab>("Definition");
  const { spring } = useMotionPresets();
  if (q.isLoading) return <LoadingBlock rows={8} label="Loading model" />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const m = q.data!;
  const models = semanticModels(m.document);
  const summaries = lib.data?.models.find((x) => x.id === id)?.models ?? m.models ?? [];
  const totals = summaries.reduce((a, s) => ({ datasets: a.datasets + s.datasets, fields: a.fields + s.fields, relationships: a.relationships + s.relationships, metrics: a.metrics + s.metrics }),
    { datasets: 0, fields: 0, relationships: 0, metrics: 0 });
  const vr = m.validation_report;
  const valid = vr.status === "pass";
  const nProps = props.data?.proposals.length;
  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 break-words font-display text-[30px] font-semibold tracking-[-0.035em] text-ink">{models.map((x) => x.name).join(", ") || m.location}</h2>
          <OriginChip origin={m.origin} />
        </div>
        {summaries.map((s) => <p key={s.name ?? ""} className="mt-1.5 max-w-3xl text-[16px] leading-relaxed text-muted">{modelSentence(s)}</p>)}
        <ExpertOnly><p className="mt-1.5 break-all font-mono text-[12.5px] text-muted">{m.location}{m.revision ? ` @ ${m.revision}` : ""}</p></ExpertOnly>
      </div>
      <div className="-ml-2 flex flex-wrap items-center gap-x-1 gap-y-1" aria-label="Model at a glance" role="group">
        <Glance label="Definition" onClick={() => setTab("Definition")}
          value={<span className="tnum">{totals.metrics} metrics · {totals.datasets} datasets · {totals.fields} fields</span>} />
        <span aria-hidden className="text-faint">·</span>
        <Glance label="Validation" onClick={() => setTab("Validation")} dot={valid ? "bg-verified-fill" : "bg-danger-fill"}
          value={valid ? `Valid · Ossie ${m.ossie_version ?? "?"}` : `${vr.error_count} errors`} />
        <span aria-hidden className="text-faint">·</span>
        <Glance label="Changes" onClick={() => setTab("Changes")} dot={nProps ? "bg-warning-fill" : undefined}
          value={nProps === undefined ? "–" : nProps === 0 ? "No proposals" : `${nProps} proposed version${nProps === 1 ? "" : "s"}`} />
      </div>
      <div role="tablist" aria-label="Model views" className="flex gap-1 overflow-x-auto border-b border-hairline [scrollbar-width:none]">
        {TABS.map((t) => {
          const on = tab === t;
          return (
            <button key={t} role="tab" type="button" aria-selected={on} onClick={() => setTab(t)}
              id={`model-tab-${TABS.indexOf(t)}`} aria-controls="model-tabpanel" tabIndex={on ? 0 : -1}
              onKeyDown={(e) => rovingKeyDown(e, TABS, tab, setTab, "horizontal")}
              className={cx("relative min-h-11 shrink-0 whitespace-nowrap px-3 py-2 text-[14px] transition-colors lg:min-h-0", on ? "font-medium text-ink" : "text-muted hover:text-ink")}>
              {t}{t === "Validation" && vr.findings.length ? ` (${vr.findings.length})` : ""}
              {on && <motion.span layoutId={`model-tab-line-${id}`} transition={spring} aria-hidden className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-accent-fill" />}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id="model-tabpanel" aria-labelledby={`model-tab-${TABS.indexOf(tab)}`} tabIndex={0} className="rounded-[8px]">
        {tab === "Definition" && <div className="space-y-10">{models.map((x) => <Structure key={x.name} model={x} />)}</div>}
        {tab === "YAML" && (
          <div className="space-y-2.5">
            <GuidedNote>
              This is the model file itself, in <Term id="ossie">Apache Ossie</Term> format. You don&apos;t need to read it: the Definition tab shows the same content in plain words.
            </GuidedNote>
            <p className="font-mono text-[12.5px] text-muted">
              {m.revision ? `${m.revision} · ` : ""}sha256 {m.sha256.slice(0, 16)}…
            </p>
            <CodeView text={m.yaml} label="Model YAML" file={m.location} />
          </div>
        )}
        {tab === "Validation" && (
          <div className="space-y-3">
            <div className={cx("flex items-start gap-3 rounded-[16px] p-3.5", valid ? "bg-verified-soft" : "bg-danger-soft")}>
              {valid ? <CheckCircle2 size={20} aria-hidden className="mt-0.5 shrink-0 text-verified" /> : <CircleAlert size={20} aria-hidden className="mt-0.5 shrink-0 text-danger" />}
              <div className="min-w-0">
                <p className="font-display text-[16px] font-semibold text-ink">
                  {valid ? "This model follows the Apache Ossie standard" : `This model has ${vr.error_count} problem${vr.error_count === 1 ? "" : "s"} to fix`}
                </p>
                <p className="mt-0.5 text-[14px] text-body">
                  Any tool that reads <Term id="ossie">Ossie</Term> can load it{valid ? "" : " once the problems below are fixed"}. This covers the model&apos;s format; rules about the
                  live data itself (<Term id="shacl">SHACL</Term>) run in the Trust centre.
                </p>
              </div>
            </div>
            <Findings report={vr} />
            <p className="text-[13px] text-muted">revora-ossie-check {vr.tool_version} · Ossie {vr.ossie_version} · same validator as the CLI and CI</p>
          </div>
        )}
        {tab === "Changes" && <Changes id={id} />}
        {tab === "Propose a change" && <Scratchpad initial={m.yaml} baseId={id} baseSha256={m.sha256} onProposed={() => undefined} />}
      </div>
    </div>
  );
}
