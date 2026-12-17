# Demo guide

Three ways to present Revora:

- a 60-second introduction;
- a 5-minute walkthrough;
- a 15-minute technical demo.

Likely questions and their answers follow. For the concepts behind each step, see [LEARNING_GUIDE.md](LEARNING_GUIDE.md).

## Before you start

```bash
make dev     # live Snowflake and Supabase (needs backend/.env); Ctrl-C stops both servers
make demo    # or: the labelled synthetic fixture, no accounts needed
```

- **Open the app.** It is at http://localhost:3000, and the API documentation is at http://127.0.0.1:8000/docs.
- **Check the data source.** The status dot in the header is green and reads **Snowflake · live** in live mode. In demo mode it names the fixture instead. It never shows one while serving the other.
- **Choose a mode.** **Guided** adds plain-language explanations. **Expert** shows formal terms and source files. Pick one for your audience.
- **Sign in if you will show editing.** Anyone can read. To validate or compare Ossie models, propose, or review, you must be signed in with the analyst role or above.
  - Sign in at `/signin` before the demo.
  - Anonymous visitors see a "Sign in to do this" panel. That is intended.

**The story in one sentence:** *one live dataset is given one shared meaning by three technologies. An ontology models it, Apache Ossie defines its metrics in a portable format, and Snowflake Semantic Views execute and govern them, with evidence behind every answer.*

## 60-second introduction

**1. Overview (`/`): open the page.**
- *Expected:* The title is "Enterprise Ontology & Semantic Intelligence". Three pillars show live numbers: 8 classes, 5 Ossie models, and 8 of 8 metrics agreeing with CORE.
- *Say:* "Revora gives enterprise data one formally defined meaning. An ontology models the business, Apache Ossie defines the metrics in an open format, and Snowflake Semantic Views answer from those definitions."
- *Evidence:* The pillar figures come from live API calls.

**2. Overview, scenario panel: point at the headline.**
- *Expected:* "4 incidents are open, 2 critical. 1 resolved of 5 recorded." A **Live · Snowflake** chip names the source.
- *Say:* "Every number carries its source, and each one is reconciled against the raw tables. The data is synthetic IT-operations data."
- *Evidence:* The source chip names the table and the time it was read.

**3. Overview, architecture view: pick the **Governed metric** flow.**
- *Expected:* The browser, the FastAPI REST API, the Snowflake Semantic View and the Snowflake source data light up.
- *Say:* "Everything runs locally against live Snowflake and Supabase. Nothing is mocked in live mode."
- *Evidence:* The step list under the diagram.

## 5-minute walkthrough

**1. Overview: read the pillars, then click **Snowflake Semantic View** in the architecture view.**
- *Expected:* A detail panel says where it runs, what it does, and what it does not do.
- *Explain:* This sets honest expectations: what is live, what is historical evidence, and what is not used.
- *Evidence:* The architecture detail panel.

**2. Ontology → Lab, chapter 1: pick **Application** in the class tree.**
- *Expected:* The inheritance chain, the real instances (the five applications), and inherited attributes such as `entityId`.
- *Explain:* A class is a category, its instances are the real records, and attributes are datatype properties.
- *Evidence:* *The OWL declaration* shows the Turtle from `ontology/revora.ttl`.

**3. Lab, chapter 4 (OWL reasoning): expand one inferred fact.**
- *Expected:* The rule that produced it (for example `prp-inv1`) and the premises it used.
- *Explain:* Every inference can be explained. The reasoner implements a bounded subset of OWL 2 RL.
- *Evidence:* The proof panel.

**4. Lab, chapter 5 (SHACL): choose *An application loses its owner*.**
- *Expected:* Exactly one violation, the shape that caught it, and the triple that was removed.
- *Explain:* Validation runs on a copy. The live graph still conforms.
- *Evidence:* The SHACL report, which covers 20 focus nodes when the data conforms.

**5. Ossie Studio → Interoperability: play **Table-scoped**, then **Model-level**.**
- *Expected:* After import, the table-scoped metric cannot be queried. The model-level metric returns the same value as before.
- *Explain:* This is documented Snowflake behaviour. Revora handles it by defining metrics at model level.
- *Evidence:* Rows from `GOVERNANCE.OSSIE_RT_TEST_LOG`.

**6. Snowflake → Journey: keep the default metric.**
- *Expected:* Eight stages, ending with the native value, the CORE value, **agree**, and the query IDs.
- *Explain:* Governed answers are reconciled against the source, not trusted blindly.
- *Evidence:* Snowflake query IDs and timestamps.

## 15-minute technical demo

### 1. Overview and architecture (2 min)

**Switch to **Expert**.**
- *Expected:* The architecture detail lists the source files for each part.
- *Explain:* This shows where each concern is implemented.
- *Evidence:* The file list. A test checks that each listed path exists.

**Step through the flows **Governed metric**, **OWL reasoning**, **SHACL experiment** and **Save a proposal**.**
- *Expected:* Each flow highlights its parts and lists its steps.
- *Explain:*
  - Snowflake executes the metrics.
  - rdflib, pySHACL and the reasoner run in the API.
  - Supabase stores proposals under row-level security.
  - GitHub holds the canonical models.
- *Evidence:* The step list for each flow.

### 2. Ontology Lab (5 min), `/ontology`

**Chapter 1, Classes: pick **BusinessEntity**, then **Incident**.**
- *Expected:* BusinessEntity is abstract: it has a dashed marker and no direct instances. Incident shows its own attributes (`severity`, `status`, `openedAt`) and the inherited `entityId`.
- *Explain:* Abstract classes group shared meaning. Attributes are declared once and inherited.
- *Evidence:* The OWL Turtle. The ontology version is 0.3.0.

**Chapter 2, Properties: read the property cards and the attributes list.**
- *Expected:*
  - Object properties show domain → range, their inverse, and whether they are transitive.
  - Datatype properties show their XSD ranges.
- *Explain:* Object properties link things. Datatype properties hold values.
- *Evidence:* The number of live links for each property.

**Chapter 3, RDF: choose an application, then toggle **Turtle**.**
- *Expected:* Subject–predicate–object rows, then the same facts in Turtle.
- *Explain:* RDF is the common format for facts.
- *Evidence:* The triples are generated from live Snowflake rows.

**Chapter 4, OWL: compare asserted and inferred facts, then open a proof.**
- *Expected:* Inferred facts, each with its rule and premises.
- *Explain:* The reasoner covers a bounded part of OWL 2 RL, not OWL 2 DL:
  - subclass;
  - domain and range;
  - inverse properties;
  - transitivity;
  - disjointness.
- *Evidence:* `/api/v1/ontology/inferences`.

**Chapter 5, SHACL: run two scenarios, for example *An incident gets an unknown severity*.**
- *Expected:* One violation per scenario, with the exact shape and path.
- *Explain:* The experiment changes an isolated copy. The live report does not change.
- *Evidence:* The pySHACL report.

**Chapter 6, Traversal: choose a critical incident.**
- *Expected:* The affected applications, resources and departments, with evidence for each edge.
- *Explain:* Impact is found by following typed relationships.
- *Evidence:* *How the impact is calculated*.

**Model bridge, `/bridge`: open it.**
- *Expected:* The mapping source is `ontology/mappings.r2rml.ttl`. Every column is verified; none is a candidate or unknown.
- *Explain:* R2RML describes how table rows become triples. A separate fixture mapping keeps demo mode honest.
- *Evidence:* The column status for each table.

### 3. Ossie Studio (3 min), `/studio` (sign in first)

**Studio: open `SERVICE_HEALTH_V2` and walk through it.**
- *Expected:* The model's datasets, dimensions, relationships, metrics and YAML.
- *Explain:* Ossie (version 0.1.1) is an open, portable format for semantic models.
- *Evidence:* The YAML from Git.

**Studio: press **Check** while signed in.**
- *Expected:* Validation against the official JSON Schema, then Revora's own checks. Each error is listed with its path.
- *Explain:* The validation is real. Anonymous visitors get a sign-in prompt instead.
- *Evidence:* The list of findings.

**Compare, `/studio/compare`: compare two versions.**
- *Expected:* Added, removed and modified items, with breaking changes flagged.
- *Explain:* This detects drift before a change is promoted.
- *Evidence:* The semantic diff.

**Round trip, `/studio/roundtrip`: open it.**
- *Expected:* 11 of 11 checks pass for the fixture model.
- *Explain:* This is captured historical evidence. It is not re-run during the demo.
- *Evidence:* The test-log rows.

### 4. Interoperability (2 min), `/studio/interop`

**Play **Table-scoped**, then **Model-level**.**
- *Expected:* The table-scoped metric lands in `custom_extensions` and is not a native metric after import. The model-level metric comes back as a native `DERIVED_METRIC`.
- *Explain:* `SYSTEM$READ_OSSIE_YAML_FROM_SEMANTIC_VIEW` and `SYSTEM$CREATE_SEMANTIC_VIEW_FROM_OSSIE_YAML` behave as Snowflake documents.
- *Evidence:* Mission 9 passed 13 of 13 checks, and Batch 002 passed 11 of 11.

**Read the **Scope** panel.**
- *Expected:* What is claimed and what is not.
- *Explain:* Interoperability is proven only for the tested patterns. Revora never claims the conversion is lossless in general.
- *Evidence:* The scope panel.

### 5. Snowflake journey and trust (3 min)

**Snowflake → Journey, `/snowflake`: follow the eight stages for *unresolved critical incidents*.**
- *Expected:* The stages, in order:
  1. source tables;
  2. data contract;
  3. mapping (the live R2RML);
  4. Ossie definition;
  5. `SERVICE_HEALTH_V2`;
  6. the governed value;
  7. reconciliation, showing **agree**;
  8. query IDs.
- *Explain:* The native metrics are 5/4/1/2/1/1/1/2, and each equals the value computed from CORE.
- *Evidence:* Query IDs and timestamps.

**Semantic views, `/semantic-views`: open it.**
- *Expected:* The native view and its metrics.
- *Explain:* These are read live from Snowflake.
- *Evidence:* Query IDs.

**Trust centre, `/governance`: open it.**
- *Expected:* All eight metrics agree, SHACL conforms, and the reasoning verdict is shown.
- *Explain:* The governance checks are in one place.
- *Evidence:* The list of checks.

**System, `/system`: open it.**
- *Expected:* The role `REVORA_API_READER`, the warehouse `REVORA_DEV_WH`, and the capabilities.
- *Explain:* The API uses a read-only service identity and runs only fixed queries that take no parameters.
- *Evidence:* The readiness report.

## Likely questions

**Is this real Snowflake data or a mock?**
- Live mode reads a Snowflake trial account through a read-only service identity. Each value carries a **Live · Snowflake** chip and its query IDs.
- Demo mode uses a labelled fixture. The app never silently swaps one for the other.

**Is the data confidential?** No. All of it is synthetic IT-operations data, written by hand.

**Why both an ontology and a Semantic View?**
- The ontology defines meaning and rules: what an incident is, what it can affect, and what must be true.
- The Semantic View executes governed metrics inside Snowflake.
- Revora connects the two and reconciles their answers.

**Is the reasoner a full OWL reasoner?** No. It implements a bounded subset of OWL 2 RL and records a proof for each inferred fact. That suits explainable inference over a small graph. Full OWL 2 DL reasoning is out of scope.

**Does Revora use Snowflake's Business Ontology or Cortex?** No. Both are outside the agreed scope: Business Ontology is a preview feature, and Cortex is billable. The RDF model runs in Revora's API.

**Does the Ossie round trip lose information?**
- Model-level metrics survive export and import; this was tested.
- Table-scoped metrics become vendor extensions and are not recreated as native metrics. The app shows this rather than hiding it.
- Interoperability is claimed only for what was tested.

**How is R2RML used?**
- `ontology/mappings.r2rml.ttl` maps the live Snowflake schema, and every column it names is verified against Snowflake.
- A test shows that applying the mapping to live rows gives the same RDF as the backend.
- Revora checks mappings. It is not a general-purpose R2RML engine.

**How are permissions enforced?**
- Supabase issues the session, and the API verifies its JWT against Supabase's published signing keys (JWKS).
- Roles come from a server-controlled claim filled from `public.user_roles`, never from metadata users can edit.
- Proposals and reviews are append-only under row-level security, and authors cannot review their own proposals.

**Can I run arbitrary SQL?** No. The API runs only fixed queries that take no parameters.

**What does it cost?** It uses an X-Small warehouse that suspends after 60 seconds idle. A resource monitor caps it at 5 credits and suspends it at 100 %.

**Is it deployed?** No. It is a local demonstration. Configuration for Render and Vercel exists for later but is not used.

## If something goes wrong

- **A Snowflake error banner.** The app shows the real error on purpose. The resource monitor may have suspended the warehouse, or the trial may have ended. Run `make demo` to continue on the labelled fixture.
- **A port already in use.** `make dev` names the port. Stop that process, or set `API_PORT` or `WEB_PORT`.
- **"Sign in to do this" in Ossie Studio.** Validating and comparing need an account. Sign in at `/signin`.
