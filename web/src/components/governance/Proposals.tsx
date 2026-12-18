"use client";

import { useQueries } from "@tanstack/react-query";
import { ArrowRight, Check, Minus, UsersRound } from "lucide-react";
import Link from "next/link";

import { apiGet } from "@/lib/api/client";
import { useModelLibrary, useReviews, useWhoAmI } from "@/lib/api/hooks";
import type { ModelEntry, Proposal, ProposalHistory } from "@/lib/api/types";

import { Evidence, GuidedNote, Term, Tile } from "../ui/canvas";
import { Clamp, Chip, LoadingBlock } from "../ui/primitives";
import { ErrorState } from "../ui/states";

import { ROLES, type Verdict } from "./logic";
import { SubHeading, VerdictLine } from "./ui";


/** Proposal history for every library model. Same query keys as useProposals, so the cache is shared with Studio. */
export function useProposalOverview() {
  const lib = useModelLibrary();
  const models = lib.data?.models ?? [];
  const results = useQueries({
    queries: models.map((m) => ({
      queryKey: ["semantic", "proposals", m.id],
      queryFn: ({ signal }: { signal: AbortSignal }) => apiGet<ProposalHistory>("api/v1/semantic/proposals", { query: { model: m.id }, signal }),
      retry: false,
    })),
  });
  const loaded = results.filter((r) => r.data).map((r) => r.data as ProposalHistory);
  const total = loaded.reduce((n, h) => n + h.proposals.length, 0);
  const done = Boolean(lib.data) && results.every((r) => !r.isPending);
  const verdict: Verdict | null = done
    ? { tone: "neutral", text: total === 0 ? "No proposals recorded yet" : `${total} proposal${total === 1 ? "" : "s"} across ${loaded.filter((h) => h.proposals.length).length} model${loaded.filter((h) => h.proposals.length).length === 1 ? "" : "s"}` }
    : null;
  return { lib, models, results, total, verdict };
}

const DECISION_LABEL: Record<string, string> = { approved: "Approved", changes_requested: "Changes requested", rejected: "Rejected", pending: "Awaiting review" };
const DECISION_TONE: Record<string, "verified" | "warning" | "danger" | "neutral"> = { approved: "verified", changes_requested: "warning", rejected: "danger", pending: "neutral" };

function ProposalRow({ p }: { p: Proposal }) {
  const reviews = useReviews(p.id);
  const state = reviews.data?.state ?? "pending";
  return (
    <li className="min-w-0 rounded-[12px] border border-hairline px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-[14px] font-medium text-ink">{p.message || "(no message)"}</p>
        {reviews.data && <Chip tone={DECISION_TONE[state] ?? "neutral"}>{DECISION_LABEL[state] ?? state}</Chip>}
      </div>
      <p className="mt-0.5 text-[13px] text-muted">
        Version {p.generation} by {p.author} · {new Date(p.created_at).toLocaleString()} · validation {p.validation.status}
        {reviews.data && <> · <span className="tnum">{reviews.data.reviews.length}</span> review{reviews.data.reviews.length === 1 ? "" : "s"}</>}
      </p>
      {reviews.error && <div className="mt-1.5"><ErrorState error={reviews.error} compact /></div>}
      <p className="mt-0.5 font-mono text-[12px] text-muted">{p.id}</p>
    </li>
  );
}

function ModelProposals({ m, history, error, loading }: { m: ModelEntry; history?: ProposalHistory; error: unknown; loading: boolean }) {
  const name = m.models.map((x) => x.name).join(", ") || m.location;
  const recent = history ? [...history.proposals].reverse().slice(0, 3) : [];
  return (
    <li className="min-w-0 rounded-[14px] bg-recessed p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-mono text-[13.5px] font-medium text-ink" title={m.id}>{name}</span>
        <Chip>{m.origin === "snowflake_registry" ? `registry ${m.revision ?? ""}`.trim() : m.origin}</Chip>
        {history && <span className="tnum text-[13px] text-muted">{history.proposals.length} proposal{history.proposals.length === 1 ? "" : "s"}</span>}
        <Link href={`/studio?model=${encodeURIComponent(m.id)}`} className="inline-flex min-h-11 items-center gap-1 rounded text-[13.5px] font-medium text-accent hover:underline sm:min-h-0">
          Open in Studio <ArrowRight size={13} aria-hidden />
        </Link>
      </div>
      {loading && <div className="mt-2"><LoadingBlock rows={1} label="Loading proposals" /></div>}
      {Boolean(error) && <div className="mt-2"><ErrorState error={error} compact /></div>}
      {recent.length > 0 && <ul className="mt-2 space-y-1.5">{recent.map((p) => <ProposalRow key={p.id} p={p} />)}</ul>}
      {history && history.proposals.length > recent.length && (
        <p className="mt-1.5 text-[13px] text-muted">Showing the {recent.length} most recent. The full history is in Studio.</p>
      )}
    </li>
  );
}

export function ProposalsSection() {
  const { lib, models, results, verdict } = useProposalOverview();
  const who = useWhoAmI();
  const held = new Set(who.data?.roles ?? []);
  const storage = results.find((r) => r.data)?.data?.storage;
  return (
    <Tile id="proposals" className="scroll-mt-24" title="Who can change a definition?" eyebrow="Proposals and reviews" icon={<UsersRound size={15} />}>
      <div className="space-y-5">
        <Clamp className="max-w-3xl text-[15px] leading-relaxed text-body">
          Definitions never change silently. An editor submits a <Term id="proposal">proposal</Term>: a new, validated version kept alongside
          the old one. An administrator who did not write it then reviews it. Every proposal and decision is recorded and never edited;
          nothing is applied to Snowflake from here.
        </Clamp>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <section aria-labelledby="roles-h" className="min-w-0 space-y-2.5">
            <SubHeading id="roles-h">Roles</SubHeading>
            <ul className="space-y-1.5">
              {ROLES.map((r) => {
                const has = held.has(r.id);
                return (
                  <li key={r.id} className="flex gap-2.5 rounded-[12px] border border-hairline px-3 py-2">
                    <span aria-hidden className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ${has ? "bg-verified-soft text-verified" : "bg-recessed text-faint"}`}>
                      {has ? <Check size={12} /> : <Minus size={12} />}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[14px] font-medium text-ink">
                        {r.label}
                        {has && <span className="ml-1.5 text-[13px] font-normal text-verified">(you)</span>}
                      </p>
                      <p className="text-[13.5px] text-muted">{r.allows}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div aria-live="polite" className="text-[13.5px] text-body">
              {who.isLoading && <LoadingBlock rows={1} label="Checking your role" />}
              {who.error && <ErrorState error={who.error} compact />}
              {who.data && (
                <p>
                  You are browsing as <span className="font-medium text-ink">{who.data.display_name ?? who.data.subject}</span>
                  {who.data.roles.length ? <> with the {who.data.roles.map((x) => x.replaceAll("_", " ")).join(", ")} role.</> : <>, with no Revora role.</>}{" "}
                  The server checks your role on every request; this page only reflects what it says.
                  {who.data.method === "anonymous" && <> <Link href="/signin" className="font-medium text-accent hover:underline">Sign in</Link> to propose or review.</>}
                </p>
              )}
            </div>
          </section>

          <section aria-labelledby="props-h" className="min-w-0 space-y-2.5">
            <SubHeading id="props-h">Recent proposals</SubHeading>
            <div aria-live="polite" className="space-y-2.5">
              {lib.isLoading && <LoadingBlock rows={2} label="Loading models" />}
              {lib.error && <ErrorState error={lib.error} compact />}
              {verdict && <VerdictLine verdict={verdict} />}
              {models.length > 0 && (
                <ul className="space-y-2">
                  {models.map((m, i) => (
                    <ModelProposals key={m.id} m={m} history={results[i]?.data} error={results[i]?.error} loading={Boolean(results[i]?.isLoading)} />
                  ))}
                </ul>
              )}
            </div>
            <GuidedNote>This overview is read-only. To propose or review a change, open the model in Semantic Studio.</GuidedNote>
            {storage && (
              <Evidence title="Where proposals are stored">
                <p>{storage}</p>
              </Evidence>
            )}
          </section>
        </div>
      </div>
    </Tile>
  );
}
