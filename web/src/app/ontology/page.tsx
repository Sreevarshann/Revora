import type { Metadata } from "next";

import { OntologyLab } from "@/components/ontology/OntologyLab";

export const metadata: Metadata = { title: "Ontology Lab" };

export default function Page() {
  return <OntologyLab />;
}
