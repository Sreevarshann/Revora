"use client";

import { Check, Clock, KeyRound, LogOut, Minus, SlidersHorizontal, UserRound } from "lucide-react";
import { useState } from "react";

import { usePreferences, useSavePreferences, useWhoAmI } from "@/lib/api/hooks";
import type { Preferences as Prefs } from "@/lib/api/types";

import { ROLES } from "../governance/logic";
import { NextSteps, Term, Tile } from "../ui/canvas";
import { Button, Chip, LoadingBlock, PageContainer, PageHeader } from "../ui/primitives";
import { ErrorState } from "../ui/states";

function expiry(expiresAt: number | null): string | null {
  if (expiresAt === null) return null;
  const when = new Date(expiresAt * 1000);
  const mins = Math.round((when.getTime() - Date.now()) / 60000);
  const rel = mins <= 0 ? "expired" : mins < 60 ? `in ${mins} min` : `in ${Math.round(mins / 60)} h`;
  return `${when.toLocaleString()} (${rel})`;
}

/** Who the backend says you are. Roles come from the verified token, never from the browser. */
export function Account({ email, signOutRefused = false }: { email: string | null; signOutRefused?: boolean }) {
  const who = useWhoAmI();
  const held = new Set(who.data?.roles ?? []);
  const known = new Set(ROLES.map((r) => r.id));
  const extra = (who.data?.roles ?? []).filter((r) => !known.has(r));
  return (
    <PageContainer className="max-w-[880px]!">
      <PageHeader />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <Tile title="Identity" icon={<UserRound size={15} />} accent>
          <div aria-live="polite" className="space-y-3">
            {signOutRefused && (
              <p role="alert" className="text-[13px] text-danger">
                Sign-out was refused because the request did not come from this site, so you are still signed in. Use the Sign out button on this page.
              </p>
            )}
            {email && <p className="text-[14px] text-body">Signed in as <span className="font-medium text-ink">{email}</span></p>}
            {who.isLoading && <LoadingBlock rows={2} />}
            {who.error && <ErrorState error={who.error} compact />}
            {who.data && (
              <dl className="grid grid-cols-[minmax(0,1fr)] gap-x-4 gap-y-2 text-[13px] sm:grid-cols-[auto_minmax(0,1fr)]">
                {who.data.display_name && (<><dt className="text-muted">Name</dt><dd className="text-ink">{who.data.display_name}</dd></>)}
                <dt className="text-muted">Subject</dt><dd className="break-all font-mono text-[12px] text-ink">{who.data.subject}</dd>
                <dt className="text-muted">Signed in with</dt><dd className="text-ink">{who.data.method === "oidc" ? "Verified sign-in token (OIDC)" : who.data.method}</dd>
                <dt className="flex items-center gap-1 text-muted"><Clock size={13} aria-hidden /> Token expires</dt>
                <dd className="text-ink">{expiry(who.data.expires_at) ?? "No expiry reported"}</dd>
              </dl>
            )}
            <form method="post" action="/auth/signout" className="pt-1">
              <button type="submit" className="inline-flex h-[var(--control-h)] items-center gap-1.5 rounded-full border border-hairline bg-panel px-4 text-[13px] font-medium text-ink shadow-[var(--shadow-1)] hover:border-hairline-strong hover:bg-recessed">
                <LogOut size={14} aria-hidden /> Sign out
              </button>
            </form>
          </div>
        </Tile>

        <Tile title="Your roles" icon={<KeyRound size={15} />}>
          {who.data && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5" aria-label="Roles you hold">
                {who.data.roles.length ? who.data.roles.map((r) => <Chip key={r} tone="accent">{r.replaceAll("_", " ")}</Chip>) : <Chip tone="warning">no Revora role</Chip>}
              </div>
              <ul className="space-y-1.5" aria-label="What each role allows">
                {ROLES.map((r) => {
                  const has = held.has(r.id);
                  return (
                    <li key={r.id} className="flex gap-2.5 rounded-[12px] border border-hairline px-3 py-2">
                      <span aria-hidden className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ${has ? "bg-verified-soft text-verified" : "bg-recessed text-faint"}`}>
                        {has ? <Check size={12} /> : <Minus size={12} />}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-ink">{r.label}<span className="sr-only">{has ? " (you hold this role)" : " (not held)"}</span></p>
                        <p className="text-[12.5px] text-muted">{r.allows}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {extra.length > 0 && <p className="text-[12px] text-muted">Other roles in your token: {extra.join(", ")}</p>}
              <p className="text-[12px] text-muted">
                Roles are assigned by an administrator and carried in your verified access token. The server checks them on every request; see{" "}
                <Term id="proposal">proposals</Term> for what editors and administrators do.
              </p>
            </div>
          )}
          {who.isLoading && <LoadingBlock rows={3} />}
          {who.error && <ErrorState error={who.error} compact />}
        </Tile>

        {who.data && who.data.method === "oidc" && <PreferencesPanel />}
      </div>
      <NextSteps
        className="mt-8"
        steps={[
          { href: "/studio", label: "Propose a change", description: "Open a model in Semantic Studio.", icon: <SlidersHorizontal size={15} /> },
          { href: "/governance#proposals", label: "See proposals and reviews", description: "Recent proposals and their review state.", icon: <KeyRound size={15} /> },
        ]}
      />
    </PageContainer>
  );
}

const THEMES: Prefs["theme"][] = ["system", "light", "dark"];
const MODES: Prefs["explorer_mode"][] = ["simple", "explore", "expert"];

const SELECT = "h-10 min-w-[9rem] rounded-[10px] border border-hairline-strong bg-panel px-3 text-[13px] capitalize text-ink shadow-[var(--shadow-1)]";

/** Saved per user by the backend (Supabase, row-level security: each user reads and writes only their own row). */
export function PreferencesPanel() {
  const prefs = usePreferences(true);
  const save = useSavePreferences();
  const [draft, setDraft] = useState<Prefs | null>(null);
  const current = draft ?? prefs.data ?? null;
  return (
    <Tile title="Preferences" icon={<SlidersHorizontal size={15} />}>
      {prefs.isLoading && <LoadingBlock rows={2} />}
      {prefs.error && <ErrorState error={prefs.error} compact />}
      {current && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(current, { onSuccess: () => setDraft(null) }); }}>
          <p className="text-[12.5px] text-muted">Stored with your account, so they follow you to any browser where you sign in.</p>
          <label className="flex items-center justify-between gap-3 rounded-[12px] bg-recessed px-3 py-2 text-[13px] text-body">Theme
            <select aria-label="Theme" value={current.theme} onChange={(e) => setDraft({ ...current, theme: e.target.value as Prefs["theme"] })} className={SELECT}>
              {THEMES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="flex items-center justify-between gap-3 rounded-[12px] bg-recessed px-3 py-2 text-[13px] text-body">Explorer mode
            <select aria-label="Explorer mode" value={current.explorer_mode} onChange={(e) => setDraft({ ...current, explorer_mode: e.target.value as Prefs["explorer_mode"] })} className={SELECT}>
              {MODES.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <div className="flex flex-wrap items-center gap-3" aria-live="polite">
            <Button type="submit" variant="primary" disabled={save.isPending || draft === null}>{save.isPending ? "Saving…" : "Save preferences"}</Button>
            {save.isSuccess && draft === null && <span className="text-[12px] text-muted">Saved to your account.</span>}
          </div>
          {save.error && <ErrorState error={save.error} compact />}
        </form>
      )}
    </Tile>
  );
}
