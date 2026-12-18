"use client";

import { Boxes, Database, Network, Telescope } from "lucide-react";
import { useEffect, useState } from "react";

import { useGraph } from "@/lib/api/hooks";

import { cx } from "../ui/cx";
import { NextSteps } from "../ui/canvas";
import { LoadingBlock, PageContainer, PageHeader } from "../ui/primitives";
import { ErrorState } from "../ui/states";

import { EntityPicker, ReasoningChapter, TriplesChapter } from "./Facts";
import { ShaclChapter } from "./ShaclLab";
import { ClassesChapter, PropertiesChapter } from "./Taxonomy";
import { TraversalChapter } from "./Traversal";

const CHAPTERS = [
  { id: "taxonomy", label: "Classes and inheritance" },
  { id: "properties", label: "Properties" },
  { id: "triples", label: "RDF triples" },
  { id: "reasoning", label: "OWL reasoning" },
  { id: "shacl", label: "SHACL" },
  { id: "traversal", label: "Traversal and impact" },
];

/** The lab's table of contents: sticky beside the chapters, the chapter in view highlighted. */
function ConceptNav() {
  const [active, setActive] = useState<string>(CHAPTERS[0].id);
  useEffect(() => {
    const els = CHAPTERS.map((c) => document.getElementById(c.id)).filter((e): e is HTMLElement => Boolean(e));
    if (!els.length || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit) setActive(hit.target.id);
      },
      { rootMargin: "-80px 0px -60% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  });
  return (
    <nav aria-label="Concepts in this lab" className="xl:sticky xl:top-[88px] xl:self-start">
      <p className="mb-2 hidden text-[13px] font-medium text-muted xl:block">Concepts</p>
      <ol className="flex gap-1 overflow-x-auto pb-1 [scrollbar-width:none] xl:flex-col xl:overflow-visible xl:pb-0">
        {CHAPTERS.map((c, i) => {
          const on = active === c.id;
          return (
            <li key={c.id} className="shrink-0">
              <a
                href={`#${c.id}`}
                aria-current={on ? "location" : undefined}
                className={cx(
                  "flex items-center gap-2.5 rounded-[8px] px-2.5 py-1.5 text-[14px] transition-colors duration-150",
                  on ? "bg-hover font-medium text-ink" : "text-muted hover:bg-hover hover:text-ink",
                )}
              >
                <span className={cx("tnum w-4 text-[12.5px]", on ? "text-accent" : "text-faint")}>{i + 1}</span>
                {c.label}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * The Ontology Lab: six concepts, each taught as explanation → live demonstration → evidence,
 * on the synthetic IT-operations data read from Snowflake.
 */
export function OntologyLab() {
  const g = useGraph();
  const [chosen, setChosen] = useState<string | null>(null);
  const apps = (g.data?.nodes ?? []).filter((n) => n.class_name === "Application");
  // Orion Identity (affected by the critical open incident) teaches the most; any application will do.
  const entity = chosen ?? apps.find((n) => n.id === "Application:APP005")?.id ?? apps[0]?.id ?? null;
  return (
    <PageContainer>
      <PageHeader />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-10 xl:grid-cols-[200px_minmax(0,1fr)] xl:gap-14">
        <ConceptNav />
        <div className="min-w-0 space-y-10">
          <div data-tour="lab">
            <ClassesChapter />
          </div>
          <PropertiesChapter />
          {g.error && <ErrorState error={g.error} onRetry={() => void g.refetch()} />}
          {!entity && g.isLoading && <LoadingBlock label="Loading the entities" rows={2} />}
          {entity && (
            <>
              <EntityPicker value={entity} onChange={setChosen} />
              <TriplesChapter entity={entity} />
              <ReasoningChapter entity={entity} />
            </>
          )}
          <ShaclChapter />
          <TraversalChapter />
        </div>
      </div>
      <NextSteps
        className="mt-16"
        steps={[
          { href: "/explorer", label: "Explore the whole graph", description: "Every entity and relationship on one interactive map.", icon: <Network size={15} /> },
          { href: "/intelligence", label: "Investigate an incident", description: "Trace business impact with evidence at every step.", icon: <Telescope size={15} /> },
          { href: "/studio", label: "See the semantic models", description: "How the same data is defined as Apache Ossie metrics.", icon: <Boxes size={15} /> },
          { href: "/bridge", label: "Map classes to Snowflake", description: "Which table and column each class and property comes from.", icon: <Database size={15} /> },
        ]}
      />
    </PageContainer>
  );
}
