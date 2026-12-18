"use client";

import { LogIn, UserRound } from "lucide-react";
import Link from "next/link";

import { useWhoAmI } from "@/lib/api/hooks";

/** Sign-in or account entry, from what the backend says about the caller. Local development
 *  (authentication disabled) shows nothing: there is no account to manage. */
export function AccountLink() {
  const { data } = useWhoAmI();
  if (!data || data.method === "development") return null;
  const signedIn = data.method === "oidc";
  return (
    <Link href={signedIn ? "/account" : "/signin"}
      className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-hairline bg-panel px-3 text-[14.5px] font-medium text-ink transition-colors duration-150 hover:border-hairline-strong">
      {signedIn ? <UserRound size={14} aria-hidden /> : <LogIn size={14} aria-hidden />}
      <span className="hidden sm:inline">{signedIn ? "Account" : "Sign in"}</span>
      <span className="sr-only sm:hidden">{signedIn ? "Account" : "Sign in"}</span>
    </Link>
  );
}
