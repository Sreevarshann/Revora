"use client";

import { Boxes, Database, Network, Telescope } from "lucide-react";
import { useState } from "react";

import { useGraph } from "@/lib/api/hooks";

import { GuidedNote, NextSteps } from "../ui/canvas";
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
      <nav aria-label="Concepts in this lab" className="mb-5">
        <ol className="flex flex-wrap gap-1.5">
          {CHAPTERS.map((c, i) => (
            <li key={c.id}>
              <a
                href={`#${c.id}`}
                className="inline-flex items-center gap-2 rounded-full border border-hairline bg-panel py-1 pl-1 pr-3 text-[12.5px] text-body shadow-[var(--shadow-1)] hover:border-hairline-strong hover:text-ink"
              >
                <span className="rv-grad-bg grid size-5 place-items-center rounded-full text-[11px] font-semibold text-on-accent">{i + 1}</span>
                {c.label}
              </a>
            </li>
          ))}
        </ol>
      </nav>
      <GuidedNote className="mb-4" title="New to ontologies?">
        Work through the six concepts in order. Each one explains an idea in a sentence or two, lets you try it on real records, and keeps the technical
        evidence one click away. Switch to Expert mode (top right) to see the full terminology and source files straight away.
      </GuidedNote>
      <div className="space-y-4">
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
      <NextSteps
        className="mt-8"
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
