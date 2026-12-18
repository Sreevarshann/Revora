"use client";

import { Boxes, Cpu, Database, GitBranch, Globe, KeyRound, Network, Server, Sigma } from "lucide-react";
import { motion } from "motion/react";
import { useState, type ReactNode } from "react";

import { ByMode, Segmented, Tile, useMotionPresets } from "../ui/canvas";
import { cx } from "../ui/cx";
import { useExperience } from "@/lib/experience";
import { Mono } from "../ui/primitives";

/**
 * Where each part of Revora runs. Facts only: every component, file and statement named here
 * exists in the repository (README "Architecture"). Nothing ontological runs inside Snowflake,
 * and Snowflake's Business Ontology is not used.
 */

type Kind = "visualization" | "processing" | "storage" | "semantic" | "source";
type NodeId = "browser" | "api" | "ontology" | "ossie" | "core" | "semview" | "supabase" | "github";
type FlowId = "metric" | "reasoning" | "shacl" | "proposal";

const KIND_LABEL: Record<Kind, string> = {
  visualization: "Visualization",
  processing: "Processing",
  storage: "Data storage",
  semantic: "Semantic execution",
  source: "Source control",
};

interface ArchNode {
  title: string;
  where: string;
  kind: Kind;
  icon: ReactNode;
  does: string;
  doesNot?: string;
  files: string[];
}

const NODES: Record<NodeId, ArchNode> = {
  browser: {
    title: "Browser · Next.js 16",
    where: "Your Mac, localhost:3000",
    kind: "visualization",
    icon: <Globe size={15} />,
    does: "Renders every page and diagram. Proxies only allow-listed /api/revora/* paths to FastAPI and keeps the Supabase session in httpOnly cookies, so page scripts never hold a token.",
    files: ["web/src/app", "web/src/app/api/revora/[...path]/route.ts", "web/src/proxy.ts"],
  },
  api: {
    title: "FastAPI REST API",
    where: "Python, localhost:8000",
    kind: "processing",
    icon: <Server size={15} />,
    does: "Verifies Supabase JWTs (ES256, JWKS), takes roles only from the server-controlled revora_roles claim, rate-limits, and runs fixed, parameterless read-only queries. There is no endpoint that runs arbitrary SQL.",
    files: ["backend/src/revora_api/api", "backend/src/revora_api/auth", "backend/src/revora_api/data/snowflake.py"],
  },
  ontology: {
    title: "Ontology engine",
    where: "Inside the FastAPI process",
    kind: "processing",
    icon: <Network size={15} />,
    does: "Builds the RDF graph with rdflib from Snowflake rows, runs the bounded OWL 2 RL reasoner with a proof for every inferred fact, validates with pySHACL, checks the R2RML mapping and traverses impact paths.",
    doesNot: "Not OWL 2 DL, and not run in Snowflake.",
    files: ["ontology/revora.ttl", "ontology/shapes.ttl", "ontology/mappings.r2rml.ttl", "backend/src/revora_api/domain"],
  },
  ossie: {
    title: "Apache Ossie engine",
    where: "Inside the FastAPI process",
    kind: "processing",
    icon: <Boxes size={15} />,
    does: "Validates models against the official Ossie 0.1.1 JSON Schema plus Revora's checks, compares versions (drift and breaking changes), and stores proposals. Imports into Snowflake happen only through reviewed Snowsight batches.",
    files: ["semantic/*.ossie.yaml", "vendor/ossie-0.1.1", "backend/src/revora_api/ossie"],
  },
  core: {
    title: "Snowflake source data",
    where: "REVORA_DB: CORE, ONTOLOGY, GOVERNANCE",
    kind: "storage",
    icon: <Database size={15} />,
    does: "Holds the synthetic source tables, the relationship view, the model registry and the round-trip test log. Read through the REVORA_API_DEV_SVC key-pair identity with the read-only REVORA_API_READER role on an X-Small warehouse.",
    files: ["backend/src/revora_api/contracts.py", "snowflake/admin/010_revora_api_readonly_service_user.sql"],
  },
  semview: {
    title: "Snowflake Semantic View",
    where: "REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2",
    kind: "semantic",
    icon: <Sigma size={15} />,
    does: "Computes the eight governed metrics natively with SELECT … FROM SEMANTIC_VIEW(… METRICS …). Created from the Ossie model, so the definition lives in one place.",
    doesNot: "Snowflake's Business Ontology (preview) is not enabled or used.",
    files: ["semantic/service_health_v2.ossie.yaml", "snowflake/captures/003/service_health_v2_export.yaml"],
  },
  supabase: {
    title: "Supabase",
    where: "Auth and Postgres",
    kind: "storage",
    icon: <KeyRound size={15} />,
    does: "Email sign-in and ES256-signed tokens whose role claim comes from public.user_roles. Postgres stores proposals, reviews and preferences under row-level security on every table.",
    files: ["supabase/migrations/0001_revora_core.sql", "backend/src/revora_api/ossie/proposals_supabase.py"],
  },
  github: {
    title: "GitHub and CI",
    where: "github.com/Sreevarshann/Revora",
    kind: "source",
    icon: <GitBranch size={15} />,
    does: "Source of truth for the ontology, shapes, mappings and Ossie models. Every change lands through a pull request that must pass the backend, web, secrets and e2e checks.",
    files: [".github/workflows", "Makefile"],
  },
};

interface Flow {
  label: string;
  nodes: NodeId[];
  steps: string[];
}

const FLOWS: Record<FlowId, Flow> = {
  metric: {
    label: "Governed metric",
    nodes: ["browser", "api", "semview", "core"],
    steps: [
      "The browser asks for the native metrics through the Next.js proxy.",
      "FastAPI runs a fixed SEMANTIC_VIEW(… METRICS …) query on SERVICE_HEALTH_V2.",
      "It also runs the independent CORE SQL on CORE.INCIDENTS.",
      "It compares the eight values and returns both, with both Snowflake query IDs.",
    ],
  },
  reasoning: {
    label: "OWL reasoning",
    nodes: ["core", "api", "ontology", "github", "browser"],
    steps: [
      "FastAPI reads the entity tables and the relationship view with bounded, fixed queries.",
      "The ontology engine builds the RDF graph, using revora.ttl from Git as the schema.",
      "The OWL 2 RL rules run in Python and record a proof for each inferred fact.",
      "The browser shows asserted and inferred facts side by side.",
    ],
  },
  shacl: {
    label: "SHACL experiment",
    nodes: ["browser", "api", "ontology", "github"],
    steps: [
      "You choose a scenario; the browser posts only its name.",
      "The ontology engine copies the live graph in memory and breaks one rule in the copy.",
      "pySHACL validates the copy against shapes.ttl from Git and reports the violation.",
      "Nothing is written anywhere: Snowflake is never changed.",
    ],
  },
  proposal: {
    label: "Save a proposal",
    nodes: ["browser", "api", "ossie", "supabase"],
    steps: [
      "Signed in, the browser sends the edited YAML; the proxy forwards the session token.",
      "FastAPI verifies the token and the editor or administrator role from its claim.",
      "The Ossie engine validates the YAML against the 0.1.1 schema and Revora's checks.",
      "The proposal is stored in Supabase with your token, under row-level security. Snowflake is untouched.",
    ],
  },
};

const ROWS: { label: string; nodes: NodeId[] }[] = [
  { label: "Your browser", nodes: ["browser"] },
  { label: "Revora backend", nodes: ["api", "ontology", "ossie"] },
  { label: "Services", nodes: ["core", "semview", "supabase", "github"] },
];

export function ArchitectureTile({ className, headless }: { className?: string; headless?: boolean }) {
  const { guided } = useExperience();
  const [flow, setFlow] = useState<FlowId>("metric");
  const [selected, setSelected] = useState<NodeId>("semview");
  const { reduce } = useMotionPresets();
  const active = FLOWS[flow];
  const node = NODES[selected];

  return (
    <Tile
      eyebrow={headless ? undefined : "Architecture"}
      title={headless ? undefined : <ByMode guided="Where each part of Revora runs" expert="Components, boundaries and data flows" />}
      icon={headless ? undefined : <Cpu size={15} />}
      className={className}
      bodyClassName={headless ? "pt-6" : undefined}
    >
      <p className={cx("max-w-3xl text-[14.5px] leading-relaxed text-body", headless && guided && "hidden")}>
        <ByMode
          guided={<>Snowflake stores the data and computes the governed metrics. The ontology, reasoning and validation run in Revora&apos;s own Python backend. Supabase handles sign-in and saved work. Pick a flow to see which parts take part, and a part to see what it does.</>}
          expert={<>Storage, processing and semantic execution are separate. RDF, OWL 2 RL and SHACL run in the FastAPI process (rdflib, pySHACL); native metrics run in a Snowflake Semantic View; persistence is Supabase Postgres under RLS.</>}
        />
      </p>

      <Segmented
        label="Data flow"
        size="sm"
        className="mt-3 flex-wrap"
        value={flow}
        onChange={setFlow}
        options={(Object.keys(FLOWS) as FlowId[]).map((id) => ({ value: id, label: FLOWS[id].label }))}
      />

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-3" role="group" aria-label="Revora components">
          {ROWS.map((row) => (
            <div key={row.label}>
              <p className="mb-1.5 text-[13px] font-medium text-muted">{row.label}</p>
              <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(136px,100%),1fr))] gap-2">
                {row.nodes.map((id) => {
                  const n = NODES[id];
                  const inFlow = active.nodes.includes(id);
                  const order = active.nodes.indexOf(id);
                  return (
                    <li key={id}>
                      <button
                        type="button"
                        aria-pressed={selected === id}
                        onClick={() => setSelected(id)}
                        className={cx(
                          "relative flex h-full w-full min-w-0 items-start gap-2 rounded-[14px] border p-2.5 text-left transition-colors",
                          selected === id
                            ? "border-[color:var(--accent-fill)] bg-accent-soft"
                            : inFlow
                              ? "border-hairline-strong bg-panel shadow-[var(--shadow-1)] hover:border-[color:var(--accent-fill)]"
                              : "border-dashed border-hairline bg-recessed hover:border-hairline-strong",
                        )}
                      >
                        {inFlow && !reduce && (
                          <motion.span
                            key={`${flow}-${id}`}
                            aria-hidden
                            className="absolute inset-x-3 top-0 h-[2px] rounded-full bg-accent-fill"
                            initial={{ scaleX: 0 }}
                            animate={{ scaleX: 1 }}
                            transition={{ delay: order * 0.12, duration: 0.35 }}
                            style={{ originX: 0 }}
                          />
                        )}
                        <span aria-hidden className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-[8px] bg-recessed text-ink">{n.icon}</span>
                        <span className="min-w-0">
                          <span className="block text-[14px] font-medium leading-snug text-ink">{n.title}</span>
                          <span className="block text-[12.5px] text-muted">{KIND_LABEL[n.kind]}</span>
                          <span className="sr-only">{inFlow ? `, step ${order + 1} of the ${active.label} flow` : ", not in this flow"}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>

        <div className="space-y-3">
          <section aria-label={`${active.label} flow`} className="rounded-[16px] bg-recessed p-3.5">
            <p className="text-[13px] font-medium text-muted">{active.label}: step by step</p>
            <ol className="mt-2 space-y-1.5">
              {active.steps.map((s, i) => (
                <li key={s} className="flex gap-2 text-[14px] leading-snug text-body">
                  <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full bg-panel font-mono text-[12px] text-ink">{i + 1}</span>
                  <span>{s}</span>
                </li>
              ))}
            </ol>
          </section>
          <section aria-live="polite" aria-label={`About ${node.title}`} className="rounded-[16px] border border-hairline p-3.5">
            <p className="text-[13px] font-medium text-muted">{KIND_LABEL[node.kind]} · {node.where}</p>
            <h3 className="mt-0.5 font-display text-[15px] font-semibold text-ink">{node.title}</h3>
            <p className="mt-1.5 text-[14px] leading-relaxed text-body">{node.does}</p>
            {node.doesNot && <p className="mt-1.5 text-[13.5px] text-muted">{node.doesNot}</p>}
            <ExpertFiles files={node.files} />
          </section>
        </div>
      </div>
    </Tile>
  );
}

function ExpertFiles({ files }: { files: string[] }) {
  return (
    <ByMode
      guided={null}
      expert={
        <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Source files">
          {files.map((f) => (
            <li key={f}><Mono>{f}</Mono></li>
          ))}
        </ul>
      }
    />
  );
}
