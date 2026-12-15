"use client";

import { Eye, Mail, MonitorSmartphone, PenLine } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { RevoraMark } from "../brand/RevoraMark";
import { PageContainer, PageHeader } from "../ui/primitives";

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
    <PageContainer className="max-w-[560px]!">
      <PageHeader />
      <section aria-labelledby="signin-card" className="relative overflow-hidden rounded-[24px] border border-hairline bg-panel p-6 shadow-[var(--shadow-3)] sm:p-8">
        <span aria-hidden className="rv-grad-bg absolute inset-x-0 top-0 h-[3px]" />
        <RevoraMark size={40} />
        <h2 id="signin-card" className="mt-5 font-display text-[20px] font-semibold tracking-[-0.015em] text-ink">Email sign-in link</h2>
        <p className="mt-1.5 text-[14px] leading-relaxed text-body">
          Reading is open to everyone. Sign in to propose or review changes and keep your preferences.
        </p>

        <div className="mt-6">
          {!configured ? (
            <p className="rounded-[14px] bg-recessed px-4 py-3 text-[13.5px] text-body">
              Sign-in is not configured on this deployment. Everything you can read is still available.
            </p>
          ) : sent ? (
            <div className="space-y-3">
              <p role="status" className="flex gap-3 rounded-[14px] bg-verified-soft px-4 py-3 text-[13.5px] text-ink">
                <Mail size={18} aria-hidden className="mt-0.5 shrink-0 text-verified" />
                <span>If that address can sign in, a link is on its way. It works once and expires after a short time.</span>
              </p>
              <p className="flex gap-3 px-1 text-[12.5px] leading-relaxed text-muted">
                <MonitorSmartphone size={16} aria-hidden className="mt-0.5 shrink-0" />
                <span>{SAME_BROWSER}</span>
              </p>
            </div>
          ) : (
            <form method="post" action="/auth/signin" className="space-y-3">
              <input type="hidden" name="next" value={params.get("next") ?? "/account"} />
              <label className="block text-[13px] font-medium text-ink" htmlFor="email">Work email</label>
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                maxLength={254}
                placeholder="you@company.com"
                aria-describedby="signin-hint"
                className="h-11 w-full rounded-[12px] border border-hairline-strong bg-panel px-3.5 text-[15px] text-ink shadow-[var(--shadow-1)] placeholder:text-faint"
              />
              {error && <p role="alert" className="text-[13px] text-danger">{MESSAGES[error] ?? "Sign-in failed. Try again."}</p>}
              <button
                type="submit"
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink px-5 text-[14px] font-medium text-bg shadow-[var(--shadow-1)] transition-[filter,transform] hover:brightness-125 active:scale-[0.99]"
              >
                <Mail size={16} aria-hidden /> Email me a sign-in link
              </button>
              <p id="signin-hint" className="flex gap-2 pt-1 text-[12.5px] leading-relaxed text-muted">
                <MonitorSmartphone size={15} aria-hidden className="mt-0.5 shrink-0" />
                <span>{SAME_BROWSER}</span>
              </p>
            </form>
          )}
        </div>

        <ul className="mt-6 grid gap-2 border-t border-hairline pt-5 text-[12.5px] text-body sm:grid-cols-2">
          <li className="flex gap-2"><Eye size={15} aria-hidden className="mt-0.5 shrink-0 text-muted" /> Browsing needs no account.</li>
          <li className="flex gap-2"><PenLine size={15} aria-hidden className="mt-0.5 shrink-0 text-muted" /> Changes need a role, checked by the server.</li>
        </ul>
      </section>
      <p className="mt-5 text-center text-[13px] text-muted">
        <Link href="/" className="rounded font-medium text-accent hover:underline">Continue without signing in</Link>
      </p>
    </PageContainer>
  );
}
