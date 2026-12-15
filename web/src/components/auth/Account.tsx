"use client";

import { useState } from "react";

import { usePreferences, useSavePreferences, useWhoAmI } from "@/lib/api/hooks";
import type { Preferences as Prefs } from "@/lib/api/types";

import { Button, Chip, LoadingBlock, PageHeader, Panel } from "../ui/primitives";
import { ErrorState } from "../ui/states";

/** Who the backend says you are. Roles come from the verified token, never from the browser. */
export function Account({ email }: { email: string | null }) {
  const who = useWhoAmI();
  return (
    <div className="mx-auto max-w-[620px]">
      <PageHeader eyebrow="Account" title="Your account" />
      <Panel title="Identity">
        {email && <p className="text-body">Signed in as <span className="font-medium text-ink">{email}</span></p>}
        {who.isLoading && <LoadingBlock rows={2} />}
        {who.error && <ErrorState error={who.error} compact />}
        {who.data && (
          <div className="mt-3 space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {who.data.roles.length ? who.data.roles.map((r) => <Chip key={r}>{r.replaceAll("_", " ")}</Chip>) : <Chip tone="warning">no Revora role</Chip>}
            </div>
            <p className="text-[12px] text-muted">Roles are assigned by an administrator and carried in your verified access token.</p>
          </div>
        )}
        <form method="post" action="/auth/signout" className="mt-4">
          <button type="submit" className="rounded-[8px] border border-hairline px-3 py-2 text-[13px] font-medium text-ink hover:bg-recessed">Sign out</button>
        </form>
      </Panel>
      {who.data && who.data.method === "oidc" && <PreferencesPanel />}
    </div>
  );
}

const THEMES: Prefs["theme"][] = ["system", "light", "dark"];
const MODES: Prefs["explorer_mode"][] = ["simple", "explore", "expert"];

/** Saved per user by the backend (Supabase, row-level security: each user reads and writes only their own row). */
export function PreferencesPanel() {
  const prefs = usePreferences(true);
  const save = useSavePreferences();
  const [draft, setDraft] = useState<Prefs | null>(null);
  const current = draft ?? prefs.data ?? null;
  return (
    <Panel title="Preferences" className="mt-4">
      {prefs.isLoading && <LoadingBlock rows={2} />}
      {prefs.error && <ErrorState error={prefs.error} compact />}
      {current && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(current, { onSuccess: () => setDraft(null) }); }}>
          <label className="flex items-center justify-between gap-3 text-[13px] text-body">Theme
            <select aria-label="Theme" value={current.theme} onChange={(e) => setDraft({ ...current, theme: e.target.value as Prefs["theme"] })}
              className="rounded-[6px] border border-hairline bg-panel px-2 py-1 text-ink">
              {THEMES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="flex items-center justify-between gap-3 text-[13px] text-body">Explorer mode
            <select aria-label="Explorer mode" value={current.explorer_mode} onChange={(e) => setDraft({ ...current, explorer_mode: e.target.value as Prefs["explorer_mode"] })}
              className="rounded-[6px] border border-hairline bg-panel px-2 py-1 text-ink">
              {MODES.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={save.isPending || draft === null}>{save.isPending ? "Saving…" : "Save preferences"}</Button>
            {save.isSuccess && draft === null && <span className="text-[12px] text-muted">Saved to your account.</span>}
          </div>
          {save.error && <ErrorState error={save.error} compact />}
        </form>
      )}
    </Panel>
  );
}
