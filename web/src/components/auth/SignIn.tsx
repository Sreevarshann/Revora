"use client";

import { Mail, MonitorSmartphone } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { RevoraMark } from "../brand/RevoraMark";
import { PageContainer } from "../ui/primitives";

const MESSAGES: Record<string, string> = {
  email: "Enter a valid email address.",
  origin: "The form was submitted from another site, so it was ignored.",
  callback: "That sign-in link is invalid or has expired. Request a new one.",
  rate_limited: "Too many sign-in emails were requested. Wait a few minutes and try again.",
  not_configured: "Sign-in is not configured on this deployment.",
};

const SAME_BROWSER = "Open the link in this same browser. The sign-in finishes where you asked for it, so a link opened on another device or browser will not work.";

/** Email one-time link sign-in. The form posts to this site's server; it never calls Supabase. */
export function SignIn({ configured }: { configured: boolean }) {
  const params = useSearchParams();
  const sent = params.get("sent") === "1";
  const error = params.get("error");
  return (
    <PageContainer className="max-w-[440px]! lg:pt-20">
      <section aria-labelledby="signin-card" className="text-center">
        <span className="inline-flex"><RevoraMark size={44} /></span>
        <h1 id="signin-card" className="mt-6 font-display text-[30px] font-semibold tracking-[-0.025em] text-ink sm:text-[34px]">Sign in to Revora</h1>
        <p className="mx-auto mt-2 max-w-[360px] text-[15.5px] leading-relaxed text-muted">
          Reading is open to everyone. Sign in to propose or review changes and keep your preferences.
        </p>
      </section>
      <section aria-label="Email sign-in link" className="mt-8 rounded-[16px] border border-hairline bg-panel p-6 sm:p-7">

        <div>
          {!configured ? (
            <p className="rounded-[14px] bg-recessed px-4 py-3 text-[14.5px] text-body">
              Sign-in is not configured on this deployment. Everything you can read is still available.
            </p>
          ) : sent ? (
            <div className="space-y-3">
              <p role="status" className="flex gap-3 rounded-[14px] bg-verified-soft px-4 py-3 text-[14.5px] text-ink">
                <Mail size={18} aria-hidden className="mt-0.5 shrink-0 text-verified" />
                <span>If that address can sign in, a link is on its way. It works once and expires after a short time.</span>
              </p>
              <p className="flex gap-3 px-1 text-[13.5px] leading-relaxed text-muted">
                <MonitorSmartphone size={16} aria-hidden className="mt-0.5 shrink-0" />
                <span>{SAME_BROWSER}</span>
              </p>
            </div>
          ) : (
            <form method="post" action="/auth/signin" className="space-y-3">
              <input type="hidden" name="next" value={params.get("next") ?? "/account"} />
              <label className="block text-[14px] font-medium text-ink" htmlFor="email">Work email</label>
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                maxLength={254}
                placeholder="you@company.com"
                aria-describedby="signin-hint"
                className="h-11 w-full rounded-[10px] border border-hairline-strong bg-panel px-3.5 text-[16px] text-ink placeholder:text-faint"
              />
              {error && <p role="alert" className="text-[14px] text-danger">{MESSAGES[error] ?? "Sign-in failed. Try again."}</p>}
              <button
                type="submit"
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-cta px-5 text-[15px] font-medium text-on-cta transition-[background-color,transform] hover:bg-cta-hover active:scale-[0.99]"
              >
                <Mail size={16} aria-hidden /> Email me a sign-in link
              </button>
              <p id="signin-hint" className="flex gap-2 pt-1 text-[13.5px] leading-relaxed text-muted">
                <MonitorSmartphone size={15} aria-hidden className="mt-0.5 shrink-0" />
                <span>{SAME_BROWSER}</span>
              </p>
            </form>
          )}
        </div>
      </section>
      <p className="mt-6 text-center text-[14px] text-muted">
        <Link href="/" className="rounded font-medium text-accent hover:underline">Continue without signing in</Link>
      </p>
    </PageContainer>
  );
}
