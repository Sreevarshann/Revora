"use client";

import { Bot, Boxes, Network, ShieldCheck, Sigma, Workflow } from "lucide-react";
import type { ReactNode } from "react";

import { useAiStatus, useModelLibrary, useOntology, useShacl } from "@/lib/api/hooks";

import { Evidence, Reveal, Term, Tile } from "../ui/canvas";
import { Clamp, Chip, Skeleton } from "../ui/primitives";
import { ErrorState } from "../ui/states";

import { SubHeading } from "./ui";

function Standard({ icon, name, term, children, index, error }: { icon: ReactNode; name: string; term: ReactNode; children: ReactNode; index: number; error?: unknown }) {
  return (
    <Reveal as="li" index={index} className="min-w-0 rounded-[16px] bg-recessed p-3.5">
      <div className="flex items-center gap-2">
        <span aria-hidden className="grid size-7 place-items-center rounded-[9px] bg-panel text-ink shadow-[var(--shadow-1)]">{icon}</span>
        <p className="min-w-0 font-display text-[15px] font-semibold text-ink">{name}</p>
      </div>
      <p className="mt-2 text-[13.5px] leading-snug text-muted">{term}</p>
      <div className="mt-2 text-[14px] text-body">{error ? <ErrorState error={error} compact /> : children}</div>
    </Reveal>
  );
}

const Count = ({ v }: { v: number | undefined }) => (v === undefined ? <Skeleton className="inline-block h-3 w-6 align-middle" /> : <span className="tnum font-semibold text-ink">{v}</span>);

export function InteroperabilitySection() {
  const onto = useOntology();
  const lib = useModelLibrary();
  const shacl = useShacl();
  const ai = useAiStatus();
  const models = lib.data?.models ?? [];
  const versions = [...new Set(models.map((m) => m.ossie_version).filter((v): v is string => Boolean(v)))];
  const inSnowflake = models.filter((m) => m.origin === "snowflake_registry").length;
  const captured = models.filter((m) => m.origin === "capture").length;
  const metrics = models.filter((m) => m.origin === "git").reduce((n, m) => n + m.models.reduce((k, x) => k + x.metrics, 0), 0);
  return (
    <Tile id="interoperability" className="scroll-mt-24" title="Which open standards does it use?" eyebrow="Interoperability" icon={<Workflow size={15} />}>
      <div className="space-y-5">
        <Clamp className="max-w-3xl text-[15px] leading-relaxed text-body">
          Revora keeps its meaning in open, portable formats rather than in this app, so any tool that speaks the same standards can check or
          reuse it. The counts come from the running backend.
        </Clamp>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Standard index={0} icon={<Network size={15} />} name="RDF / OWL ontology" term={<><Term id="rdf-owl">RDF and OWL</Term> describe the kinds of things and how they relate.</>} error={onto.error}>
            <Count v={onto.data?.classes.length} /> classes, <Count v={onto.data?.properties.length} /> relationships, <Count v={onto.data?.triple_count} /> statements.
          </Standard>
          <Standard index={1} icon={<ShieldCheck size={15} />} name="SHACL shapes" term={<><Term id="shacl">SHACL</Term> rules say what valid data must look like.</>} error={shacl.error}>
            <Count v={shacl.data?.node_shapes} /> rule sets checked against <Count v={shacl.data?.focus_nodes} /> entities
            {shacl.data && <> (<span className="font-mono text-[13px]">{shacl.data.shapes_source}</span>)</>}.
          </Standard>
          <Standard index={2} icon={<Sigma size={15} />} name={`Apache Ossie ${versions.join(", ") || ""}`.trim()} term={<><Term id="ossie">Apache Ossie</Term> is a portable format for metric definitions.</>} error={lib.error}>
            <Count v={lib.data ? models.length : undefined} /> model copies, <Count v={lib.data ? metrics : undefined} /> metrics defined in Git.
          </Standard>
          <Standard index={3} icon={<Boxes size={15} />} name="Snowflake semantic views" term={<><Term id="semantic-view">Semantic views</Term> hold the same definitions inside Snowflake.</>} error={lib.error}>
            {lib.data && lib.data.registry_status === "not_applicable" ? (
              <>Not read on fixture data: Snowflake is not connected.</>
            ) : (
              <><Count v={lib.data ? inSnowflake : undefined} /> models registered in Snowflake, <Count v={lib.data ? captured : undefined} /> exports captured.</>
            )}
          </Standard>
        </ul>

        <section aria-labelledby="ai-h" className="space-y-2.5 rounded-[16px] border border-hairline p-4" aria-live="polite">
          <div className="flex flex-wrap items-center gap-2">
            <Bot size={16} aria-hidden className="text-muted" />
            <SubHeading id="ai-h">AI assistance</SubHeading>
            {ai.data && <Chip tone={ai.data.available ? "accent" : "neutral"}>{ai.data.available ? `Enabled: ${ai.data.provider}` : "Not enabled"}</Chip>}
          </div>
          {ai.isLoading && <Skeleton className="w-2/3" />}
          {ai.error && <ErrorState error={ai.error} compact />}
          {ai.data && (
            <>
              <p className="text-[14.5px] text-ink">{ai.data.reason}</p>
              <p className="text-[13.5px] text-muted">
                Provider: <span className="font-mono">{ai.data.provider}</span> · <span className="tnum">{ai.data.tools}</span> read-only tools defined
              </p>
              {ai.data.policy.length > 0 && (
                <Evidence title="The AI policy the backend enforces">
                  <ul className="list-disc space-y-1 pl-4">{ai.data.policy.map((p) => <li key={p}>{p}</li>)}</ul>
                </Evidence>
              )}
            </>
          )}
        </section>
      </div>
    </Tile>
  );
}
