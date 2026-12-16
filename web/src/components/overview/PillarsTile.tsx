"use client";

import { ArrowRight, Boxes, Database, Network } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import type { ReactNode } from "react";

import { useIncidentSummary, useModelLibrary, useNativeSummary, useOntology, useRoundTrip } from "@/lib/api/hooks";

import { ByMode, Term, useMotionPresets } from "../ui/canvas";
import { Skeleton } from "../ui/primitives";
import { agreement } from "./TrustTile";

function Fact({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11.5px] text-muted">{label}</dt>
      <dd className="tnum mt-0.5 font-display text-[19px] font-semibold leading-none text-ink">{value ?? <Skeleton className="inline-block h-4 w-8 align-middle" />}</dd>
    </div>
  );
}

function Pillar({ index, href, icon, name, what, facts, cta }: {
  index: number;
  href: string;
  icon: ReactNode;
  name: ReactNode;
  what: ReactNode;
  facts: ReactNode;
  cta: string;
}) {
  const { reduce } = useMotionPresets();
  return (
    <motion.li
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduce ? { duration: 0 } : { duration: 0.45, delay: 0.1 + index * 0.14, ease: [0.16, 1, 0.3, 1] }}
      className="relative min-w-0"
    >
      <Link
        href={href}
        className="group flex h-full flex-col gap-3 rounded-[16px] border border-hairline bg-panel p-4 shadow-[var(--shadow-1)] transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-px hover:border-hairline-strong hover:shadow-[var(--shadow-2)]"
      >
        <span className="flex items-center gap-2.5">
          <span aria-hidden className="rv-grad-bg grid size-9 shrink-0 place-items-center rounded-[11px] text-on-accent">
            {icon}
          </span>
          <span className="min-w-0">
            <span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Step {index + 1}</span>
            <span className="block font-display text-[16px] font-semibold leading-tight text-ink">{name}</span>
          </span>
        </span>
        <span className="text-[13px] leading-relaxed text-body">{what}</span>
        <dl className="mt-auto grid grid-cols-2 gap-3 rounded-[12px] bg-recessed p-3">{facts}</dl>
        <span className="inline-flex items-center gap-1 text-[12.5px] font-medium text-accent">
          {cta} <ArrowRight size={13} aria-hidden className="transition-transform duration-200 group-hover:translate-x-0.5" />
        </span>
      </Link>
    </motion.li>
  );
}

/**
 * What Revora demonstrates: three technologies in sequence, each with live figures. The
 * connecting line shows the direction meaning flows, from the ontology to the metric
 * definitions to Snowflake.
 */
export function PillarsTile() {
  const onto = useOntology().data;
  const lib = useModelLibrary().data;
  const rt = useRoundTrip().data;
  const sum = useIncidentSummary();
  const live = Boolean(sum.data && sum.data.computation !== "fixture" && sum.data.provenance.source === "snowflake");
  const native = useNativeSummary(live).data;
  const agree = native ? agreement(native) : null;
  const rtPass = rt ? rt.tests.filter((t) => t.status === "PASS").length : undefined;
  const { reduce } = useMotionPresets();
  return (
    <section aria-labelledby="pillars-h" className="relative overflow-hidden rounded-[20px] border border-hairline bg-panel px-5 py-6 shadow-[var(--shadow-2)] sm:px-7">
      <span aria-hidden className="rv-grad-bg absolute inset-x-0 top-0 h-[3px]" />
      <div className="max-w-3xl">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">What Revora demonstrates</p>
        <h2 id="pillars-h" className="mt-1 font-display text-[20px] font-semibold tracking-[-0.02em] text-ink">
          <ByMode guided="Three technologies, one shared meaning" expert="Ontology → Apache Ossie → Snowflake Semantic Views" />
        </h2>
        <p className="mt-1 text-[13.5px] leading-relaxed text-body">
          An <Term id="ontology">ontology</Term> says what the business&rsquo;s data means. <Term id="ossie">Apache Ossie</Term> models define its metrics in an
          open format. <Term id="semantic-view">Snowflake Semantic Views</Term> answer from those definitions. Follow them in order.
        </p>
      </div>
      <ol className="relative mt-5 grid gap-3 lg:grid-cols-3">
        <motion.span
          aria-hidden
          className="rv-grad-bg absolute left-[16%] right-[16%] top-[34px] hidden h-[2px] rounded-full lg:block"
          style={{ originX: 0, opacity: 0.5 }}
          initial={reduce ? false : { scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={reduce ? { duration: 0 } : { duration: 1.1, delay: 0.25, ease: [0.16, 1, 0.3, 1] }}
        />
        <Pillar
          index={0}
          href="/ontology"
          icon={<Network size={17} />}
          name="Enterprise ontology"
          what="Classes, relationships and rules in RDF, OWL and SHACL: departments own applications, applications run on cloud resources, incidents affect them."
          facts={
            <>
              <Fact label="classes" value={onto?.classes.length} />
              <Fact label="schema triples" value={onto?.triple_count} />
            </>
          }
          cta="Open the Ontology Lab"
        />
        <Pillar
          index={1}
          href="/studio"
          icon={<Boxes size={17} />}
          name="Apache Ossie models"
          what="Datasets, dimensions and governed metrics in open YAML, validated against the Ossie schema and exchanged with Snowflake."
          facts={
            <>
              <Fact label="models in the library" value={lib?.models.length} />
              <Fact label="round-trip checks pass" value={rt ? `${rtPass}/${rt.tests.length}` : undefined} />
            </>
          }
          cta="Open Ossie Studio"
        />
        <Pillar
          index={2}
          href="/governance"
          icon={<Database size={17} />}
          name="Snowflake Semantic Views"
          what="Native semantic views answer each governed metric, and Revora checks every answer against the source tables."
          facts={
            <>
              <Fact label="governed metrics" value={sum.data ? Object.keys(sum.data.metrics).length : undefined} />
              <Fact label="agree with CORE" value={agree ? `${agree.agree}/${agree.total}` : live ? undefined : "n/a"} />
            </>
          }
          cta="See the Snowflake evidence"
        />
      </ol>
    </section>
  );
}
