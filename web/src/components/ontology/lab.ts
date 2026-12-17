/**
 * Pure helpers for the Ontology Lab. Everything here is derived from the live API responses
 * (the ontology, its Turtle source and the SHACL shapes); nothing is hard-coded about the
 * IT-operations scenario except the order chapters are taught in.
 */
import type { OntologyClass, OntologyDatatypeProperty, OntologyProperty } from "@/lib/api/types";

export interface ClassNode {
  cls: OntologyClass;
  depth: number;
  children: ClassNode[];
}

/** The rdfs:subClassOf hierarchy as a tree, children in label order. */
export function classTree(classes: OntologyClass[], roots: string[]): ClassNode[] {
  const byName = new Map(classes.map((c) => [c.name, c]));
  const build = (name: string, depth: number, seen: Set<string>): ClassNode | null => {
    const cls = byName.get(name);
    if (!cls || seen.has(name)) return null;
    const next = new Set(seen).add(name);
    const children = [...cls.children]
      .sort((a, b) => (byName.get(a)?.label ?? a).localeCompare(byName.get(b)?.label ?? b))
      .map((c) => build(c, depth + 1, next))
      .filter((n): n is ClassNode => n !== null);
    return { cls, depth, children };
  };
  return roots.map((r) => build(r, 0, new Set())).filter((n): n is ClassNode => n !== null);
}

export interface ClassAttribute {
  attr: OntologyDatatypeProperty;
  declaredOn: string;
  inherited: boolean;
}

/** Datatype properties (attributes) whose domain is the class or one of its ancestors, own ones first. */
export function attributesFor(cls: OntologyClass, attrs: OntologyDatatypeProperty[]): ClassAttribute[] {
  const lineage = [cls.name, ...cls.ancestors];
  return attrs
    .filter((a) => a.domain && lineage.includes(a.domain))
    .map((a) => ({ attr: a, declaredOn: a.domain!, inherited: a.domain !== cls.name }))
    .sort((a, b) => lineage.indexOf(a.declaredOn) - lineage.indexOf(b.declaredOn) || a.attr.label.localeCompare(b.attr.label));
}

/**
 * Abstract in the modelling sense: a class with subclasses and no mapped source table, so it
 * has no direct instances. OWL itself has no "abstract" keyword.
 */
export function isAbstract(cls: OntologyClass): boolean {
  return !cls.source_table && cls.children.length > 0 && cls.direct_instances === 0;
}

export interface ClassProperty {
  property: OntologyProperty;
  /** "out": the class may be the subject (domain); "in": the object (range). */
  direction: "out" | "in";
  /** The class the domain or range names: the class itself, or the ancestor it is inherited from. */
  declaredOn: string;
  inherited: boolean;
}

/** Properties that apply to a class directly or through inheritance, own ones first. */
export function propertiesFor(cls: OntologyClass, properties: OntologyProperty[]): ClassProperty[] {
  const lineage = [cls.name, ...cls.ancestors];
  const out: ClassProperty[] = [];
  for (const p of properties) {
    for (const [direction, target] of [["out", p.domain], ["in", p.range]] as const) {
      if (target && lineage.includes(target)) out.push({ property: p, direction, declaredOn: target, inherited: target !== cls.name });
    }
  }
  const rank = (x: ClassProperty) => lineage.indexOf(x.declaredOn);
  return out.sort((a, b) => rank(a) - rank(b) || a.direction.localeCompare(b.direction) || a.property.label.localeCompare(b.property.label));
}

/**
 * The Turtle statement whose subject is `subject` (for example `rev:Application` or
 * `rsh:ApplicationOwner`), up to its closing " ." Returns null when it is not in the source.
 */
export function turtleBlock(ttl: string | undefined, subject: string): string | null {
  if (!ttl) return null;
  const escaped = subject.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const start = ttl.search(new RegExp(`^${escaped}\\s+a\\s`, "m"));
  if (start < 0) return null;
  const rest = ttl.slice(start);
  const end = rest.search(/\s\.[ \t]*(?:\n|$)/);
  return (end < 0 ? rest : rest.slice(0, end + 2)).trim();
}

/** `rsh:ApplicationOwner` → the shape's property-shape block and its node shape, when present. */
export function shapeBlocks(shapesTtl: string | undefined, shape: string | null | undefined): string[] {
  if (!shapesTtl || !shape) return [];
  const own = turtleBlock(shapesTtl, shape);
  if (!own) return [];
  const local = shape.replace(/^rsh:/, "");
  const parent = shapesTtl.match(new RegExp(`^(rsh:\\w+) a sh:NodeShape[^.]*?sh:property[^.]*?rsh:${local}\\b`, "ms"));
  const parentBlock = parent ? turtleBlock(shapesTtl, parent[1]) : null;
  return parentBlock ? [parentBlock, own] : [own];
}

/** "Application:APP005" → "APP005". */
export const localId = (id: string) => id.slice(id.indexOf(":") + 1);
