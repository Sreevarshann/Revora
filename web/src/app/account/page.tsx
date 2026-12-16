import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { Account } from "@/components/auth/Account";
import { supabaseServer } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Account" };

/** Protected: signed-out visitors are sent to sign in and brought back here afterwards. */
async function AccountGate({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await connection(); // per request: the configuration and session are read at request time
  const supabase = await supabaseServer();
  if (!supabase) redirect("/signin?error=not_configured");
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/signin?next=/account");
  const { error } = await searchParams;
  return <Account email={data.user.email ?? null} signOutRefused={error === "signout_origin"} />;
}

export default function Page({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return (
    <Suspense>
      <AccountGate searchParams={searchParams} />
    </Suspense>
  );
}
