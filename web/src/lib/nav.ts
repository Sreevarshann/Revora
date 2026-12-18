/**
 * The product's information architecture: the sidebar groups, breadcrumbs, page titles and the
 * command palette all read this. Five groups follow the journey Discover → Model (ontology) →
 * Define (Apache Ossie) → Execute (Snowflake) → Govern. Routes are stable public URLs.
 */
export type AreaId = "overview" | "ontology" | "studio" | "snowflake" | "governance";

export interface PageDef {
  href: string;
  /** Short label for the sidebar and breadcrumbs. */
  label: string;
  /** Page title in Guided mode. */
  title: string;
  /** Expert title (falls back to `title`). */
  expertTitle?: string;
  /** One sentence under the title: what this view is. */
  description: string;
  /** Why it matters; shown on request in "About this view", never by default. */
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
    label: "Workspace",
    stage: "Discover",
    question: "What does Revora demonstrate?",
    pages: [
      {
        href: "/",
        label: "Overview",
        title: "Overview",
        description: "Enterprise data, relationships and governed metrics, working together.",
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
        title: "Ontology Lab",
        description: "Classes, properties, reasoning and validation, on live records.",
        why: "An ontology is what lets data from different systems mean the same thing; each part of one is demonstrated here on live Snowflake records.",
      },
      {
        href: "/explorer",
        label: "Relationships",
        title: "Relationships",
        expertTitle: "Ontology explorer",
        description: "Departments, applications, cloud resources and incidents, and how they connect.",
        why: "When something breaks, you need to know who owns it and what depends on it.",
      },
      {
        href: "/intelligence",
        label: "Impact Analysis",
        title: "Impact Analysis",
        expertTitle: "Impact analysis",
        description: "What happened, what it reaches, and how we know.",
        why: "Knowing what an incident reaches tells you who to call and what to fix first. Every step follows a recorded relationship; nothing is inferred by AI.",
      },
    ],
  },
  {
    id: "studio",
    label: "Semantic Studio",
    stage: "Define",
    question: "How are metrics defined and exchanged?",
    pages: [
      {
        href: "/studio",
        label: "Models",
        title: "Models",
        expertTitle: "Apache Ossie models",
        description: "Governed metrics, defined once in Apache Ossie.",
        why: "One definition per metric means every system gives the same answer.",
      },
      {
        href: "/studio/compare",
        label: "Compare",
        title: "Compare models",
        expertTitle: "Model compare",
        description: "What changed between two versions of a model.",
        why: "A changed definition changes every report that uses it; this shows exactly how.",
      },
      {
        href: "/studio/roundtrip",
        label: "Round-trip",
        title: "Round-trip",
        expertTitle: "Round-trip lab",
        description: "The Git model, its Snowflake semantic view and Snowflake's export, side by side.",
        why: "Proves a definition is not lost or altered when it moves between systems.",
      },
      {
        href: "/studio/interop",
        label: "Interoperability",
        title: "One metric. Every system.",
        expertTitle: "Metric interoperability",
        description: "What survives the trip from Apache Ossie 0.1.1 into Snowflake, for the models tested.",
        why: "A definition is only shared if it means the same thing after it moves; this shows where that holds and where it does not.",
      },
    ],
  },
  {
    id: "snowflake",
    label: "Snowflake",
    stage: "Execute",
    question: "How does data become a governed metric?",
    pages: [
      {
        href: "/snowflake",
        label: "Data Journey",
        title: "Data Journey",
        expertTitle: "Snowflake semantic journey",
        description: "Follow one governed metric from source tables to a verified answer.",
        why: "Each step is a place a number could go wrong; seeing all of them is how you know it did not.",
      },
      {
        href: "/semantic-views",
        label: "Semantic Views",
        title: "Semantic Views",
        description: "The governed semantic views registered in Snowflake.",
        why: "Snowflake answers metric questions from the same governed definition.",
      },
      {
        href: "/bridge",
        label: "Data Bridge",
        title: "Data Bridge",
        expertTitle: "Model bridge",
        description: "Each kind of entity, the Snowflake columns behind it, and the metrics that use it.",
        why: "Every node on the map is traceable to the exact column it came from.",
      },
    ],
  },
  {
    id: "governance",
    label: "Governance",
    stage: "Govern",
    question: "Are the numbers governed and correct?",
    pages: [
      {
        href: "/governance",
        label: "Trust Centre",
        title: "Trust Centre",
        expertTitle: "Verification and governance",
        description: "Reconciliation, data quality, validation, lineage and proposals.",
        why: "Every answer in Revora carries evidence you can check yourself.",
      },
      {
        href: "/system",
        label: "System",
        title: "System",
        description: "Where data comes from and the safeguards the backend enforces.",
        why: "Shows exactly what Revora reads, and what it can never do.",
      },
    ],
  },
];

export const ACCOUNT_PAGES: PageDef[] = [
  { href: "/account", label: "Account", title: "Account", description: "Your role and your saved preferences.", why: "Roles decide what you can change; the server checks them on every request." },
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
