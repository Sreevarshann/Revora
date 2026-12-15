# Demo guide (about ten minutes)

For an engineering leader evaluating Revora. Each step names what to click, what to notice, and
the engineering point behind it. The demo works anonymously (read-only). Sign in only to show the
proposal workflow.

## 1. Overview: one number, three ways (2 min)

- Open **Overview**. The source chip says *Live · Snowflake* or *Fixture (synthetic)*. It never
  shows one while serving the other.
- The incident summary (5 / 4 / 1 / 2 / 1 / 1 / 1 / 2) is computed by fixed SQL on `CORE`.
- The **native check** reads the same eight metrics from the Semantic View `SERVICE_HEALTH_V2`
  (`SEMANTIC_VIEW(… METRICS …)`) and shows *agree* or *differ*, with the Snowflake query ID.
  - Point: governed metric definitions are reconciled against the source, not trusted blindly.

## 2. Intelligence: evidence-backed answers (2 min)

- Pick an open incident and run the impact analysis: affected applications, departments, and
  the path that connects them.
- Expand the evidence. Every hop names its edge id and source row.
  - Point: deterministic and auditable. No model generates the answer, and Cortex is deliberately
    not enabled (cost; see `docs/SNOWFLAKE_AI_AND_ONTOLOGY.md`).

## 3. Ontology Explorer and Model Bridge (2 min)

- **Explorer:** search an application, open its neighbourhood, and ask for the shortest path to
  a department.
- **Model Bridge:** the same concepts as OWL classes, R2RML-mapped Snowflake columns and Ossie
  metrics, side by side.
  - Point: the RDF/OWL model is real (SHACL-validated, with a bounded reasoner), and it runs in
    Revora. Snowflake's Business Ontology is a preview glossary, not an OWL engine, and Revora
    says so.

## 4. Ossie Studio: change management for semantics (3 min)

- Open `semantic/service_health_v2.ossie.yaml` and run **Validate** (the official 0.1.1 schema
  plus Revora's checks).
- **Model Compare:** V1 against V2. The semantic diff shows metrics moved from table scope to
  vendor extensions. That is the interoperability issue documented in
  `docs/SERVICE_HEALTH_V2_MIGRATION.md`, so there is no claim of universal lossless conversion.
- Signed in as an editor: **Propose** a draft. It is stored in Supabase, append-only, under
  row-level security.
- Signed in as an administrator: **Review** it. Authors cannot approve their own proposals, and
  the browser never changes Snowflake.

## 5. System and security (1 min)

- **System:** data source, constraints, data contract.
- Things to mention:
  - The backend uses a read-only Snowflake service user with no admin roles.
  - JWTs are verified against the Supabase JWKS (cached for at most 10 minutes).
  - Roles come only from a server-controlled claim.
  - The browser never holds a token.
  - Production refuses unsafe configuration.
  - There is a 5-credit resource monitor.

## If something fails during the demo

- **First request is slow:** Render's free instance was asleep. Wait about a minute.
- **Snowflake error banner:** the real error is shown on purpose. The resource monitor may have
  suspended the warehouse. The demo can continue locally in fixture mode (`make backend-fixture`).
