"use client";

import { useWhoAmI } from "@/lib/api/hooks";

import { Chip, LoadingBlock, PageHeader, Panel } from "../ui/primitives";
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
    </div>
  );
}
