"use client";

import { ArrowUpRight, Boxes, CheckCheck, Database, Network, Sigma, type LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import type { ReactNode } from "react";

import { useGraph, useIncidentSummary, useModelLibrary, useNativeSummary, useOntology } from "@/lib/api/hooks";

import { useMotionPresets } from "../ui/canvas";
import { cx } from "../ui/cx";
import { Skeleton } from "../ui/primitives";
import { agreement } from "./TrustTile";

interface Stage {
  href: string;
  icon: LucideIcon;
  name: string;
  tech: string;
  fact: ReactNode;
  factLabel: string;
}

/**
 * Revora's real architecture as the hero image: the five stages a metric passes through, each
 * with a live figure from the API and a link to the view that demonstrates it. Figures that are
 * still loading show a placeholder; a figure that only exists live says so instead of guessing.
 */
export function HeroFlow() {
  const graph = useGraph().data;
  const onto = useOntology().data;
  const lib = useModelLibrary().data;
  const sum = useIncidentSummary();
  const live = Boolean(sum.data && sum.data.computation !== "fixture" && sum.data.provenance.source === "snowflake");
  const nativeQ = useNativeSummary(live);
  const native = nativeQ.data;
  const agree = native ? agreement(native) : null;
  // A live check that failed is reported as failed, never left looking like it is still loading.
  const failed = live && Boolean(nativeQ.error);
  const { reduce } = useMotionPresets();
  const wait = <Skeleton className="inline-block h-5 w-8 align-middle" />;

  const stages: Stage[] = [
    { href: "/bridge", icon: Database, name: "Enterprise data", tech: "Snowflake CORE tables", fact: graph ? graph.nodes.length : wait, factLabel: "entities" },
    { href: "/ontology", icon: Network, name: "Ontology", tech: "RDF · OWL · SHACL · R2RML", fact: onto ? onto.classes.length : wait, factLabel: "classes" },
    { href: "/studio", icon: Boxes, name: "Semantic models", tech: "Apache Ossie 0.1.1", fact: lib ? lib.models.length : wait, factLabel: "models" },
    { href: "/semantic-views", icon: Sigma, name: "Governed metrics", tech: "Snowflake Semantic Views", fact: sum.data ? Object.keys(sum.data.metrics).length : wait, factLabel: "metrics" },
    {
      href: "/governance",
      icon: CheckCheck,
      name: "Verified answers",
      tech: "Reconciled against CORE SQL",
      fact: agree ? `${agree.agree}/${agree.total}` : failed || (sum.data && !live) ? "—" : wait,
      factLabel: agree ? "agree" : failed ? "check failed" : sum.data && !live ? "live only" : "agree",
    },
  ];

  return (
    <div className="rv-hero-surface relative overflow-hidden rounded-[24px] border border-hairline p-3 shadow-[var(--shadow-2)] sm:p-4">
      <ol aria-label="How a metric becomes trusted" className="relative">
        {/* The spine the stages hang from; it draws once, top to bottom. */}
        <motion.span
          aria-hidden
          className="absolute bottom-9 left-[37px] top-9 w-px origin-top bg-hairline-strong sm:left-[41px]"
          initial={reduce ? false : { scaleY: 0 }}
          animate={{ scaleY: 1 }}
          transition={reduce ? { duration: 0 } : { duration: 0.9, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
        />
        {stages.map((s, i) => (
          <motion.li
            key={s.href}
            initial={reduce ? false : { opacity: 0, x: 6 }}
            animate={{ opacity: 1, x: 0 }}
            transition={reduce ? { duration: 0 } : { duration: 0.4, delay: 0.2 + i * 0.09, ease: [0.16, 1, 0.3, 1] }}
            className="relative"
          >
            <Link
              href={s.href}
              className="group flex items-center gap-3.5 rounded-[16px] px-3 py-3 transition-colors duration-150 hover:bg-panel focus-visible:bg-panel sm:gap-4 sm:px-3.5"
            >
              <span
                aria-hidden
                className={cx(
                  "relative z-10 grid size-10 shrink-0 place-items-center rounded-[12px] border transition-colors duration-150 sm:size-11",
                  i === stages.length - 1 ? "border-transparent bg-cta text-on-cta" : "border-hairline bg-panel text-ink group-hover:border-accent-fill group-hover:text-accent",
                )}
              >
                <s.icon size={18} strokeWidth={1.8} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15.5px] font-semibold tracking-[-0.01em] text-ink">{s.name}</span>
                <span className="block truncate text-[13.5px] text-muted">{s.tech}</span>
              </span>
              <span className="shrink-0 text-right">
                <span className="tnum block text-[20px] font-semibold leading-none tracking-[-0.03em] text-ink">{s.fact}</span>
                <span className="mt-1 block text-[12.5px] text-muted">{s.factLabel}</span>
              </span>
              <ArrowUpRight size={15} aria-hidden className="hidden shrink-0 text-faint transition-colors duration-150 group-hover:text-accent sm:block" />
            </Link>
          </motion.li>
        ))}
      </ol>
    </div>
  );
}
