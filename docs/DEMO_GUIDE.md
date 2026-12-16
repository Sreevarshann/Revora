# Demo guide (about fifteen minutes)

A technical walkthrough of Revora for an engineering audience. Each step says what to click, what
to point out, and the engineering idea behind it. The demo is read-only and needs no sign-in;
sign in only to show the proposal workflow (step 6).

## Before you start

```bash
make dev     # live Snowflake (needs backend/.env)
make demo    # or: the labelled synthetic fixture, no Snowflake
```

- Open http://127.0.0.1:3000.
- Check the header status. It reads **Snowflake · live** in live mode and names the fixture in demo mode. It never shows one while serving the other.
- **Guided** mode (top bar) adds plain-language leads. **Expert** shows the formal terms first. Pick one for your audience.
- The optional guided tour (the invitation banner, or the **?** button) covers the same story in about two minutes.

The story in one sentence: *one live dataset, given one shared meaning by three technologies:
an ontology models it, Ossie defines its metrics, and Snowflake governs and proves them.*

## 1. Overview: one dataset, three technologies (1 min)

- Open **Overview**. The panel *Three technologies, one shared meaning* has one pillar per technology, each with live facts:
  - **Ontology:** classes and triples.
  - **Ossie:** models and round-trip passes.
  - **Snowflake:** governed metrics and agreement with CORE.
- The journey strip asks four questions in order: Discover → Model → Define → Govern. The rest of the demo answers them.

## 2. Ontology Lab: how is the business modelled? (5 min)

Open **Ontology → Ontology Lab**. It has six numbered concepts. Each one gives a short explanation, a live demo, and expandable evidence.

1. **Classes and inheritance.**
   - Pick a class in the tree. Abstract classes have a dashed marker.
   - The detail panel shows the inheritance chain, the instance count, and the properties inherited from parents.
   - Open *The OWL declaration* to see the real Turtle from `ontology/revora.ttl`.
2. **Properties.**
   - Each property card shows its domain → range, its inverse and whether it is transitive, plus how many live links use it.
   - *Point:* the schema constrains what relationships can mean.
3. **RDF triples.**
   - Choose an entity, for example an application.
   - Its facts appear as subject–predicate–object rows. Toggle **Turtle** to see the same facts as RDF.
4. **OWL reasoning.**
   - Asserted facts appear next to inferred ones.
   - Expand an inferred fact to see its proof: the OWL 2 RL rule and the premises it used.
   - *Point:* nothing is a black box. The reasoner is a bounded RL subset and says so in its profile.
5. **SHACL.**
   - The live graph conforms. Under **Break a rule**, pick a scenario, for example *An application loses its owner* or *An incident gets an unknown severity*.
   - Revora changes a copy of the live graph and shows the removed and added triples. pySHACL then returns exactly one violation, together with *the shape that caught it*.
   - *Point:* validation is real and specific. The live data is never changed.
6. **Traversal and impact.**
   - Choose an incident. The Lab follows typed relationships to the affected applications, resources and departments.
   - Every path carries edge evidence, and *How the impact is calculated* explains the counts.

Optional: **Explorer** shows the whole graph and shortest paths, and **Impact** gives the full incident analysis.

## 3. Ossie Studio: how are the metrics defined? (3 min)

- **Ossie Studio:** open `SERVICE_HEALTH_V2`. Walk through its datasets, dimensions, relationships, metrics and YAML, then run validation (the official 0.1.1 JSON Schema plus Revora's checks).
- **Compare:** compare two versions. The semantic diff classifies each change as added, removed or modified, and flags breaking changes.
- **Round trip:** the Snowflake export → import results, 11/11 for the fixture model.

## 4. Interoperability: the metric limitation and its fix (2 min)

Open **Ossie Studio → Interoperability**.

- **1 · The problem and the fix.** Choose **Table-scoped (original SERVICE_HEALTH)** and press Play. The metric is defined, exported with `SYSTEM$READ_OSSIE_YAML_FROM_SEMANTIC_VIEW`, imported with `SYSTEM$CREATE_SEMANTIC_VIEW_FROM_OSSIE_YAML`, and then cannot be queried: it came back as a vendor extension, not a native metric. Switch to **Model-level (Revora's approach)**. The same metric comes back as a native `DERIVED_METRIC` and returns the same value.
- **2 · Execution evidence.**
  - Show the round-trip test rows read live from `GOVERNANCE.OSSIE_RT_TEST_LOG`.
  - Show the metric's YAML in Git next to Snowflake's own export.
  - Show the live agreement check.
- **3 · Scope.** Read out what is claimed and what is not.
  - *Point:* interoperability is proven for the tested patterns. Revora never claims universal lossless conversion.

## 5. Snowflake journey: does Snowflake agree? (3 min)

Open **Snowflake → Journey**. Pick a metric; *unresolved critical incidents* is the default.

Eight stages follow it end to end:

1. **Source tables:** the tables the backend found.
2. **Data contract:** the columns the metric needs.
3. **Ontology mapping:** the R2RML coverage, with verified and candidate columns.
4. **Semantic definition (Apache Ossie):** the Ossie expression, marked identical to Snowflake's export.
5. **Native Snowflake Semantic View:** `SERVICE_HEALTH_V2`.
6. **Governed metric value:** the value from `SEMANTIC_VIEW(… METRICS …)`.
7. **Reconciliation against CORE:** the same value computed by fixed SQL on the source, with an *agree* or *differ* result.
8. **Query evidence and provenance:** the Snowflake query IDs and timestamps.

*Point:* governed definitions are reconciled against the source, not trusted blindly.

## 6. Trust centre and security (1 min)

- **Trust centre:** governance checks, including whether all eight governed metrics agree with CORE, plus the status of the SHACL shapes and the Ossie models.
- To mention:
  - The backend uses a read-only Snowflake service identity, never an admin role, and runs only fixed, parameterless queries.
  - JWTs are verified against the Supabase JWKS.
  - Roles come only from a server-controlled claim.
  - The browser never holds a token.
- Signed in as an editor, you can **Propose** a model change. It is stored append-only in Supabase under row-level security. A different administrator account reviews it, because authors cannot review their own proposals.

## If something goes wrong

- **A Snowflake error banner:** the real error is shown on purpose. The warehouse may be suspended by the resource monitor, or the trial may have ended. Restart with `make demo` to continue on the labelled fixture.
- **A port is already in use:** `make dev` names the port. Stop that process, or set `API_PORT` / `WEB_PORT`.
