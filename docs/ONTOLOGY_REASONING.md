# Ontology reasoning

Revora ships a **bounded, deterministic forward-chaining reasoner**. It implements a small,
named subset of the OWL 2 RL/RDF rules from the W3C *OWL 2 Web Ontology Language Profiles*
(Second Edition, §4.3). It is **not** an OWL 2 DL reasoner. Please don't describe it as one.

Code: `backend/src/revora_api/domain/reasoner.py`. Endpoint: `GET /api/v1/ontology/inferences`.
Tests: `backend/tests/test_reasoner.py`.

## Ontology axioms (v0.2.0)

`ontology/revora.ttl` declares:

| Axiom | Purpose |
|---|---|
| `owl:versionInfo "0.2.0"`, `owl:versionIRI`, `owl:priorVersion` | Versioning |
| `rdfs:subClassOf` hierarchy | Department ⊑ OrganizationUnit; Application, CloudResource ⊑ TechnologyAsset; Incident ⊑ OperationalEvent; all ⊑ BusinessEntity |
| `owl:AllDisjointClasses` (OrganizationUnit, TechnologyAsset, OperationalEvent) | Upper-level classes cannot overlap |
| `owl:AllDisjointClasses` (Department, Application, CloudResource, Incident) | Leaf classes cannot overlap |
| `rdfs:domain` / `rdfs:range` on every object property | Typing |
| `owl:inverseOf` (`ownedBy`/`owns`, `affects`/`affectedBy`, …) | Reverse navigation |
| `owl:TransitiveProperty` on `dependsOn` | Dependency chains |
| `rev:inferredOnly true` (annotation) | Marks properties that exist only through inference, such as `affectedBy`. R2RML check R008 (unmapped property) skips them, and R009 makes it an error for a TriplesMap to produce one. |

## Structural checks on the ontology

These run whenever the ontology is loaded or validated (`domain/ontology.py`):

| Code | Severity | Condition |
|---|---|---|
| O014 | error | An `owl:inverseOf` pair whose domain and range are not swapped |
| O015 | error | A transitive property whose domain differs from its range, which makes chaining ill-typed |
| O016 | error | Two classes declared disjoint while one is a subclass of the other |
| O017 | error | A disjointness axiom that names an undeclared class |
| O018 | warning | A class declared outside the Revora namespace |

## Instance-graph findings

These are raised while the entity graph is built from source rows (`domain/graph.py`) and are
returned in `findings` by `GET /api/v1/graph`. They describe the data, not the ontology. An
offending row is kept or skipped as stated; nothing is silently repaired.

| Code | Severity | Condition | Row handling |
|---|---|---|---|
| G001 | error | A relationship names an entity that is not in the graph | Edge skipped |
| G002 | warning | A relationship row has an unknown entity type or an empty relationship code | Row skipped |
| G003 | warning | A relationship code has no ontology property mapping | Edge kept, unmapped |
| G004 | warning | An edge's endpoints do not match the property's `rdfs:domain` / `rdfs:range` | Edge kept, `conforms: false` |
| G005 | info | The same assertion appears twice from the same source | Merged into one edge |
| G006 | warning | An entity row has no id | Row skipped |
| G007 | warning | Two entity rows share an id | First row kept |
| G008 | warning | An entity has a relationship to itself (usually a keying error) | Edge kept |
| G009 | info | Entities reach one another through a transitive property (e.g. a `dependsOn` cycle) | Reported once per cycle |

**Cycles.** An `rdfs:subClassOf` cycle is an ontology error (O002) because it makes classes
equivalent by accident. A cycle in instance data is different: `A dependsOn B dependsOn A` is
valid data, so G009 is only informational. It is still reported because the cycle means
"depends on" no longer orders those applications, and the reasoner's `prp-trp` closure links
every member to every other. Traversal is cycle-safe either way: breadth-first search visits each
entity once, and a bounded result is the same whatever order the source rows arrived in.

## R2RML review against v0.2.0 (M5)

`ontology/mappings.r2rml.ttl` was re-checked against the v0.2.0 axioms:

- **Inferred-only properties.** No TriplesMap may produce one (new check R009, error). Otherwise
  asserted rows and reasoner output would mix, and an explanation could not tell them apart.
- **Disjointness.** No new check is needed. R003 already forces a TriplesMap's subject template
  class and its `rr:class` to agree. Subject IRIs are namespaced by class
  (`https://revora.dev/data/<Class>/<id>`), so two maps cannot type the same IRI with disjoint
  classes. The reasoner's `cax-dw` check covers what remains: disjointness *derived* through
  domain or range typing.
- **Inverses.** The mapping produces `ownedBy` and `owns` from separate tables, and both stay
  asserted. `affectedBy` is produced only by `prp-inv2`.

## Rule profile

| Rule id | Premises ⇒ conclusion |
|---|---|
| `cax-sco` | type(x, C), C ⊑ D ⇒ type(x, D) |
| `prp-dom` | p(x, y), domain(p) = D ⇒ type(x, D) |
| `prp-rng` | p(x, y), range(p) = R ⇒ type(y, R) |
| `prp-inv1` | p(x, y), p inverseOf q ⇒ q(y, x) |
| `prp-inv2` | p(x, y), q inverseOf p ⇒ q(y, x) |
| `prp-trp` | p transitive, p(x, y), p(y, z) ⇒ p(x, z) (no reflexive x→x conclusions) |
| `cax-dw` | type(x, C1), type(x, C2), C1 disjointWith C2 ⇒ **inconsistency reported**; nothing is derived |

**Not implemented:** cardinality, property chains (`owl:propertyChainAxiom`), equality
(`owl:sameAs`, functional or inverse-functional properties), existential or universal
restrictions, `owl:hasKey`, datatype reasoning and class-expression rules.

## Guarantees

- **Separation.** Asserted facts (from relationship rows), schema facts (from the ontology) and
  inferred facts are held in three separate collections. Inferences are never written back
  into the entity graph or Snowflake.
- **Explanations.** Every inferred fact records its rule and its exact premises.
  `explain()` returns a proof tree, and `asserted_leaves()` returns the data rows plus the schema
  axioms the fact rests on. Tests check that every inference rests on at least one asserted fact.
- **Determinism.** The same graph always gives the same inferred set, whatever order the edges
  were added in.
- **Bounds.** The reasoner stops at a budget of *inferred* facts (`max_inferred_facts`, default 50,000; asserted facts are bounded by the per-table row limit), a round
  limit (32) or a wall-clock deadline (`reasoner_deadline_seconds`, default 2.0 s). Hitting any of
  them returns `complete=false` with `stopped_by` set. It never returns a partial answer silently.
- **Inconsistency is surfaced, not repaired.** For example, a row saying an incident is
  `ownedBy` a department makes the incident a TechnologyAsset (by `prp-dom`), which conflicts
  with OperationalEvent. The API lists it under `inconsistencies` with both premises.

## Measured on the fixture dataset

There are 44 asserted relationship facts and 57 inferred facts: `cax-sco` 44, `prp-inv2` 6,
`prp-inv1` 5, `prp-trp` 2. Reasoning takes 3 rounds, finishes in well under 1 ms locally, and
finds 0 inconsistencies. These are **fixture** numbers and say nothing about live Snowflake data volumes.

## API

`GET /api/v1/ontology/inferences` (requires the viewer role)

| Parameter | Meaning |
|---|---|
| `entity` | Only facts whose subject or object is this node id (404 if unknown) |
| `rule` | Only facts from this rule id (404 if not in the profile) |
| `include_types` | Include `rdf:type` inferences (default true) |
| `limit` | 1–500 (default 100); `truncated` is set when more facts match |

The response carries `profile`, `rules`, the counts `by_rule`, `complete`/`stopped_by`,
`inconsistencies`, data `provenance`, and per-item `rule`, `premises` and `asserted_basis`.
