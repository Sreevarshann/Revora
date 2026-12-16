/**
 * Plain-English explanations of every technical idea Revora shows. Guided mode leads with
 * `plain` and an `example` grounded in the synthetic IT-operations data; the deeper
 * `technical` text and the `where` pointer are one click away (and shown first in Expert mode).
 * Nothing here describes a capability the product does not have.
 */
export type TermId =
  | "ontology"
  | "knowledge-graph"
  | "entity"
  | "relationship"
  | "class"
  | "inference"
  | "semantic-view"
  | "governed-metric"
  | "ossie"
  | "shacl"
  | "rdf-owl"
  | "snowflake"
  | "reconciliation"
  | "lineage"
  | "impact"
  | "provenance"
  | "round-trip"
  | "proposal"
  | "data-contract"
  | "abstract-class"
  | "inheritance"
  | "triple"
  | "domain-range";

export interface GlossaryTerm {
  term: string;
  plain: string;
  example?: string;
  technical: string;
  where?: { label: string; href: string };
}

export const GLOSSARY: Record<TermId, GlossaryTerm> = {
  ontology: {
    term: "Ontology",
    plain: "A map that explains how business entities are connected.",
    example: "It says a department owns applications, an application runs on cloud resources, and an incident affects an application.",
    technical:
      "An RDF/OWL model (ontology/revora.ttl) declaring classes such as Department, Application, CloudResource and Incident, their hierarchy, and properties such as ownedBy, runsOn and affects, with domains, ranges and inverses.",
    where: { label: "Explore the map", href: "/explorer" },
  },
  "knowledge-graph": {
    term: "Knowledge graph",
    plain: "The map filled in with real records: every department, application, server and incident, and how they link.",
    example: "Platform Engineering → owns → Orion Identity → runs on → orion-auth-01.",
    technical:
      "Instances read live from Snowflake (CORE tables and ONTOLOGY.ENTITY_RELATIONSHIPS), typed by the ontology classes, with every edge carrying the source row as evidence.",
    where: { label: "Open the graph", href: "/explorer" },
  },
  entity: {
    term: "Entity",
    plain: "One real thing the business cares about, such as a department, an application, a server or an incident.",
    technical: "A node in the knowledge graph, identified as Class:ID (for example Application:APP005) and typed by an ontology class.",
  },
  relationship: {
    term: "Relationship",
    plain: "A fact that links two entities, such as 'this application runs on that server'.",
    technical: "An edge whose label is an ontology property (ownedBy, runsOn, affects …), each with the row it came from as evidence.",
  },
  class: {
    term: "Class",
    plain: "A kind of entity. Every application belongs to the Application class, every incident to Incident.",
    technical: "An owl:Class in the ontology, arranged in a hierarchy (for example Application ⊑ TechnologyAsset ⊑ BusinessEntity).",
    where: { label: "Class hierarchy", href: "/explorer" },
  },
  "abstract-class": {
    term: "Abstract class",
    plain: "A grouping that organises other kinds of thing but has no records of its own.",
    example: "Technology Asset groups applications and cloud resources; nothing in the data is just a ‘technology asset’.",
    technical:
      "An owl:Class with subclasses but no mapped source table, so it has no direct instances; its members are exactly the members of its subclasses (rule cax-sco). OWL has no ‘abstract’ keyword: this is a modelling convention Revora reports from the data.",
    where: { label: "Ontology Lab", href: "/ontology#taxonomy" },
  },
  inheritance: {
    term: "Inheritance",
    plain: "What is true of a general kind is true of every more specific kind under it.",
    example: "Every Business Entity needs a label, so every Application, as a kind of Business Entity, needs one too.",
    technical: "rdfs:subClassOf is transitive: members of a subclass are members of each superclass, so properties and shapes that target a superclass apply to its subclasses.",
    where: { label: "Ontology Lab", href: "/ontology#taxonomy" },
  },
  triple: {
    term: "RDF triple",
    plain: "One fact written as a three-part sentence: subject, predicate, object.",
    example: "Orion Identity — runs on — orion-auth-01.",
    technical: "An RDF statement (s, p, o) where s and p are IRIs and o is an IRI or a literal. A graph is a set of triples; Turtle is one way to write them down.",
    where: { label: "Ontology Lab", href: "/ontology#triples" },
  },
  "domain-range": {
    term: "Domain and range",
    plain: "The kinds of thing a relationship may start from and point to.",
    example: "‘affects’ starts from an operational event and points to a technology asset.",
    technical: "rdfs:domain and rdfs:range on an object property. Under OWL they license inferences (prp-dom, prp-rng); SHACL sh:class constraints check them against the data.",
    where: { label: "Ontology Lab", href: "/ontology#properties" },
  },
  inference: {
    term: "Inferred relationship",
    plain: "A fact Revora works out from the rules of the map rather than reading it directly from the data.",
    example: "The data says 'INC002 affects Orion Identity'; the map says 'affects' has an inverse, so Revora also knows 'Orion Identity is affected by INC002'.",
    technical:
      "Bounded OWL 2 RL forward chaining (cax-sco, prp-dom, prp-rng, prp-inv1/2, prp-trp, with a cax-dw consistency check). Each inferred fact carries its rule and a proof down to asserted facts.",
    where: { label: "Inference evidence", href: "/governance#reasoning" },
  },
  "semantic-view": {
    term: "Semantic View",
    plain: "A governed definition of business data and metrics, so everyone gets consistent answers.",
    example: "‘Unresolved incidents’ is defined once (status not RESOLVED or CLOSED), so every dashboard counts it the same way.",
    technical:
      "A Snowflake SEMANTIC VIEW object (here REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2) declaring tables, relationships, dimensions and metrics; queried natively with SELECT … FROM SEMANTIC_VIEW(… METRICS …).",
    where: { label: "Semantic views", href: "/semantic-views" },
  },
  "governed-metric": {
    term: "Governed metric",
    plain: "A business number with one agreed definition, such as ‘critical incidents still open’.",
    technical: "A metric expression declared in the SERVICE_HEALTH_V2 Ossie model and Snowflake semantic view; Revora reports all eight.",
  },
  ossie: {
    term: "Apache Ossie",
    plain: "A standard format for exchanging semantic models between different systems.",
    example: "The same SERVICE_HEALTH_V2 model is kept in Git as Ossie YAML and can be exported to and read back from Snowflake.",
    technical:
      "Open Semantic Interchange YAML, validated against the pinned Ossie 0.1.1 JSON schema, with datasets, fields, relationships and metrics.",
    where: { label: "Semantic Studio", href: "/studio" },
  },
  shacl: {
    term: "SHACL",
    plain: "Rules that check whether connected data follows expected requirements.",
    example: "Every application must be owned by a department, and every incident must affect at least one technology asset.",
    technical: "W3C Shapes Constraint Language shapes (ontology/shapes.ttl) run against the live graph; violations are reported with the focus node and path.",
    where: { label: "Validation results", href: "/governance#quality" },
  },
  "rdf-owl": {
    term: "RDF and OWL",
    plain: "The open web standards the map is written in, so other tools can read it too.",
    technical: "RDF triples (subject–predicate–object) serialised as Turtle; OWL adds classes, subclassing, domains, ranges and inverse properties.",
  },
  snowflake: {
    term: "Snowflake",
    plain: "The cloud data warehouse where Revora's records live. Revora only reads from it.",
    technical: "Read through a dedicated service user and the read-only role REVORA_API_READER; no write, DDL or arbitrary SQL endpoint exists.",
    where: { label: "Data source", href: "/system" },
  },
  reconciliation: {
    term: "Metric reconciliation",
    plain: "Computing every number twice, in two independent ways, and checking that they agree.",
    example: "Snowflake's semantic view and a direct query on the CORE tables both report 4 open incidents.",
    technical: "Each SERVICE_HEALTH_V2 metric is evaluated natively via SEMANTIC_VIEW() and via CORE SQL; differences are listed per metric with both query IDs.",
    where: { label: "Reconciliation", href: "/governance#reconciliation" },
  },
  lineage: {
    term: "Lineage",
    plain: "Where a definition came from and where it has travelled: Git, Snowflake and back.",
    technical: "Model entries from Git, Snowflake captures and the registry, each validated; round-trips compare what Snowflake exports with the Git source.",
    where: { label: "Model lineage", href: "/governance#lineage" },
  },
  impact: {
    term: "Impact analysis",
    plain: "Following the map outward from an incident to see what else it touches, and why.",
    technical: "Breadth-first traversal (at most 3 hops) over affects, runsOn and ownedBy edges, reporting each path with its evidence rows.",
    where: { label: "Investigate", href: "/intelligence" },
  },
  provenance: {
    term: "Provenance",
    plain: "A label on every answer saying where the data came from and when.",
    technical: "Each API response carries its source (snowflake or fixture), the objects read, the generation time and Snowflake query IDs when returned.",
  },
  "round-trip": {
    term: "Round-trip",
    plain: "Sending a model to Snowflake and reading it back, to prove nothing was lost on the way.",
    technical: "Git Ossie YAML → Snowflake semantic view → Snowflake's Ossie export, compared field by field with the validator's metric-equivalence check.",
    where: { label: "Round-trip lab", href: "/studio/roundtrip" },
  },
  proposal: {
    term: "Model proposal",
    plain: "A suggested change to a business definition, which another person reviews before it counts.",
    technical: "Stored in Supabase Postgres with row-level security; editors propose, reviewers approve or reject, and self-review is refused by the server.",
    where: { label: "Governance", href: "/governance#proposals" },
  },
  "data-contract": {
    term: "Data contract",
    plain: "The list of tables and columns Revora expects, checked before any answer is trusted.",
    technical: "Required objects and columns per table, verified against Snowflake's information schema, plus row-level quality checks (ids present, unique, referential).",
    where: { label: "System", href: "/system" },
  },
};
