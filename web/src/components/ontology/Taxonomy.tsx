"use client";

import { ArrowRight, GitFork, Layers, Link2, Repeat } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";

import { useGraph, useOntology, useRelationshipTypes, useSource } from "@/lib/api/hooks";
import type { OntologyClass, OntologyOut, OntologyProperty } from "@/lib/api/types";

import { ClassBadge } from "../explorer/ClassBadge";
import { CodeBlock, SubHeading } from "../governance/ui";
import { Evidence, Term, useMotionPresets } from "../ui/canvas";
import { cx } from "../ui/cx";
import { Chip, LoadingBlock, Mono } from "../ui/primitives";
import { ErrorState, ProvenanceBar } from "../ui/states";

import { Chapter, TryIt } from "./Chapter";
import { attributesFor, classTree, isAbstract, propertiesFor, turtleBlock, type ClassNode } from "./lab";

function ClassMark({ cls, size = 26 }: { cls: OntologyClass; size?: number }) {
  if (!isAbstract(cls)) return <ClassBadge cls={cls.name} size={size} />;
  return (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-[8px] border-[1.5px] border-dashed border-hairline-strong text-muted" style={{ width: size, height: size }}>
      <Layers size={Math.round(size * 0.5)} />
    </span>
  );
}

function TreeItem({ node, selected, onSelect }: { node: ClassNode; selected: string; onSelect: (n: string) => void }) {
  const { cls } = node;
  const on = cls.name === selected;
  const abstract = isAbstract(cls);
  return (
    <li className="min-w-0">
      <button
        type="button"
        aria-pressed={on}
        onClick={() => onSelect(cls.name)}
        className={cx(
          "flex w-full min-w-0 items-center gap-2.5 rounded-[12px] px-2 py-1.5 text-left transition-colors",
          on ? "bg-accent-soft" : "hover:bg-recessed",
        )}
      >
        <ClassMark cls={cls} />
        <span className="min-w-0 flex-1">
          <span className={cx("block truncate text-[13.5px] font-medium", on ? "text-ink" : "text-body")}>{cls.label}</span>
          <span className="block text-[11.5px] text-muted">
            {abstract ? `abstract · ${cls.total_instances} through subclasses` : `${cls.direct_instances} record${cls.direct_instances === 1 ? "" : "s"}`}
          </span>
        </span>
      </button>
      {node.children.length > 0 && (
        <ul className="ml-[19px] mt-0.5 space-y-0.5 border-l-[1.5px] border-hairline pl-2.5">
          {node.children.map((c) => <TreeItem key={c.cls.name} node={c} selected={selected} onSelect={onSelect} />)}
        </ul>
      )}
    </li>
  );
}

function ClassDetail({ onto, cls, ttl, instances }: { onto: OntologyOut; cls: OntologyClass; ttl?: string; instances?: { id: string; label: string; entity_id: string; class_name: string }[] }) {
  const { fade, reduce } = useMotionPresets();
  const attrs = attributesFor(cls, onto.datatype_properties ?? []);
  const members = (instances ?? []).filter((n) => n.class_name === cls.name || cls.descendants.includes(n.class_name));
  const labels = new Map(onto.classes.map((c) => [c.name, c.label]));
  const name = (n: string) => labels.get(n) ?? n;
  const props = propertiesFor(cls, onto.properties);
  const abstract = isAbstract(cls);
  const chain = [...cls.ancestors].reverse();
  return (
    <motion.div key={cls.name} initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={fade} className="min-w-0 space-y-4 rounded-[16px] bg-recessed p-4">
      <div className="flex items-start gap-3">
        <ClassMark cls={cls} size={40} />
        <div className="min-w-0">
          <p className="font-display text-[18px] font-semibold leading-tight text-ink">{cls.label}</p>
          <p className="mt-0.5 text-[13px] text-muted">{cls.comment ?? (abstract ? "A grouping with no records of its own." : `One row of ${cls.source_table} is one ${cls.label}.`)}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-[12.5px]" aria-label="Inheritance chain">
        {chain.map((a) => (
          <span key={a} className="inline-flex items-center gap-1.5">
            <span className="rounded-full bg-panel px-2 py-0.5 text-body shadow-[var(--shadow-1)]">{name(a)}</span>
            <ArrowRight size={12} aria-hidden className="text-faint" />
          </span>
        ))}
        <span className="rounded-full bg-accent-soft px-2 py-0.5 font-medium text-accent">{cls.label}</span>
        {cls.children.length > 0 && (
          <span className="inline-flex items-center gap-1.5 text-muted">
            <ArrowRight size={12} aria-hidden className="text-faint" /> {cls.children.map(name).join(", ")}
          </span>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-3 text-[13px]">
        <div className="rounded-[12px] bg-panel p-3">
          <dt className="text-[12px] text-muted">Records of exactly this class</dt>
          <dd className="tnum mt-0.5 font-display text-[22px] font-semibold text-ink">{cls.direct_instances}</dd>
          <dd className="mt-0.5 break-all font-mono text-[11px] text-muted">{cls.source_table ?? "no source table"}</dd>
        </div>
        <div className="rounded-[12px] bg-panel p-3">
          <dt className="text-[12px] text-muted">Including every subclass</dt>
          <dd className="tnum mt-0.5 font-display text-[22px] font-semibold text-ink">{cls.total_instances}</dd>
          <dd className="mt-0.5 text-[11.5px] text-muted">{cls.descendants.length ? `via ${cls.descendants.map(name).join(", ")}` : "no subclasses"}</dd>
        </div>
      </dl>

      <div>
        <SubHeading>Instances: the real records of this class</SubHeading>
        {instances === undefined ? (
          <p className="mt-1.5 text-[13px] text-muted">Reading the records…</p>
        ) : members.length === 0 ? (
          <p className="mt-1.5 text-[13px] text-muted">No records. {abstract ? "An abstract class's instances are its subclasses' instances." : ""}</p>
        ) : (
          <>
            <ul aria-label={`Instances of ${cls.label}`} className="mt-2 flex flex-wrap gap-1.5">
              {members.slice(0, 8).map((n) => (
                <li key={n.id} className="rounded-full bg-panel px-2.5 py-0.5 text-[12.5px] text-body shadow-[var(--shadow-1)]">
                  {n.label} <span className="font-mono text-[11px] text-muted">{n.entity_id}</span>
                  {n.class_name !== cls.name && <span className="text-[11px] text-muted"> · {name(n.class_name)}</span>}
                </li>
              ))}
              {members.length > 8 && <li className="px-1 text-[12.5px] text-muted">and {members.length - 8} more</li>}
            </ul>
            <p className="mt-1.5 text-[12px] text-muted">The class is the definition; each chip is one instance (an individual) read live from Snowflake.</p>
          </>
        )}
      </div>

      <div>
        <SubHeading>Attributes (datatype properties)</SubHeading>
        {attrs.length === 0 ? (
          <p className="mt-1.5 text-[13px] text-muted">None are declared on this class or above it.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {attrs.map((a) => (
              <li key={a.attr.name} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
                <span className="text-body">
                  <span className="font-medium text-ink">{a.attr.label}</span> holds a value of type <Mono>{a.attr.range ?? "?"}</Mono>
                </span>
                {a.inherited ? <Chip>inherited from {name(a.declaredOn)}</Chip> : <Chip tone="accent">declared here</Chip>}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <SubHeading>Relationships this class can take part in</SubHeading>
        {props.length === 0 ? (
          <p className="mt-1.5 text-[13px] text-muted">None are declared on this class or above it.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {props.map((p) => (
              <li key={`${p.property.name}-${p.direction}`} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
                <span className="text-body">
                  {p.direction === "out" ? (
                    <>
                      {cls.label} <span className="font-medium text-ink">{p.property.label}</span> {name(p.property.range ?? "?")}
                    </>
                  ) : (
                    <>
                      {name(p.property.domain ?? "?")} <span className="font-medium text-ink">{p.property.label}</span> {cls.label}
                    </>
                  )}
                </span>
                {p.inherited ? <Chip>inherited from {name(p.declaredOn)}</Chip> : <Chip tone="accent">declared here</Chip>}
              </li>
            ))}
          </ul>
        )}
      </div>

      <Evidence title="The OWL declaration" summary={`rev:${cls.name} in ontology/revora.ttl`}>
        <CodeBlock label={`Turtle for rev:${cls.name}`}>{turtleBlock(ttl, `rev:${cls.name}`) ?? "Loading the ontology source…"}</CodeBlock>
        <p className="mt-2 text-[12px] text-muted">
          IRI <Mono>{cls.iri}</Mono>. Record counts are read live; {abstract ? "an abstract class's members are exactly its subclasses' members (rule cax-sco)." : `direct records come from ${cls.source_table}.`}
        </p>
      </Evidence>
    </motion.div>
  );
}

export function ClassesChapter() {
  const q = useOntology();
  const ttl = useSource("turtle").data;
  const graph = useGraph();
  const [selected, setSelected] = useState("Application");
  const onto = q.data;
  const cls = onto?.classes.find((c) => c.name === selected) ?? onto?.classes[0];
  const abstractCount = onto?.classes.filter(isAbstract).length ?? 0;
  return (
    <Chapter
      id="taxonomy"
      number={1}
      title="Classes, taxonomy and inheritance"
      icon={<GitFork size={15} />}
      guided={
        <>
          A <Term id="class">class</Term> is a kind of thing. Classes form a family tree, a taxonomy: an Application is a kind of Technology Asset, which is
          a kind of Business Entity. Some classes only organise others and have no records of their own: these are{" "}
          <Term id="abstract-class">abstract classes</Term>. Through <Term id="inheritance">inheritance</Term>, whatever is true of a general class is true
          of every class below it. Pick a class to see where it sits and what it inherits.
        </>
      }
      expert={
        <>
          {onto ? `${onto.classes.length} owl:Class declarations, ${abstractCount} without a source table (abstract by convention), ` : ""}
          rooted at <Mono>rev:BusinessEntity</Mono>. Ancestors are the transitive closure of asserted <Mono>rdfs:subClassOf</Mono>; instance counts are read live
          per source table. Properties apply through their <Mono>rdfs:domain</Mono>/<Mono>rdfs:range</Mono> on the class or any ancestor.
        </>
      }
    >
      <TryIt>Pick a class</TryIt>
      <div aria-live="polite">
        {q.isLoading && <LoadingBlock label="Reading the ontology" rows={4} />}
        {q.error && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
        {onto && cls && (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
            <div className="min-w-0">
              <ul aria-label="Class hierarchy" className="space-y-0.5">
                {classTree(onto.classes, onto.roots).map((n) => <TreeItem key={n.cls.name} node={n} selected={cls.name} onSelect={setSelected} />)}
              </ul>
              <p className="mt-3 flex items-center gap-2 px-2 text-[12px] text-muted">
                <span aria-hidden className="inline-block size-3.5 rounded-[4px] border-[1.5px] border-dashed border-hairline-strong" /> dashed = abstract class
              </p>
            </div>
            <ClassDetail onto={onto} cls={cls} ttl={ttl} instances={graph.data?.nodes} />
          </div>
        )}
        {onto && <ProvenanceBar provenance={onto.instance_counts_provenance} compact className="mt-3" />}
      </div>
    </Chapter>
  );
}

function PropertyCard({ p, labels, usage, on, onSelect }: {
  p: OntologyProperty;
  labels: Map<string, string>;
  usage?: { count: number; conforming: number };
  on: boolean;
  onSelect: () => void;
}) {
  const name = (n: string | null | undefined) => (n ? labels.get(n) ?? n : "?");
  return (
    <li className="min-w-0">
      <button
        type="button"
        aria-pressed={on}
        onClick={onSelect}
        className={cx("flex h-full w-full min-w-0 flex-col gap-2 rounded-[14px] border p-3 text-left transition-colors", on ? "border-[color:var(--accent-fill)] bg-accent-soft" : "border-hairline bg-recessed hover:border-hairline-strong")}
      >
        <span className="flex min-w-0 items-center gap-1.5 text-[12.5px] text-body">
          <span className="truncate">{name(p.domain)}</span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-panel px-2 py-0.5 font-medium text-ink shadow-[var(--shadow-1)]">
            {p.label} <ArrowRight size={12} aria-hidden />
          </span>
          <span className="truncate">{name(p.range)}</span>
        </span>
        <span className="flex flex-wrap gap-1">
          {p.inverse_of && (
            <Chip>
              <Repeat size={11} aria-hidden /> inverse of {p.inverse_of}
            </Chip>
          )}
          {p.transitive && <Chip tone="accent">transitive</Chip>}
          {usage ? <Chip tone="verified">{usage.count} live link{usage.count === 1 ? "" : "s"}</Chip> : <Chip>not asserted in the data</Chip>}
        </span>
      </button>
    </li>
  );
}

export function PropertiesChapter() {
  const q = useOntology();
  const rel = useRelationshipTypes();
  const ttl = useSource("turtle").data;
  const [selected, setSelected] = useState("affects");
  const onto = q.data;
  const labels = new Map((onto?.classes ?? []).map((c) => [c.name, c.label]));
  const usage = new Map<string, { count: number; conforming: number }>();
  for (const r of rel.data?.relationship_types ?? []) {
    if (!r.property) continue;
    const u = usage.get(r.property) ?? { count: 0, conforming: 0 };
    usage.set(r.property, { count: u.count + r.count, conforming: u.conforming + r.conforming });
  }
  const p = onto?.properties.find((x) => x.name === selected);
  return (
    <Chapter
      id="properties"
      number={2}
      title="Properties and relationships"
      icon={<Link2 size={15} />}
      guided={
        <>
          A property is a typed link between two kinds of thing. Its <Term id="domain-range">domain and range</Term> say what it may start from and point to:
          an incident <em>affects</em> a technology asset, never a department. Some properties come in pairs (<em>owns</em> and <em>owned by</em>), and some
          chain along (<em>depends on</em> is transitive). Each card shows how often the link really occurs in the Snowflake data. Other properties
          hold a plain value instead of a link, such as an incident&apos;s severity: these are attributes.
        </>
      }
      expert={
        <>
          <Mono>owl:ObjectProperty</Mono> declarations with <Mono>rdfs:domain</Mono>, <Mono>rdfs:range</Mono>, <Mono>owl:inverseOf</Mono> and{" "}
          <Mono>owl:TransitiveProperty</Mono>. Live counts come from <Mono>ONTOLOGY.ENTITY_RELATIONSHIPS</Mono> codes mapped through{" "}
          <Mono>rev:relationshipCode</Mono>, with each edge checked against the domain and range. Literal attributes are{" "}
          <Mono>owl:DatatypeProperty</Mono> declarations with an XSD range; the reasoner&apos;s rules use object properties only.
        </>
      }
    >
      <TryIt>Pick a relationship</TryIt>
      <div aria-live="polite" className="space-y-4">
        {q.isLoading && <LoadingBlock label="Reading the properties" rows={3} />}
        {q.error && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
        {onto && (
          <ul className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {onto.properties.map((x) => (
              <PropertyCard key={x.name} p={x} labels={labels} usage={usage.get(x.name)} on={x.name === selected} onSelect={() => setSelected(x.name)} />
            ))}
          </ul>
        )}
        {p && (
          <div className="rounded-[16px] bg-recessed p-4 text-[13.5px] text-body">
            <p>
              <span className="font-medium text-ink">{p.label}</span> links a {labels.get(p.domain ?? "") ?? p.domain} to a {labels.get(p.range ?? "") ?? p.range}.{" "}
              {usage.get(p.name)
                ? `${usage.get(p.name)!.count} links in the data use it, and ${usage.get(p.name)!.conforming} of them connect the right kinds of thing.`
                : p.inverse_of
                  ? `The data never states it directly. It is the inverse of “${p.inverse_of}”, so the reasoner derives it (concept 4).`
                  : "No link in the current data uses it."}
            </p>
            <Evidence className="mt-3" title="The OWL declaration" summary={`rev:${p.name}`}>
              <CodeBlock label={`Turtle for rev:${p.name}`}>{turtleBlock(ttl, `rev:${p.name}`) ?? "Loading the ontology source…"}</CodeBlock>
              {p.relationship_codes.length > 0 && (
                <p className="mt-2 text-[12px] text-muted">
                  Mapped from relationship codes <Mono>{p.relationship_codes.join(", ")}</Mono> in <Mono>REVORA_DB.ONTOLOGY.ENTITY_RELATIONSHIPS</Mono>.
                </p>
              )}
            </Evidence>
          </div>
        )}
        {onto && (onto.datatype_properties ?? []).length > 0 && (
          <div>
            <SubHeading>Attributes: properties that hold a value</SubHeading>
            <ul aria-label="Datatype properties" className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {(onto.datatype_properties ?? []).map((a) => (
                <li key={a.name} className="min-w-0 rounded-[14px] border border-hairline bg-recessed p-3 text-[12.5px] text-body">
                  <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span>{labels.get(a.domain ?? "") ?? a.domain}</span>
                    <span className="rounded-full bg-panel px-2 py-0.5 font-medium text-ink shadow-[var(--shadow-1)]">{a.label}</span>
                    <Mono>{a.range}</Mono>
                  </span>
                  {a.comment && <span className="mt-1.5 block text-[12px] text-muted">{a.comment}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
        {rel.data && <ProvenanceBar provenance={rel.data.provenance} compact />}
      </div>
    </Chapter>
  );
}
