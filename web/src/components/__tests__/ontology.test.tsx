import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";

import type { OntologyOut } from "@/lib/api/types";
import graph from "@/test/recorded/graph.json";
import impact from "@/test/recorded/impact_inc1002.json";
import inferences from "@/test/recorded/inferences_atlas.json";
import ontology from "@/test/recorded/ontology.json";
import shacl from "@/test/recorded/shacl.json";
import experiment from "@/test/recorded/shacl_experiment_owner.json";
import scenarios from "@/test/recorded/shacl_scenarios.json";
import triples from "@/test/recorded/triples_atlas.json";
import { mockFetch, renderWithQuery, textBody } from "@/test/utils";

import { attributesFor, classTree, isAbstract, propertiesFor, shapeBlocks, turtleBlock } from "../ontology/lab";
import { OntologyLab } from "../ontology/OntologyLab";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/ontology" }));

const ROOT = resolve(__dirname, "../../../..");
const TTL = readFileSync(resolve(ROOT, "ontology/revora.ttl"), "utf8");
const SHAPES = readFileSync(resolve(ROOT, "ontology/shapes.ttl"), "utf8");
const onto = ontology as unknown as OntologyOut;
const cls = (n: string) => onto.classes.find((c) => c.name === n)!;

describe("Ontology Lab helpers", () => {
  it("builds the taxonomy from the root and marks abstract classes", () => {
    const [root] = classTree(onto.classes, onto.roots);
    expect(root.cls.name).toBe("BusinessEntity");
    expect(root.children.map((c) => c.cls.name)).toEqual(["OperationalEvent", "OrganizationUnit", "TechnologyAsset"]);
    expect(isAbstract(cls("BusinessEntity"))).toBe(true);
    expect(isAbstract(cls("TechnologyAsset"))).toBe(true);
    expect(isAbstract(cls("Application"))).toBe(false);
  });

  it("lists own properties first and inherited ones with the class they come from", () => {
    const props = propertiesFor(cls("Application"), onto.properties);
    expect(props[0]).toMatchObject({ declaredOn: "Application", inherited: false });
    const owned = props.find((p) => p.property.name === "ownedBy" && p.direction === "out");
    expect(owned).toMatchObject({ declaredOn: "TechnologyAsset", inherited: true });
    expect(props.find((p) => p.property.name === "affects")).toMatchObject({ direction: "in", declaredOn: "TechnologyAsset" });
  });

  it("lists datatype properties with the class they are inherited from", () => {
    const incident = attributesFor(cls("Incident"), onto.datatype_properties ?? []);
    expect(incident.map((a) => [a.attr.name, a.declaredOn, a.inherited])).toEqual([
      ["openedAt", "Incident", false],
      ["severity", "Incident", false],
      ["status", "Incident", false],
      ["entityId", "BusinessEntity", true],
    ]);
    expect(attributesFor(cls("Department"), onto.datatype_properties ?? []).map((a) => a.attr.range)).toEqual(["xsd:string"]);
  });

  it("extracts a Turtle statement and a shape with its node shape", () => {
    const block = turtleBlock(TTL, "rev:Application")!;
    expect(block.startsWith("rev:Application a owl:Class")).toBe(true);
    expect(block.endsWith('"REVORA_DB.CORE.APPLICATIONS" .')).toBe(true);
    expect(turtleBlock(TTL, "rev:Nope")).toBeNull();
    const shapes = shapeBlocks(SHAPES, "rsh:ApplicationOwner");
    expect(shapes).toHaveLength(2);
    expect(shapes[0]).toMatch(/^rsh:ApplicationShape a sh:NodeShape/);
    expect(shapes[1]).toMatch(/sh:minCount 1/);
  });
});

function mockLab() {
  return mockFetch({
    "api/v1/ontology/turtle": textBody(TTL),
    "api/v1/ontology/shapes": textBody(SHAPES),
    "api/v1/ontology/relationships": { relationship_types: [], provenance: shacl.provenance },
    "api/v1/ontology/triples": triples,
    "api/v1/ontology/inferences": inferences,
    "api/v1/ontology/shacl/scenarios": scenarios,
    "api/v1/ontology/shacl/experiment": experiment,
    "api/v1/ontology/shacl": shacl,
    "api/v1/ontology": ontology,
    "api/v1/graph": graph,
    "api/v1/intelligence/incidents": impact,
  });
}

describe("Ontology Lab", () => {
  it("teaches six concepts on the recorded data, each interactive", async () => {
    const { calls } = mockLab();
    const user = userEvent.setup();
    renderWithQuery(<OntologyLab />);

    for (const title of [/Classes, taxonomy and inheritance/, /Properties and relationships/, /RDF triples/, /OWL reasoning/, /SHACL constraints/, /Traversal and business impact/]) {
      expect(await screen.findByRole("heading", { name: title })).toBeInTheDocument();
    }

    // 1 · taxonomy: pick an abstract class, then a concrete one.
    const tree = await screen.findByRole("list", { name: "Class hierarchy" });
    await user.click(within(tree).getByRole("button", { name: /Technology Asset/ }));
    expect(await screen.findByText("Software or infrastructure the enterprise operates.")).toBeInTheDocument();
    await user.click(within(tree).getByRole("button", { name: /^Department/ }));
    expect(await screen.findByText(/REVORA_DB\.CORE\.DEPARTMENTS is one Department/)).toBeInTheDocument();

    // 3 · triples of the default entity (the first application in the data).
    const table = await screen.findByRole("table", { name: /RDF triples/ });
    expect(within(table).getAllByRole("row")).toHaveLength(triples.triples.length + 1);
    expect(calls.some((u) => u.includes("triples?entity=Application%3AA-ATLAS"))).toBe(true);

    // 4 · inferred facts with their rule.
    const inferred = screen.getByRole("region", { name: /Inferred/ });
    expect(within(inferred).getAllByText("prp-inv2").length).toBeGreaterThan(0);

    // 5 · break a rule and see pySHACL's verdict.
    await user.click(screen.getByRole("button", { name: /An application loses its owner/ }));
    expect(await screen.findByText(/Does not conform/)).toBeInTheDocument();
    expect(screen.getByText(/Applied to/)).toHaveTextContent("Atlas Billing");
    expect(screen.getAllByText(/Every application must be owned by an organization unit/).length).toBeGreaterThan(0);

    // 6 · traversal of the critical incident.
    expect(await screen.findByRole("list", { name: /Path to affected application/ })).toBeInTheDocument();
  });

  it("has no detectable accessibility violations", async () => {
    mockLab();
    const { container } = renderWithQuery(<OntologyLab />);
    await screen.findByRole("table", { name: /RDF triples/ });
    await screen.findByRole("list", { name: /Path to affected application/ });
    const r = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });
});
