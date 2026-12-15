"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, ChevronRight, GitCompareArrows } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { buildUrl } from "@/lib/api/client";
import { useCreateProposal, useModel, useModelLibrary, useProposalDiff, useProposals, useReviewProposal, useReviews, useValidate, useWhoAmI } from "@/lib/api/hooks";
import type { Proposal, ReviewRequest } from "@/lib/api/types";
import { inventory, modelSentence } from "@/lib/ossie/summary";
import { rovingKeyDown } from "@/lib/ui/roving";

import { Button, Chip, EmptyState, LoadingBlock, Panel } from "../ui/primitives";
import { ErrorState } from "../ui/states";
import { Breaks, ChangeSummary } from "./Compare";
import { CodeView, Findings, ORIGIN_LABEL, ValidationChip } from "./shared";

type Dialect = { dialect?: string; expression?: string };
type Expr = { dialects?: Dialect[] } | undefined;
type Field = { name?: string; expression?: Expr; dimension?: { is_time?: boolean } | null; description?: string };
type Dataset = { name?: string; source?: string; primary_key?: string[]; fields?: Field[]; description?: string; custom_extensions?: unknown };
type Relationship = { name?: string; from?: string; to?: string; from_columns?: string[]; to_columns?: string[] };
type Metric = { name?: string; description?: string; expression?: Expr };
type SemanticModel = { name?: string; description?: string; datasets?: Dataset[]; relationships?: Relationship[]; metrics?: Metric[]; custom_extensions?: unknown };

function Dialects({ expr }: { expr: Expr }) {
  const ds = expr?.dialects ?? [];
  return (
    <ul className="space-y-0.5">
      {ds.map((d, i) => (
        <li key={i} className="flex items-baseline gap-2">
          <span className="w-[88px] shrink-0 text-[11px] font-semibold uppercase tracking-[0.04em] text-muted">{d.dialect}</span>
          <code className="break-all font-mono text-[12px] text-ink">{d.expression}</code>
        </li>
      ))}
    </ul>
  );
}

function role(f: Field): string {
  if (f.dimension && typeof f.dimension === "object") return f.dimension.is_time ? "time dimension" : "dimension";
  return "fact";
}

function Structure({ model }: { model: SemanticModel }) {
  return (
    <div className="space-y-4">
      {model.description && <p className="text-[13px] text-body">{model.description}</p>}
      {(model.datasets ?? []).map((ds) => (
        <Panel key={ds.name} title={<span>Dataset <span className="font-mono">{ds.name}</span></span>}
          meta={<span className="font-mono">{ds.source}</span>}>
          <p className="mb-3 text-[12.5px] text-muted">
            Primary key: <span className="font-mono text-ink">{(ds.primary_key ?? []).join(", ") || "none"}</span>
            {ds.custom_extensions ? <Chip tone="warning" className="ml-2">custom extensions</Chip> : null}
          </p>
          <table className="w-full text-[12.5px]">
            <thead className="text-left text-[11px] uppercase tracking-[0.06em] text-muted">
              <tr><th className="pb-1 pr-3">Field</th><th className="pr-3">Role</th><th>Expression</th></tr>
            </thead>
            <tbody>
              {(ds.fields ?? []).map((f) => (
                <tr key={f.name} className="border-t border-hairline align-top">
                  <td className="py-1.5 pr-3 font-mono text-ink">{f.name}{(ds.primary_key ?? []).includes(String(f.name)) && <Chip className="ml-1.5">PK</Chip>}</td>
                  <td className="py-1.5 pr-3 text-body">{role(f)}</td>
                  <td className="py-1.5"><Dialects expr={f.expression} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      ))}
      <Panel title="Relationships" meta={`${model.relationships?.length ?? 0}`}>
        {(model.relationships ?? []).length === 0 ? <p className="text-[12.5px] text-muted">None declared.</p> : (
          <ul className="space-y-1 text-[12.5px]">
            {model.relationships!.map((r) => (
              <li key={r.name}><span className="font-mono text-ink">{r.name}</span>: <span className="font-mono">{r.from}({(r.from_columns ?? []).join(", ")})</span> → <span className="font-mono">{r.to}({(r.to_columns ?? []).join(", ")})</span></li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Metrics" meta={`${model.metrics?.length ?? 0} model-level`}>
        <ul className="divide-y divide-hairline">
          {(model.metrics ?? []).map((m) => (
            <li key={m.name} className="py-2">
              <p className="font-mono text-[13px] font-medium text-ink">{m.name}</p>
              {m.description && <p className="mb-1 text-[12px] text-muted">{m.description}</p>}
              <Dialects expr={m.expression} />
            </li>
          ))}
        </ul>
      </Panel>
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
      <p className="text-[12.5px] text-muted">
        Edit a copy and check it against the pinned schema and Revora&apos;s lint. Validating saves nothing. Proposing stores an
        immutable, validated version for review (semantic model editors only); nothing is ever applied to Snowflake from here.
      </p>
      <label htmlFor="ossie-scratch" className="sr-only">Ossie YAML</label>
      <textarea id="ossie-scratch" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false}
        className="h-[360px] w-full rounded-[8px] border border-hairline bg-recessed p-3 font-mono text-[12px] text-ink" />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={() => v.mutate(text)} disabled={v.isPending}>{v.isPending ? "Checking…" : "Check"}</Button>
        <Button variant="ghost" onClick={() => { setText(initial); v.reset(); propose.reset(); }}>Reset to original</Button>
        {v.data && <ValidationChip v={v.data} />}
      </div>
      {v.error && <ErrorState error={v.error} compact />}
      {v.data && <Findings report={v.data} />}
      <div className="flex flex-wrap items-end gap-2 border-t border-hairline pt-3">
        <div className="min-w-[220px] flex-1">
          <label htmlFor="proposal-msg" className="mb-1 block text-[12px] text-muted">Why this change?</label>
          <input id="proposal-msg" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={500}
            className="h-8 w-full rounded-[6px] border border-hairline bg-panel px-2 text-[13px] text-ink" placeholder="e.g. Count only unresolved critical incidents" />
        </div>
        <Button disabled={!changed || propose.isPending}
          onClick={() => propose.mutate({ base_id: baseId, yaml: text, message, base_sha256: baseSha256 }, {
            onSuccess: () => { void qc.invalidateQueries({ queryKey: ["semantic", "proposals"] }); onProposed(); },
          })}>
          {propose.isPending ? "Proposing…" : "Propose this version"}
        </Button>
      </div>
      {!changed && <p className="text-[12px] text-muted">Edit the YAML to propose a new version.</p>}
      {propose.error && <ErrorState error={propose.error} compact />}
      {propose.data && (
        <p className="text-[12.5px] text-verified">
          {propose.data.created ? "Stored" : "Already proposed"} as <span className="font-mono">{propose.data.id}</span>. It appears under Changes.
        </p>
      )}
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
    <section aria-label="Review" className="space-y-2 rounded-[8px] bg-recessed p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-[12.5px] font-medium text-ink">Review</p>
        {q.data && <Chip tone={DECISION_TONE[state]}>{DECISION_LABEL[state] ?? state}</Chip>}
        <span className="text-[11.5px] text-muted">A decision is recorded only; nothing is applied to Snowflake.</span>
      </div>
      {q.isLoading && <LoadingBlock rows={1} label="Loading reviews" />}
      {q.error && <ErrorState error={q.error} compact />}
      {q.data && q.data.reviews.length > 0 && (
        <ul className="space-y-1 text-[12.5px]">
          {q.data.reviews.map((r, i) => (
            <li key={i}>
              <span className="font-medium text-ink">{DECISION_LABEL[r.decision] ?? r.decision}</span>
              <span className="text-muted"> · {r.reviewer} · {new Date(r.created_at).toLocaleString()}</span>
              {r.comment && <p className="text-body">{r.comment}</p>}
            </li>
          ))}
        </ul>
      )}
      {isAdmin && !isAuthor ? (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); review.mutate({ decision, comment: comment.trim() }, { onSuccess: () => setComment("") }); }}>
          <label className="text-[12px] text-muted">Decision
            <select aria-label="Decision" value={decision} onChange={(e) => setDecision(e.target.value as ReviewRequest["decision"])}
              className="ml-2 rounded-[6px] border border-hairline bg-panel px-2 py-1 text-[12.5px] text-ink">
              <option value="approved">Approve</option>
              <option value="changes_requested">Request changes</option>
              <option value="rejected">Reject</option>
            </select>
          </label>
          <input aria-label="Review comment" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} placeholder="Comment (optional)"
            className="min-w-[200px] flex-1 rounded-[6px] border border-hairline bg-panel px-2 py-1 text-[12.5px]" />
          <Button type="submit" disabled={review.isPending}>{review.isPending ? "Recording…" : "Record decision"}</Button>
          {review.error && <div className="basis-full"><ErrorState error={review.error} compact /></div>}
        </form>
      ) : (
        <p className="text-[12px] text-muted">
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
    <li className="rounded-[8px] border border-hairline">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="flex w-full flex-wrap items-center gap-2 px-3 py-2 text-left hover:bg-recessed">
        <ChevronRight size={13} aria-hidden className={`text-muted transition-transform duration-[var(--dur-fast)] ${open ? "rotate-90" : ""}`} />
        <span className="min-w-0 flex-1 truncate text-[13px] text-ink">{p.message || <span className="text-muted">No message</span>}</span>
        <ValidationChip v={p.validation} />
        <span className="text-[11.5px] text-muted">v{p.generation + 1} · {p.author} · {new Date(p.created_at).toLocaleString()}</span>
      </button>
      {open && (
        <div className="space-y-3 border-t border-hairline p-3">
          {diff.isLoading && <LoadingBlock rows={2} label="Loading changes" />}
          {diff.error && <ErrorState error={diff.error} compact />}
          {diff.data && (
            <>
              <ChangeSummary changes={changes} baseline={parent.data ? inventory(parent.data.document) : undefined} />
              <ul className="space-y-1 text-[12.5px]">
                {changes.map((c, i) => (
                  <li key={i}><span className="text-muted">{c.object_type}</span> <span className="font-mono text-ink">{c.path}</span>: {c.message}<Breaks c={c} /></li>
                ))}
              </ul>
              {/* Through the same-origin proxy: the backend's /api/v1 paths don't exist on this origin. */}
              <a href={buildUrl(`api/v1/semantic/proposals/${p.id}/export`)} download className="inline-block text-[12px] font-medium text-accent hover:underline">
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
      <p className="text-[12.5px] text-muted">
        Proposed versions of this model, oldest first. Each is validated and immutable, and none is applied anywhere.{" "}
        {q.data && <>Stored in {q.data.storage} ({q.data.used} of {q.data.capacity} slots used).</>}
      </p>
      {q.isLoading && <LoadingBlock rows={3} label="Loading proposals" />}
      {q.error && <ErrorState error={q.error} compact />}
      {q.data && q.data.proposals.length === 0 && (
        <EmptyState title="No proposed changes" icon={<GitCompareArrows size={20} />}>
          Use <span className="font-medium">Try an edit</span> to propose a version, or compare this model with another.
        </EmptyState>
      )}
      <ul className="space-y-1.5">{q.data?.proposals.map((p) => <ProposalRow key={p.id} p={p} />)}</ul>
      <Link href={`/studio/compare`} className="inline-flex items-center gap-1 text-[12.5px] font-medium text-accent hover:underline">
        Compare with another model <ArrowRight size={12} aria-hidden />
      </Link>
    </div>
  );
}

const TABS = ["Contains", "Valid?", "Changes", "YAML", "Try an edit"] as const;
type Tab = (typeof TABS)[number];

function Glance({ label, value, detail, onClick, tone }: { label: string; value: React.ReactNode; detail: string; onClick: () => void; tone?: string }) {
  return (
    <button type="button" onClick={onClick} className="rounded-[10px] border border-hairline bg-panel p-3 text-left transition-colors duration-[var(--dur-fast)] hover:bg-recessed">
      <p className="flex items-center gap-1.5 text-[12px] text-muted">{tone && <span aria-hidden className={`h-2 w-2 rounded-full ${tone}`} />}{label}</p>
      <p className="mt-0.5 text-[15px] font-semibold text-ink">{value}</p>
      <p className="mt-0.5 text-[11.5px] text-muted">{detail}</p>
    </button>
  );
}

export function ModelInspector({ id }: { id: string }) {
  const q = useModel(id);
  const lib = useModelLibrary();
  const props = useProposals(id);
  const [tab, setTab] = useState<Tab>("Contains");
  if (q.isLoading) return <LoadingBlock rows={8} label="Loading model" />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const m = q.data!;
  const models = ((m.document as { semantic_model?: SemanticModel[] }).semantic_model ?? []);
  const summaries = lib.data?.models.find((x) => x.id === id)?.models ?? [];
  const totals = summaries.reduce((a, s) => ({ datasets: a.datasets + s.datasets, fields: a.fields + s.fields, relationships: a.relationships + s.relationships, metrics: a.metrics + s.metrics }),
    { datasets: 0, fields: 0, relationships: 0, metrics: 0 });
  const vr = m.validation_report;
  const valid = vr.status === "pass";
  const nProps = props.data?.proposals.length;
  return (
    <div className="space-y-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-[22px] font-semibold text-ink">{models.map((x) => x.name).join(", ") || m.location}</h2>
          <Chip>{ORIGIN_LABEL[m.origin] ?? m.origin}</Chip>
        </div>
        {summaries.map((s) => <p key={s.name ?? ""} className="mt-1 max-w-3xl text-[13px] text-body">{modelSentence(s)}</p>)}
      </div>
      <div className="grid gap-2 sm:grid-cols-3" aria-label="Model at a glance">
        <Glance label="Contains" onClick={() => setTab("Contains")}
          value={`${totals.metrics} metrics`} detail={`${totals.datasets} datasets · ${totals.fields} fields · ${totals.relationships} relationships`} />
        <Glance label="Valid?" onClick={() => setTab("Valid?")} tone={valid ? "bg-verified-fill" : "bg-danger-fill"}
          value={valid ? "Valid" : `${vr.error_count} errors`}
          detail={`Ossie ${m.ossie_version ?? "?"} schema + lint${vr.warning_count ? ` · ${vr.warning_count} warnings` : ""}`} />
        <Glance label="Changed?" onClick={() => setTab("Changes")} tone={nProps ? "bg-warning-fill" : undefined}
          value={nProps === undefined ? "–" : nProps === 0 ? "No proposals" : `${nProps} proposed version${nProps === 1 ? "" : "s"}`}
          detail="Proposals are reviewed, never auto-applied" />
      </div>
      <div role="tablist" aria-label="Model views" className="flex gap-1 overflow-x-auto border-b border-hairline [scrollbar-width:none]">
        {TABS.map((t) => (
          <button key={t} role="tab" type="button" aria-selected={tab === t} onClick={() => setTab(t)}
            id={`model-tab-${TABS.indexOf(t)}`} aria-controls="model-tabpanel" tabIndex={tab === t ? 0 : -1}
            onKeyDown={(e) => rovingKeyDown(e, TABS, tab, setTab, "horizontal")}
            className={`-mb-px min-h-11 shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-[13px] lg:min-h-0 ${tab === t ? "border-accent-fill font-medium text-ink" : "border-transparent text-muted hover:text-ink"}`}>
            {t}{t === "Valid?" && m.validation_report.findings.length ? ` (${m.validation_report.findings.length})` : ""}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="model-tabpanel" aria-labelledby={`model-tab-${TABS.indexOf(tab)}`} tabIndex={0} className="rounded-[4px]">
        {tab === "Contains" && models.map((x) => <Structure key={x.name} model={x} />)}
        {tab === "YAML" && (
          <div className="space-y-2">
            <p className="font-mono text-[11.5px] text-muted">{m.location}{m.revision ? ` @ ${m.revision}` : ""} · sha256 {m.sha256.slice(0, 16)}…</p>
            <CodeView text={m.yaml} label="Model YAML" />
          </div>
        )}
        {tab === "Valid?" && (
          <div className="space-y-2">
            <p className="text-[12px] text-muted">revora-ossie-check {m.validation_report.tool_version} · Ossie {m.validation_report.ossie_version} · same validator as the CLI and CI</p>
            <Findings report={m.validation_report} />
          </div>
        )}
        {tab === "Changes" && <Changes id={id} />}
        {tab === "Try an edit" && <Scratchpad initial={m.yaml} baseId={id} baseSha256={m.sha256} onProposed={() => undefined} />}
      </div>
    </div>
  );
}
