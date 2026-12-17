/**
 * The product's information architecture: four areas, one per technology it demonstrates,
 * following the journey Discover → Model (ontology) → Define (Apache Ossie) → Govern (Snowflake).
 * Breadcrumbs, the top bar, the area tabs, page headers and the command palette all read this.
 */
export type AreaId = "overview" | "ontology" | "studio" | "snowflake";

export interface PageDef {
  href: string;
  /** Short label for tabs and breadcrumbs. */
  label: string;
  /** Plain-English title used in Guided mode. */
  title: string;
  /** Expert title (falls back to `title`). */
  expertTitle?: string;
  /** What am I looking at? */
  description: string;
  /** Why does it matter? */
  why: string;
}

export interface AreaDef {
  id: AreaId;
  label: string;
  /** The journey stage this area answers. */
  stage: string;
  question: string;
  pages: PageDef[];
}

export const AREAS: AreaDef[] = [
  {
    id: "overview",
    label: "Overview",
    stage: "Discover",
    question: "What does Revora demonstrate?",
    pages: [
      {
        href: "/",
        label: "Overview",
        title: "Enterprise Ontology & Semantic Intelligence",
        expertTitle: "Overview",
        description: "How an enterprise ontology, Apache Ossie semantic models and Snowflake Semantic Views work together, shown live on a synthetic IT-operations dataset.",
        why: "One shared, formally defined meaning for business data is what lets every system, report and analyst give the same answer.",
      },
    ],
  },
  {
    id: "ontology",
    label: "Ontology",
    stage: "Model",
    question: "How is the business modelled?",
    pages: [
      {
        href: "/ontology",
        label: "Ontology Lab",
        title: "Ontology Lab: learn the model by using it",
        expertTitle: "Ontology Lab",
        description: "Classes, inheritance, properties, RDF triples, OWL reasoning, SHACL constraints and traversal, each demonstrated on live Snowflake records.",
        why: "An ontology is what lets data from different systems mean the same thing; here you can see every part of one working.",
      },
      {
        href: "/explorer",
        label: "Relationship map",
        title: "How everything is connected",
        expertTitle: "Ontology explorer",
        description: "Departments, applications, cloud resources and incidents, drawn from live data with every link explained.",
        why: "When something breaks, you need to know who owns it and what depends on it.",
      },
      {
        href: "/intelligence",
        label: "Impact",
        title: "Trace an incident's impact",
        expertTitle: "Intelligence",
        description: "Pick an incident, application or department and follow its consequences across the business, with the evidence for each step.",
        why: "Knowing what an incident reaches tells you who to call and what to fix first.",
      },
    ],
  },
  {
    id: "studio",
    label: "Ossie Studio",
    stage: "Define",
    question: "How are metrics defined and exchanged?",
    pages: [
      {
        href: "/studio",
        label: "Models",
        title: "Shared business definitions",
        expertTitle: "Apache Ossie Studio",
        description: "The semantic models that define every metric once, validated against the Apache Ossie standard.",
        why: "One definition per metric means every system gives the same answer.",
      },
      {
        href: "/studio/compare",
        label: "Compare",
        title: "What changed between two models",
        expertTitle: "Model compare",
        description: "Pick two versions of a model and see which metrics, fields and relationships changed.",
        why: "A changed definition changes every report that uses it; this shows exactly how.",
      },
      {
        href: "/studio/roundtrip",
        label: "Round-trip",
        title: "Does a model survive the journey?",
        expertTitle: "Round-trip lab",
        description: "The Git model, Snowflake's semantic view and Snowflake's export of it, compared side by side.",
        why: "Proves a definition is not lost or altered when it moves between systems.",
      },
      {
        href: "/studio/interop",
        label: "Interoperability",
        title: "Why metrics survive the trip into Snowflake",
        expertTitle: "Metric interoperability",
        description: "The Ossie 0.1.1 metric limitation found in testing, the model-level fix, and the Snowflake execution evidence for the models tested.",
        why: "A definition is only shared if it means the same thing after it moves; this shows where that holds and where it does not.",
      },
    ],
  },
  {
    id: "snowflake",
    label: "Snowflake",
    stage: "Govern",
    question: "Are the numbers governed and correct?",
    pages: [
      {
        href: "/snowflake",
        label: "Journey",
        title: "From source tables to a governed metric",
        expertTitle: "Snowflake semantic journey",
        description: "Follow one governed metric through the source tables, the data contract, the ontology mapping, the Ossie definition, the native Semantic View, reconciliation and query evidence.",
        why: "Each step is a place a number could go wrong; seeing all of them is how you know it did not.",
      },
      {
        href: "/semantic-views",
        label: "Semantic views",
        title: "Definitions inside Snowflake",
        expertTitle: "Semantic views",
        description: "The governed semantic views registered in Snowflake, with their tables, dimensions and metrics.",
        why: "Snowflake answers metric questions from the same governed definition.",
      },
      {
        href: "/bridge",
        label: "Data bridge",
        title: "From business terms to data",
        expertTitle: "Model bridge",
        description: "How each kind of entity maps to Snowflake tables and columns, and which governed metrics use it.",
        why: "Every node on the map is traceable to the exact column it came from.",
      },
      {
        href: "/governance",
        label: "Trust centre",
        title: "Can you trust these numbers?",
        expertTitle: "Verification and governance",
        description: "Metric reconciliation, data-quality checks, rule validation, reasoning and model lineage, plus proposals and reviews.",
        why: "Every answer in Revora carries evidence you can check yourself.",
      },
      {
        href: "/system",
        label: "System",
        title: "Data source and safeguards",
        expertTitle: "System",
        description: "Where data comes from, the expected data contract and the security constraints the backend enforces.",
        why: "Shows exactly what Revora reads, and what it can never do.",
      },
    ],
  },
];

export const ACCOUNT_PAGES: PageDef[] = [
  { href: "/account", label: "Account", title: "Your account", description: "Who you are signed in as, your role and your saved preferences.", why: "Roles decide what you can change; the server checks them on every request." },
  { href: "/signin", label: "Sign in", title: "Sign in to Revora", description: "Use a one-time email link. Reading is open to everyone; proposing and reviewing changes needs a role.", why: "Signing in lets you propose changes and keep your preferences." },
];

export const ALL_PAGES: (PageDef & { area?: AreaDef })[] = [
  ...AREAS.flatMap((a) => a.pages.map((p) => ({ ...p, area: a }))),
  ...ACCOUNT_PAGES,
];

export function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  if (href === "/studio") return pathname === "/studio";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function areaFor(pathname: string): AreaDef | undefined {
  return AREAS.find((a) => a.pages.some((p) => isActive(pathname, p.href)));
}

export function pageFor(pathname: string): (PageDef & { area?: AreaDef }) | undefined {
  // longest matching href wins (so /studio/compare beats /studio)
  return [...ALL_PAGES].sort((a, b) => b.href.length - a.href.length).find((p) => isActive(pathname, p.href));
}
