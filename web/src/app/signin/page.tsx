import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { SignIn } from "@/components/auth/SignIn";
import { authConfig } from "@/lib/auth/config";

export const metadata: Metadata = { title: "Sign in" };

async function SignInGate() {
  await connection();
  return <SignIn configured={authConfig() !== null} />;
}

export default function Page() {
  return (
    <Suspense>
      <SignInGate />
    </Suspense>
  );
}
