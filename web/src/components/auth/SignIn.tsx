"use client";

import { useSearchParams } from "next/navigation";

import { PageHeader, Panel } from "../ui/primitives";

const MESSAGES: Record<string, string> = {
  email: "Enter a valid email address.",
  origin: "The form was submitted from another site, so it was ignored.",
  callback: "That sign-in link is invalid or has expired. Request a new one.",
  rate_limited: "Too many sign-in emails were requested. Wait a few minutes and try again.",
  not_configured: "Sign-in is not configured on this deployment.",
};

/** Email one-time link sign-in. The form posts to this site's server; it never calls Supabase. */
export function SignIn({ configured }: { configured: boolean }) {
  const params = useSearchParams();
  const sent = params.get("sent") === "1";
  const error = params.get("error");
  return (
    <div className="mx-auto max-w-[520px]">
      <PageHeader eyebrow="Account" title="Sign in" description="Browsing is open to everyone, read-only. Signing in lets editors propose model versions and administrators review them." />
      <Panel title="Email sign-in link">
        {!configured ? (
          <p className="text-body">Sign-in is not configured on this deployment. Everything you can read is still available.</p>
        ) : sent ? (
          <p role="status" className="text-body">If that address can sign in, a link is on its way. It works once and expires after a short time.</p>
        ) : (
          <form method="post" action="/auth/signin" className="space-y-3">
            <input type="hidden" name="next" value={params.get("next") ?? "/account"} />
            <label className="block text-[13px] font-medium text-ink" htmlFor="email">Work email</label>
            <input id="email" name="email" type="email" required autoComplete="email" maxLength={254}
              className="w-full rounded-[8px] border border-hairline bg-panel px-3 py-2 text-[14px] text-ink" />
            {error && <p role="alert" className="text-[13px] text-danger">{MESSAGES[error] ?? "Sign-in failed. Try again."}</p>}
            <button type="submit" className="rounded-[8px] bg-accent px-3 py-2 text-[13px] font-medium text-on-accent hover:brightness-110">Email me a sign-in link</button>
          </form>
        )}
      </Panel>
    </div>
  );
}
