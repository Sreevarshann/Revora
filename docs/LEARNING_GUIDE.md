# Revora learning guide

A study guide to the concepts Revora demonstrates, written from the real implementation. Every
section answers the same seven questions:

1. What it means.
2. Why it matters.
3. How Revora implements it.
4. Where it lives in the code.
5. How to demonstrate it.
6. What its limits are.
7. What an enterprise architect is likely to ask.

Paths are relative to the repository root. "Live" means read from Snowflake through the running
backend. "Historical evidence" means a captured result of a past run, such as a Snowsight batch.

**Suggested order:**
1. Part 1 (ontology): §1–§8.
2. Part 2 (Apache Ossie): §9–§13.
3. Part 3 (Snowflake): §14–§18.
4. Part 4 (application engineering): §19–§23.

Each part builds on the previous one.

---

## Part 1 · Enterprise ontology

### 1. Classes, instances and taxonomy

1. **Meaning.**
   - A *class* is a kind of thing, such as Application. An *instance* (an individual) is one real thing of that kind, such as Nimbus Gateway (`APP001`).
   - A *taxonomy* arranges classes into a hierarchy with `rdfs:subClassOf`.
2. **Why it matters.** Systems disagree about what things are. A shared taxonomy says that an Application *is a* Technology Asset, so any rule about technology assets applies to applications automatically.
3. **Implementation.**
   - `ontology/revora.ttl` declares 8 `owl:Class`es rooted at `rev:BusinessEntity`:
     - `OrganizationUnit` → `Department`
     - `TechnologyAsset` → `Application` and `CloudResource`
     - `OperationalEvent` → `Incident`
   - Each concrete class names its Snowflake table with `rev:sourceTable`.
   - The backend parses the file with rdflib and checks it for unknown parents, inheritance cycles, and disjointness contradictions (findings O001–O019).
   - Instances are the rows of the CORE tables: 4 departments, 5 applications, 6 cloud resources and 5 incidents, 20 entities in all.
4. **Code.**
   - `backend/src/revora_api/domain/ontology.py`: `parse_ontology`, `validate`, `ancestors`.
   - `web/src/components/ontology/Taxonomy.tsx`: the class tree.
   - `web/src/components/ontology/lab.ts`: `classTree`.
5. **Demonstrate.**
   - Ontology Lab, concept 1. Pick **Application** to show its inheritance chain (Business Entity → Technology Asset → Application), the live record count, and its *instances* as chips.
   - Pick **Technology Asset** to show an abstract class whose members are its subclasses' members.
6. **Limits.** OWL has no "abstract" keyword. Revora treats a class with subclasses and no source table as abstract by convention (`isAbstract` in `lab.ts`).
7. **Likely questions.**
   - *Why have abstract classes at all?* So that properties and rules are declared once, at the right level. For example, `affects` ranges over Technology Asset, not separately over Application and Cloud Resource.
   - *How do you stop the taxonomy from drifting from the data?* Every concrete class maps to one table, the instance counts are read live, and the four concrete classes are declared pairwise disjoint (`owl:AllDisjointClasses`).

### 2. Properties: object, datatype and inherited

1. **Meaning.**
   - An *object property* links two instances, for example `Incident affects Application`.
   - A *datatype property* holds a literal value, for example `severity = "CRITICAL"`.
   - `rdfs:domain` and `rdfs:range` say which classes a property connects.
2. **Why it matters.** Typed links make relationships machine-checkable. An incident may affect a technology asset, never a department.
3. **Implementation.**
   - **Object properties:** six of them, in `revora.ttl`:
     - `affects` and its inferred-only inverse `affectedBy`
     - `ownedBy` and `owns`, which are inverses of each other
     - `runsOn`
     - `dependsOn`, which is transitive
   - **Datatype properties** (since ontology 0.3.0): `entityId` on Business Entity, and `severity`, `status` and `openedAt` on Incident, each with an XSD range.
   - **Inheritance:** a property declared on an ancestor applies to every subclass.
     - Application inherits `entityId` from Business Entity.
     - Application inherits `ownedBy` from Technology Asset.
   - **Relationship codes:** `rev:relationshipCode` and `rev:inverseRelationshipCode` tie each property to the codes in `ONTOLOGY.ENTITY_RELATIONSHIPS`. A live `supports` row is read as the inverse of `runsOn`.
4. **Code.**
   - `ontology/revora.ttl`
   - `domain/ontology.py`: `OntologyProperty`, `OntologyDatatypeProperty`
   - `lab.ts`: `propertiesFor`, `attributesFor`
   - `domain/graph.py`: edge building, inverse codes
5. **Demonstrate.**
   - Lab concept 1: the class detail lists attributes and relationships, each marked "declared here" or "inherited from …".
   - Lab concept 2: property cards show domain → range, inverse and transitive flags, and live link counts. The attribute list shows the XSD ranges.
6. **Limits.**
   - The reasoner applies its rules to object properties only, so datatype properties produce no inferences. `test_datatype_properties_add_no_inferred_facts` pins this.
   - There are no cardinality axioms in OWL. Cardinality is enforced by SHACL instead (§6).
7. **Likely questions.**
   - *Why not put cardinality in OWL?* OWL makes the open-world assumption, so a missing owner is "unknown", not "wrong". SHACL is the closed-world validation layer.

### 3. Knowledge graph

1. **Meaning.** Instances connected by typed relationships, so you can traverse from any entity to any related one.
2. **Why it matters.** Questions like "what does this incident affect, and who owns it?" become graph traversals instead of ad-hoc joins.
3. **Implementation.**
   - The backend reads the four entity tables and the relationship view with bounded, fixed `SELECT`s, and builds an `EntityGraph`.
   - Every edge keeps its evidence: the source row, or the CORE foreign key.
   - Edges are checked against the property's domain and range. Unmapped codes are reported, not guessed.
4. **Code.**
   - `domain/graph.py`
   - `services/graph_service.py`, which caches the graph with a TTL
   - `api/graph.py`
   - `web/src/components/explorer/`
5. **Demonstrate.** **Ontology → Relationship map** (`/explorer`): select a node, expand its neighbourhood, and ask for a path between two entities. Each hop shows its evidence.
6. **Limits.** The graph is rebuilt from Snowflake on a cache interval. It is an in-memory projection, not a graph database.
7. **Likely questions.**
   - *Why not a graph database?* Twenty entities and sixteen relationships don't justify one. The design keeps Snowflake as the single source and makes the projection reproducible.

### 4. RDF triples

1. **Meaning.** RDF states every fact as a subject–predicate–object triple, with IRIs as names. For example, `data:Application/APP001 rev:ownedBy data:Department/DEP001`.
2. **Why it matters.** It is a standard, schema-flexible exchange format. Any RDF tool can read the graph.
3. **Implementation.**
   - `to_rdf` turns the entity graph into an rdflib `Graph`.
   - IRIs follow the pattern `https://revora.dev/data/<Class>/<id>`.
   - Each entity gets `rdf:type`, `rev:entityId` and `rdfs:label`, and incidents also get severity, status and openedAt.
   - On live data the graph has about 91 data triples, and the ontology adds about 125 schema triples.
4. **Code.**
   - `domain/shacl.py`: `to_rdf`
   - `domain/shacl_lab.py`: `entity_triples`, `subgraph_turtle`
   - `GET /api/v1/ontology/triples?entity=`
5. **Demonstrate.** Lab concept 3: choose an entity and toggle **Table** / **Turtle**.
6. **Limits.** The RDF view is generated per request from the cached graph. There is no SPARQL endpoint, deliberately: there is no arbitrary query surface.
7. **Likely questions.**
   - *Are the IRIs stable?* Yes. They are derived from the class and the source id, and the R2RML mapping (§8) produces the same IRIs.

### 5. OWL reasoning: asserted vs inferred

1. **Meaning.** A reasoner derives new facts from axioms. For example, because `affects` has the inverse `affectedBy`, "Incident INC001 affects APP001" entails "APP001 is affected by INC001".
2. **Why it matters.** Knowledge that is implied but never stored becomes queryable and explainable.
3. **Implementation.**
   - A bounded forward-chaining reasoner implements a subset of the OWL 2 RL/RDF rules:
     - `cax-sco` (subclass membership)
     - `prp-dom` and `prp-rng` (types from domain and range)
     - `prp-inv1` and `prp-inv2` (inverses)
     - `prp-trp` (transitivity)
     - `cax-dw` as a consistency check (disjointness)
   - Every inferred fact records its rule and its premises, recursively, down to asserted facts.
   - Inferred facts are kept apart from asserted ones and never merged into the graph.
   - It is limited by a fact budget, a round limit and a deadline.
4. **Code.**
   - `domain/reasoner.py`
   - `services/reasoner_service.py`
   - `GET /api/v1/ontology/inferences`
   - `web/src/components/ontology/Facts.tsx`: `ReasoningChapter`, `ProofTree`
5. **Demonstrate.** Lab concept 4: asserted and inferred columns. Expand an inferred fact to see its proof tree. Expert mode shows the reasoner profile.
6. **Limits.**
   - It is **not OWL 2 DL**: no cardinality, property chains, equality (`sameAs`) or existential reasoning.
   - It runs in Python, not in Snowflake.
   - Traversal and impact (§7) are graph algorithms, not inference. Keep the two apart when explaining.
7. **Likely questions.**
   - *Why not use a full DL reasoner?* An RL subset is polynomial and explainable, which suits governance. Every answer comes with a proof.
   - *What happens on a contradiction?* `cax-dw` reports it as a consistency finding, for example an entity typed as two disjoint classes.

### 6. SHACL validation

1. **Meaning.** SHACL shapes are closed-world rules that the data must satisfy, for example "every application has exactly one owner".
2. **Why it matters.** The ontology says what things *can* be. SHACL says what valid data *must* look like. Governance needs both.
3. **Implementation.**
   - `ontology/shapes.ttl` has 4 node shapes: Entity, Application, Incident and Department/Resource.
   - Property shapes include `rsh:EntityLabel`, `rsh:ApplicationOwner` (with an alternative path through `owns`), `rsh:IncidentAffects` and `rsh:IncidentSeverity` (`sh:in` CRITICAL/HIGH/MEDIUM/LOW).
   - pySHACL validates the live RDF graph. Today it conforms, with 20 focus nodes.
   - **The SHACL experiment** copies the live graph in memory, breaks one rule on the first matching entity, and validates the copy:
     - `remove_owner` → `rsh:ApplicationOwner`
     - `invalid_severity` (URGENT) → `rsh:IncidentSeverity`
     - `affects_department` → `rsh:IncidentAffects`
     - `missing_label` → `rsh:EntityLabel`
   - Each scenario produces exactly one violation of its expected shape. Snowflake is never written.
4. **Code.**
   - `domain/shacl.py`: `validate_rdf`
   - `domain/shacl_lab.py`: `SCENARIOS`, `run_scenario`
   - `services/shacl_service.py`
   - `POST /api/v1/ontology/shacl/experiment`
   - `backend/tests/test_ontology_lab.py`
5. **Demonstrate.** Lab concept 5, **Break a rule**. Point out:
   - the removed and added triples;
   - the pySHACL verdict;
   - the exact shape that caught it, shown in Turtle.
6. **Limits.** The experiments are fixed scenarios, not free-form edits, so there is no arbitrary data-mutation surface. Validation runs within triple, result and time limits.
7. **Likely questions.**
   - *Why validate in the application rather than in Snowflake?* Snowflake has no SHACL engine. Revora keeps SHACL next to the ontology it validates and reports results with provenance.

### 7. Traversal and business impact

1. **Meaning.** Following typed relationships to answer a business question, such as "what does this incident affect?"
2. **Why it matters.** This is where the ontology pays off in practice: blast radius, ownership, exposure.
3. **Implementation.**
   - The incident impact analysis follows `affects` → applications → `runsOn` → resources, `ownedBy` → departments, and `dependsOn` → dependent applications.
   - Each path is returned with its edge evidence and a written calculation.
   - It is deterministic: no model generates the answer.
4. **Code.**
   - `services/intelligence.py`
   - `api/intelligence.py`
   - `web/src/components/ontology/Traversal.tsx`
   - `web/src/components/intelligence/`
5. **Demonstrate.** Lab concept 6, or **Ontology → Impact** (`/intelligence`): pick an incident and expand the paths.
6. **Limits.** Traversal is application logic over the graph, not OWL inference. Depth and size are bounded.
7. **Likely questions.**
   - *Is any of this AI?* No. It is deterministic graph analysis with evidence. Revora connects no AI model.

### 8. R2RML: mapping tables to the ontology

1. **Meaning.** W3C R2RML declares how relational rows become RDF triples: which table forms which class, and which column fills which predicate.
2. **Why it matters.** It makes the bridge between the warehouse and the ontology explicit and checkable, instead of hidden in code.
3. **Implementation.** There are two mappings, because the two schemas really differ.
   - **Live schema:** `ontology/mappings.r2rml.ttl`.
     - It maps `INCIDENT_TITLE`, and the relationship view's `SOURCE_CLASS`, `SOURCE_ID`, `RELATIONSHIP`, `TARGET_CLASS` and `TARGET_ID`.
     - It includes an inverse map: a `CloudResource supports Application` row becomes `Application runsOn CloudResource`.
   - **Labelled fixture:** `ontology/mappings.fixture.r2rml.ttl` uses the fixture's older column names.
   - **Which one is served:** the backend serves the mapping for its data source.
   - **Checks:** findings R001–R009 verify classes, predicates, domain and range, relationship-code filters (R006 understands column roles and inverse direction), and data-contract columns.
   - **Live verification:** on 2026-12-16 every column of the live mapping was confirmed against `INFORMATION_SCHEMA`. The opt-in live test applies the mapping to the real Snowflake rows and gets *exactly* the backend's RDF graph.
4. **Code.**
   - `domain/r2rml.py`
   - `services/bridge.py`
   - `backend/tests/test_r2rml.py`
   - `backend/tests/test_snowflake_live.py`: `test_live_mapping_*`
5. **Demonstrate.**
   - **Ontology → Model bridge** (`/bridge`): every column is marked verified.
   - **Snowflake journey**, stage 3.
6. **Limits.**
   - The evaluator covers the R2RML constructs this mapping uses. It is not a general R2RML processor.
   - The mapping is checked and executed by Revora. Snowflake does not run it.
7. **Likely questions.**
   - *Why two mappings?* The fixture predates the live schema. Separate mappings keep both honest, and each is tested against its own rows.

---

## Part 2 · Apache Ossie and semantic interoperability

### 9. What a semantic model contains

1. **Meaning.** An Ossie model is a portable YAML definition of business semantics:
   - *datasets* (tables)
   - *fields* with expressions in each SQL *dialect*
   - *dimensions* (fields to group or filter by, some of them time dimensions)
   - *relationships* between datasets
   - *metrics* (aggregates)
2. **Why it matters.** "Unresolved incidents" should mean one thing in every tool. Define it once, export it anywhere.
3. **Implementation.**
   - `semantic/service_health_v2.ossie.yaml` (Ossie **0.1.1**) has one dataset, `incidents`, with 5 fields and 8 model-level metrics, for example `unresolved_incidents = SUM(CASE WHEN UPPER(incidents.status) IN ('RESOLVED','CLOSED') THEN 0 ELSE 1 END)`.
   - It defines each expression in both `SNOWFLAKE` and `ANSI_SQL` dialects.
   - The round-trip fixture `semantic/fixtures/ossie_rt_fixture.ossie.yaml` adds a second dataset and a relationship.
4. **Code.**
   - `semantic/`
   - `backend/src/revora_api/ossie/library.py`
   - `web/src/components/studio/`
5. **Demonstrate.** **Ossie Studio** (`/studio`): pick `SERVICE_HEALTH_V2` and walk through **Contains**, **YAML**, and "How it's calculated" with its dialects.
6. **Limits.** Revora targets 0.1.1, the only version Snowflake imports. Newer drafts are tracked, not adopted.
7. **Likely questions.**
   - *What counts as a derived metric?* In Ossie 0.1.1 metrics are model-level aggregates over declared fields. Snowflake creates them as native `DERIVED_METRIC`s on the semantic view.
   - Revora's lint forbids aggregating another metric (aggregate-of-metric), which keeps definitions portable.

### 10. Validation

1. **Meaning.** Checking a model against the official schema and against semantic rules.
2. **Why it matters.** A schema-valid model can still be wrong: duplicate names, a relationship on a non-key column, a metric that collides with a field name.
3. **Implementation.**
   - Validation runs in two layers: the vendored **official 0.1.1 JSON Schema**, then Revora's lint.
   - Lint finding codes come from `tools/ossie_check.py` (S…, V…, L…). Examples:
     - version must be 0.1.1;
     - no dataset-level metrics;
     - duplicate names;
     - relationship keys must be the target's primary or unique key;
     - no aggregate-of-metric.
   - Duplicate YAML keys are rejected.
4. **Code.**
   - `vendor/ossie-0.1.1/`
   - `tools/ossie_check.py`
   - `backend/src/revora_api/ossie/checker.py`
   - `api/semantic.py`
5. **Demonstrate.**
   - Sign in first: validation needs the analyst role, and the administrator role includes it.
   - In Studio, **Try an edit**: break a metric (for example, duplicate its name) and click **Check**. The findings show code, path and message.
6. **Limits.** Validation never changes Snowflake. Proposals are stored for review, never applied automatically.
7. **Likely questions.**
   - *Who can change a governed model?* Editors propose and administrators review. An author cannot review their own proposal, which is enforced in the database (RLS) and in the API.

### 11. Comparison, drift and breaking changes

1. **Meaning.**
   - *Drift* is a difference between two copies of a model, for example Git vs Snowflake's export.
   - A *breaking change* alters what an existing metric means or removes something consumers use.
2. **Why it matters.** Silent definition changes are how two dashboards end up disagreeing.
3. **Implementation.**
   - A semantic diff classifies each change as added, removed, modified or unchanged, at model, dataset, field and metric level.
   - Breaking changes are classified with metric lineage.
   - The `export` mode tolerates documented lossy export behaviour (grey, not red). The `version` mode is strict.
4. **Code.**
   - `backend/src/revora_api/ossie/diff.py`
   - `tools/ossie_check.py compare`
   - `web/src/components/studio/` (Compare)
5. **Demonstrate.** **Ossie Studio → Compare**: compare the Git model with Snowflake's captured export (equal for all 8 metrics), or two versions.
6. **Limits.** Comparison works on the YAML structure and normalised expressions. It does not prove that two SQL expressions are semantically equal.
7. **Likely questions.**
   - *How do you know Snowflake still has what Git says?* The captured export of `SERVICE_HEALTH_V2` compares `NATIVE_EQUAL` for all 8 metrics, and the live reconciliation (§17) checks the values.

### 12. Export, import and round-trip verification

1. **Meaning.** Snowflake can export a semantic view as Ossie YAML (`SYSTEM$READ_OSSIE_YAML_FROM_SEMANTIC_VIEW`) and create a view from Ossie YAML (`SYSTEM$CREATE_SEMANTIC_VIEW_FROM_OSSIE_YAML`). A *round trip* checks that definitions survive export → import → export → import.
2. **Why it matters.** It is the real test of interoperability: does the meaning survive a trip through another system?
3. **Implementation.**
   - Batch 002 (revision 002-r2) ran 11 gated tests in Snowflake (T00–T10), all passing. This is historical evidence.
   - Generation 1 and generation 2 imports both have 4 native `DERIVED_METRIC`s with values 5/4/2/3.
   - The protected view was unchanged throughout.
   - The results are in `GOVERNANCE.OSSIE_RT_TEST_LOG`, which the app reads live.
4. **Code.**
   - `snowflake/batches/002_ossie_metric_roundtrip.sql`
   - `snowflake/captures/002/`
   - `backend/src/revora_api/ossie/roundtrip.py`
5. **Demonstrate.**
   - **Ossie Studio → Round-trip.**
   - **Ossie Studio → Interoperability**, section 2: "What actually ran in Snowflake".
6. **Limits.**
   - The round trip is proven for the tested patterns: model-level COUNT/SUM metrics over declared fields, two datasets and one relationship.
   - It is not a claim that every Ossie feature is lossless.
7. **Likely questions.**
   - *Can you rerun it live?* Not from the app. Imports run only through reviewed Snowsight batches, and the protected views are never replaced.

### 13. The observed metric-portability limitation and its fix

1. **Meaning.**
   - The original `SEMANTICS.SERVICE_HEALTH` defined *table-scoped* metrics.
   - On export, Snowflake moved them into dataset `custom_extensions`, because Ossie 0.1.1 has only model-level metrics.
   - On import, those extensions were kept as metadata but **not recreated as native, queryable metrics**.
2. **Why it matters.** "Valid YAML" is not the same as "same meaning". Revora shows the loss and the fix instead of hiding it.
3. **Implementation.**
   - Revora writes metrics only at model level (`semantic_model[].metrics`), as aggregates over declared fields, with a `SNOWFLAKE` dialect.
   - `SERVICE_HEALTH_V2` was promoted with 8 native metrics (Mission 9, 13/13). Its captured export keeps them at model level.
4. **Code.**
   - `docs/OSSIE_ROUNDTRIP.md`, the root cause with sources
   - `web/src/components/studio/Interop.tsx`
   - `snowflake/captures/003/service_health_v2_export.yaml`
5. **Demonstrate.** **Ossie Studio → Interoperability**:
   - Play the table-scoped journey: it fails at "Queried".
   - Switch to model-level: it ends with a native metric and a value.
   - Show the Git vs Snowflake-export YAML.
   - Read out the Scope tile.
6. **Limits.** The table-scoped path is *documented observed behaviour* with no captured YAML. The page labels it that way and shows the captured export only for the model-level path.
7. **Likely questions.**
   - *Is this a Snowflake bug?* No. It is how the two specs fit together: Ossie 0.1.1 has no dataset-level metrics, and Snowflake documents the extension behaviour.

---

## Part 3 · Snowflake

### 14. Databases, schemas, warehouses and roles

1. **Meaning.**
   - A *database* contains *schemas*, which contain tables, views and semantic views.
   - A *warehouse* is compute, billed per second while it runs.
   - A *role* holds privileges, and users act through roles.
2. **Why it matters.** Least privilege and cost control are part of the design, not an afterthought.
3. **Implementation.**
   - `REVORA_DB` has the schemas `RAW`, `CORE`, `ONTOLOGY`, `SEMANTICS`, `INTELLIGENCE`, `GOVERNANCE` and `QUALITY`.
   - Compute is `REVORA_DEV_WH`: X-Small, single cluster, auto-suspend 60 s, auto-resume.
   - The backend acts through `REVORA_API_READER`, which is read-only:
     - `USAGE` on the warehouse, database and schemas;
     - `SELECT` on what the backend reads;
     - `REFERENCES` / `SELECT` on the semantic views.
4. **Code.**
   - `snowflake/admin/010_revora_api_readonly_service_user.sql`
   - `backend/src/revora_api/settings.py`, which refuses ACCOUNTADMIN and SYSADMIN as the app role
5. **Demonstrate.** **Snowflake → System** (`/system`): data source, role, warehouse, readiness and the data contract.
6. **Limits.** The account is a trial. Connectivity depends on it staying active and having credits.
7. **Likely questions.**
   - *Can the app write to Snowflake?* No. The role has no write privileges, and every statement passes a read-only guard (`assert_read_only`) before it reaches the driver.

### 15. Service identities

1. **Meaning.** A dedicated, non-human user for an application, authenticated by key pair instead of password.
2. **Why it matters.** It separates application access from personal admin access and makes revocation simple.
3. **Implementation.**
   - `REVORA_API_DEV_SVC` is the active local identity:
     - RSA key pair, no password;
     - default role `REVORA_API_READER`;
     - no secondary roles.
   - `REVORA_API_SVC` was created for a hosted deployment and is disabled. Script 012 revokes its key.
   - The private key lives outside the repository (`~/.revora/keys`). Its passphrase is in `backend/.env`, which is not in Git.
4. **Code.**
   - `backend/src/revora_api/data/snowflake.py`: `_load_private_key`
   - `snowflake/admin/010_…`
   - `snowflake/admin/012_credential_cleanup.sql`
5. **Demonstrate.** `GET /health/ready` shows the role `REVORA_API_READER`. The live acceptance test asserts it.
6. **Limits.** The key has no automated rotation. Rotating it is a documented manual step.
7. **Likely questions.**
   - *What if the key leaks?* Unset its public key in Snowflake (as 012 does for the unused one). The role can only read synthetic data.

### 16. Semantic Views and native metric execution

1. **Meaning.** A Snowflake semantic view stores business definitions (dimensions, facts, metrics) next to the data. You query it with `SELECT * FROM SEMANTIC_VIEW(<view> METRICS …)`.
2. **Why it matters.** The governed definition executes where the data is, so every consumer gets the same number.
3. **Implementation.**
   - `REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2` was created from the Ossie model, with 8 native metrics.
   - The backend runs one fixed `SEMANTIC_VIEW(… METRICS …)` statement and returns the values with the Snowflake query ID.
   - In fixture mode the endpoint deliberately returns "not configured" rather than a simulated answer.
4. **Code.**
   - `backend/src/revora_api/data/snowflake.py`: `SEMANTIC_VIEW_METRICS_SQL`
   - `api/incidents.py`: `native_summary`
   - `web/src/components/system/SemanticViews.tsx`
5. **Demonstrate.**
   - **Snowflake → Journey**, stages 5–6.
   - **Snowflake → Semantic views** (`/semantic-views`).
6. **Limits.**
   - `SERVICE_HEALTH` and `SERVICE_HEALTH_OSSIE_TEST` are protected and are never replaced.
   - Snowflake's Business Ontology (preview) is not used.
7. **Likely questions.**
   - *Why also keep CORE SQL?* So the governed definition can be checked independently (§17).

### 17. Reconciliation and governance

1. **Meaning.** Computing the same metric two independent ways and comparing the results.
2. **Why it matters.** It catches definition drift: a view that no longer matches its source.
3. **Implementation.**
   - The native endpoint also runs a fixed CORE SQL calculation over `CORE.INCIDENTS`, compares all 8 values and returns both query IDs.
   - Live values today: 5 / 4 / 1 / 2 / 1 / 1 / 1 / 2, all equal. You confirmed these independently in Snowsight.
   - The Trust centre summarises reconciliation, SHACL, the reasoner and the round-trip status.
4. **Code.**
   - `api/incidents.py`
   - `web/src/components/governance/`
   - `web/src/components/snowflake/Journey.tsx`, stages 7–8
5. **Demonstrate.**
   - **Snowflake → Journey**: pick a metric and follow it to "Reconciliation against CORE".
   - **Snowflake → Trust centre** (`/governance`).
6. **Limits.** Reconciliation compares values on the current data. It cannot prove two definitions agree on all possible data.
7. **Likely questions.**
   - *What if they differ?* The UI shows "differ" with both values and both query IDs. Nothing is hidden or averaged away.

### 18. Resource monitors and cost controls

1. **Meaning.** A resource monitor caps the credits a warehouse may use.
2. **Why it matters.** Demonstrations must not run up costs.
3. **Implementation.**
   - `REVORA_DEV_MONITOR` is attached to `REVORA_DEV_WH`: 5 credits a month, notify at 50 %, suspend immediately at 100 %.
   - The warehouse auto-suspends after 60 s.
   - The backend caches results for 60 s.
   - No Cortex or AI features are used.
4. **Code.** `docs/COST.md`, `docs/SNOWFLAKE_RECONCILIATION.md`
5. **Demonstrate.** Explain it in the security segment; there is no UI for it.
6. **Limits.** A warehouse monitor is not an account-wide spending cap: serverless and AI features are not covered by it.
7. **Likely questions.**
   - *What else could spend credits?* PUBLIC-role grants. The targeted Cortex and learning-role grants were removed (script 011). Other inherited PUBLIC grants are listed as optional hardening in `PROJECT_STATE.md`.

---

## Part 4 · Application engineering

### 19. Next.js frontend

1. **Meaning.** A React framework with server rendering. Revora uses Next.js 16 with TypeScript and TanStack Query.
2. **Why it matters.** A demonstration is only as good as its explanation. Guided and Expert modes serve both newcomers and architects.
3. **Implementation.**
   - The Concept C Canvas design system (`web/src/components/ui/canvas.tsx`), with light and dark themes.
   - Server-first rendering, and hydration-gated queries (`useHydrated`) so server and client markup match.
   - A proxy route forwards only allow-listed API paths. The session lives in httpOnly cookies.
4. **Code.** `web/src/app`, `web/src/components`, `web/src/lib/api/hooks.ts`, `web/src/app/api/revora/[...path]/route.ts`
5. **Demonstrate.** Switch between Guided and Expert in the top bar. Use the optional tour, or the **?** button.
6. **Limits.** It is designed for a local single-user demonstration.
7. **Likely questions.**
   - *How do you avoid hydration errors with auth?* The server's view renders first, and authenticated data loads after hydration. PR #37 fixed the root cause rather than suppressing the warning.

### 20. FastAPI and the REST architecture

1. **Meaning.** A Python API framework with typed request and response models and a generated OpenAPI document.
2. **Why it matters.** The OpenAPI contract generates the frontend types (`make openapi`), and CI fails on drift.
3. **Implementation.**
   - Routers for graph, ontology, semantic, incidents, intelligence, system and me.
   - Each data response carries *provenance*: source, objects read, query IDs and generation time.
   - Rate limits: a general one, plus a stricter "expensive" one for SHACL, inference, native metrics and proposals.
   - An error envelope, request IDs, and security headers.
4. **Code.**
   - `backend/src/revora_api/api/`
   - `schemas.py`
   - `ratelimit.py`
   - `web/openapi.json`
   - `web/src/lib/api/schema.ts`
5. **Demonstrate.** http://127.0.0.1:8000/docs (local development only, disabled in production).
6. **Limits.** Rate limits are per process, which suits one local instance.
7. **Likely questions.**
   - *Is there a raw SQL endpoint?* No. Every Snowflake statement is a constant.

### 21. Data provenance

1. **Meaning.** Recording where every number came from.
2. **Why it matters.** Trust: a governed metric without provenance is just a number.
3. **Implementation.**
   - The provenance bar on every live panel shows source, objects and query IDs.
   - The header status always says *Snowflake · live* or names the fixture.
   - A failed live read shows the real error and never falls back to fixture data.
4. **Code.** `web/src/components/ui/states.tsx` (`ProvenanceBar`), `backend/src/revora_api/api/*` (`_prov`)
5. **Demonstrate.** Expert mode: expand any evidence panel to see the query IDs.
6. **Limits.** Historical evidence (batches 002 and 003, Missions 8 and 9) is shown as captured results, not re-executed.
7. **Likely questions.**
   - *How do I tell live from historical?* Live panels carry a current query ID and timestamp. Historical evidence names its batch and capture file.

### 22. Supabase, authentication, JWT and row-level security

1. **Meaning.**
   - Supabase provides email sign-in and Postgres.
   - A JWT is a signed token that carries claims.
   - Row-level security (RLS) filters every query by policy inside the database.
2. **Why it matters.** Identity and authorisation must not depend on anything the user can edit.
3. **Implementation.**
   - **Sign-in:** a magic link with PKCE. The session is kept in httpOnly cookies.
   - **Token checks:** the backend verifies the ES256 JWT (issuer, audience, signature) against the Supabase JWKS, cached for at most 600 s.
   - **Roles:** they come from the claim `revora_roles`, which the access-token hook `public.revora_access_token_hook` fills from `public.user_roles`. User metadata is never consulted, and settings refuse a metadata claim path.
   - **RLS:** enabled on all four tables:
     - `proposals` and `proposal_reviews` are publicly readable;
     - only editors and administrators insert proposals, as themselves;
     - only administrators insert reviews, never on their own proposals;
     - users read and write only their own `user_preferences`.
   - **What the public tables expose:** user UUIDs, never email addresses.
   - **Request protection:** sign-in and sign-out check the request origin (CSRF), and Referrer-Policy is `same-origin`, so the `Origin` header is never `null`.
4. **Code.**
   - `supabase/migrations/0001_revora_core.sql`
   - `backend/src/revora_api/auth/`
   - `web/src/app/auth/{signin,signout,callback}/route.ts`
   - `docs/SUPABASE_AUTH.md`
5. **Demonstrate.** Sign in, open **Account**, change a preference, then propose a model change in Studio.
6. **Limits.** The live two-person review needs a second account. The automated tests (`backend/tests/fake_postgrest.py`, the auth tests) cover the self-review rule.
7. **Likely questions.**
   - *Why expose proposals publicly?* It is a synthetic demonstration, and transparency of proposed definition changes is the point. Author IDs are opaque UUIDs.

### 23. Testing and CI

1. **Meaning.** Automated checks that gate every change.
2. **Why it matters.** Evidence over claims.
3. **Implementation.**
   - **Backend:** pytest, about 770 tests. Live Snowflake tests are opt-in.
   - **Web:** Vitest, about 190 tests, including axe accessibility checks.
   - **End to end:** Playwright on a production build against fixture backends, covering journeys, keyboard use, axe in both themes, hydration, responsive layouts and performance budgets.
   - **Live acceptance:** a Playwright suite run against the live stack.
   - **CI:** four required checks gate `main`: `backend`, `web`, `secrets` (gitleaks) and `e2e`.
4. **Code.** `backend/tests`, `web/src/**/__tests__`, `web/e2e`, `web/acceptance`, `.github/workflows/ci.yml`, `Makefile`
5. **Demonstrate.** `make check`, `make e2e`, then `make acceptance` with `make dev` running.
6. **Limits.** There has been no penetration test and no load test beyond the benchmarks.
7. **Likely questions.**
   - *How do you test against Snowflake without credentials in CI?* With recorded fixture responses in CI, plus an opt-in live suite run locally with the service identity.
