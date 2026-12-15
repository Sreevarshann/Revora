"use client";

import { AlertTriangle, CloudOff, Database, KeyRound, Lock, ServerCrash, ShieldAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { ApiError } from "@/lib/api/client";
import { useWhoAmI } from "@/lib/api/hooks";
import type { Provenance } from "@/lib/api/types";

import { Chip } from "./primitives";

const HELP: Record<string, { title: string; body: ReactNode; icon: ReactNode }> = {
  DATA_SOURCE_NOT_CONFIGURED: {
    title: "Snowflake isn't configured for this backend",
    body: <>Set the <code className="font-mono">REVORA_SNOWFLAKE_*</code> variables (see <code className="font-mono">backend/.env.example</code>), or start the backend with <code className="font-mono">REVORA_DATA_SOURCE=fixture</code> for labelled local data.</>,
    icon: <KeyRound size={20} />,
  },
  DATA_SOURCE_PERMISSION_DENIED: {
    title: "The Snowflake role can't read a required object",
    body: "Grant the backend's read-only role USAGE and SELECT on the Revora schemas. The backend never escalates privileges itself.",
    icon: <KeyRound size={20} />,
  },
  DATA_SOURCE_UNAVAILABLE: { title: "Snowflake is unavailable", body: "The query failed or the service couldn't be reached. Try again shortly.", icon: <Database size={20} /> },
  DATA_CONTRACT_MISMATCH: { title: "The data doesn't match Revora's contract", body: "A required column wasn't found. Open System → Data contract to see what was expected.", icon: <AlertTriangle size={20} /> },
  BACKEND_UNREACHABLE: { title: "The Revora backend isn't running", body: <>Start it with <code className="font-mono">make backend</code> (or see README → Local development).</>, icon: <ServerCrash size={20} /> },
  UNAUTHENTICATED: {
    title: "You're not signed in",
    body: "This Revora backend requires sign-in. Your session may have expired; sign in again through your organisation's identity provider.",
    icon: <Lock size={20} />,
  },
  BASE_CHANGED: {
    title: "The model changed while you were editing",
    body: "Your proposal was not stored, because it would record a base you never saw. Copy your edit, reload the model, and apply it again.",
    icon: <AlertTriangle size={20} />,
  },
  IDENTITY_PROVIDER_UNAVAILABLE: {
    title: "Sign-in can't be checked right now",
    body: "The backend couldn't reach your organisation's identity provider to verify your session. Your session was not rejected; try again shortly.",
    icon: <CloudOff size={20} />,
  },
  FORBIDDEN: {
    title: "Your role doesn't allow this",
    body: "Ask a Revora administrator for a role that includes this action. Roles are checked by the server, not the page.",
    icon: <ShieldAlert size={20} />,
  },
  PAYLOAD_TOO_LARGE: { title: "That document is too large", body: "Submitted models are limited to 256 KiB each.", icon: <AlertTriangle size={20} /> },
  SHACL_TIMEOUT: { title: "Validation is still running", body: "SHACL validation took longer than its time limit. Try again shortly.", icon: <CloudOff size={20} /> },
  SHACL_LIMIT_EXCEEDED: { title: "Too large to validate here", body: "The graph exceeds the SHACL size limit, so validation was not run.", icon: <AlertTriangle size={20} /> },
  BACKEND_TIMEOUT: { title: "The backend timed out", body: "The request took too long and was abandoned.", icon: <CloudOff size={20} /> },
};

const SIGN_IN_HELP = {
  title: "Sign in to do this",
  body: (
    <>
      Anyone can look around Revora, but some actions, such as comparing, checking or editing models, need an account with the right role.{" "}
      <Link href="/signin" className="font-medium text-accent underline underline-offset-2">Sign in</Link>, then try again. Roles are checked by the server, not the page.
    </>
  ),
  icon: <Lock size={20} />,
};

export function ErrorState({ error, onRetry, compact }: { error: unknown; onRetry?: () => void; compact?: boolean }) {
  const e = error instanceof ApiError ? error : null;
  const who = useWhoAmI();
  // A refused action while signed out is a sign-in prompt, not a role problem.
  const signedOut = e?.code === "FORBIDDEN" && who.data?.method === "anonymous";
  const help = signedOut ? SIGN_IN_HELP : e ? HELP[e.code] : undefined;
  const missing = (e?.details?.missing_settings as string[] | undefined) ?? [];
  return (
    <div role="alert" className={`rounded-[10px] border border-hairline bg-recessed ${compact ? "p-3" : "p-5"}`}>
      <div className="flex items-start gap-3">
        <div className="mt-0.5 text-warning">{help?.icon ?? <AlertTriangle size={20} />}</div>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-medium text-ink">{help?.title ?? e?.message ?? "Something went wrong"}</p>
          <div className="mt-1 text-[13px] text-muted">{help?.body ?? (e ? null : String(error))}</div>
          {typeof e?.details?.required_role === "string" && (
            <p className="mt-1.5 text-[12.5px] text-body">Required role: <span className="font-medium text-ink">{e.details.required_role.replaceAll("_", " ")}</span></p>
          )}
          {missing.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Missing settings">
              {missing.map((m) => <li key={m}><Chip>{m}</Chip></li>)}
            </ul>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-muted">
            {e && <span className="font-mono">{e.code}</span>}
            {e?.requestId && <span className="font-mono">request {e.requestId.slice(0, 12)}</span>}
            {onRetry && (
              <button type="button" onClick={onRetry} className="rounded px-1.5 py-0.5 font-medium text-accent hover:bg-accent-soft">
                Retry
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Shows where data came from. Fixture data is always flagged. */
export function ProvenanceBar({ provenance, className, compact }: { provenance?: Provenance | null; className?: string; compact?: boolean }) {
  if (!provenance) return null;
  const fixture = provenance.source === "fixture";
  return (
    <div className={`flex flex-wrap items-center gap-2 text-[12px] text-muted ${className ?? ""}`}>
      {fixture ? (
        <Chip tone="warning" title="Synthetic local fixture: not read from Snowflake">Fixture data · not Snowflake</Chip>
      ) : (
        <Chip tone="verified">Live · Snowflake</Chip>
      )}
      {compact && provenance.objects.length > 1 ? (
        <span className="cursor-help underline decoration-dotted underline-offset-2" title={provenance.objects.join("\n")}>
          {provenance.objects.length} source objects
        </span>
      ) : (
        <span className="font-mono text-[11.5px]">{provenance.objects.join(" · ")}</span>
      )}
      <span>· {new Date(provenance.generated_at).toLocaleTimeString()}</span>
      {provenance.truncated && <Chip tone="warning">Partial: row bound reached</Chip>}
    </div>
  );
}
