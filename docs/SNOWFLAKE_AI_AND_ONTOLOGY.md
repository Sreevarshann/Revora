# Snowflake AI and native ontology: what Revora uses and why

Decision record checked against Snowflake's official documentation on 2026-12-15. The sources
are in `docs/RESEARCH_NOTES.md`, rows 34–40 and 51. No Cortex feature was called, enabled or
billed while checking.

## Ontology: Revora's RDF/OWL model is not a Snowflake feature

| | Revora | Snowflake Business Ontology (Horizon Catalog) |
|---|---|---|
| Status | Implemented, tested | **Preview**, rolling out in phases |
| Model | OWL 2 classes and properties (`ontology/revora.ttl`), SHACL shapes, R2RML mappings | A business glossary: Term, Metric, Entity, Dimension and Policy nodes linked to tables and semantic-view metrics |
| Reasoning | A bounded rule reasoner over the RDF graph, run in the FastAPI backend (`docs/ONTOLOGY_REASONING.md`) | Snowflake's documentation says it is not a formal OWL inference engine. No SPARQL, no OWL reasoning |
| Where it runs | The Revora backend (rdflib / pySHACL) | Snowflake |

So Revora does **not** claim that its ontology runs natively in Snowflake. The bridge to Snowflake
is explicit:

- R2RML maps the ontology to the CORE views.
- Ossie concepts carry `iri` links to ontology classes.
- Governed metrics live in native **Semantic Views** (SERVICE_HEALTH_V2, verified in Snowflake).

Business Ontology could later hold the glossary layer, but it is in preview, has no documented
`CREATE` SQL, and its availability on this trial account was not checked. Revora does not
depend on it.

## AI: deterministic engine, Cortex not enabled

The analysis engine is deterministic: it uses graph traversal, metric reconciliation and SHACL
validation, with evidence (edge ids, query ids, SHA-256 of model documents) on every answer. No
model generates answers, and the UI never shows a simulated Cortex response.

| Cortex feature | What it would add | Why it is not enabled |
|---|---|---|
| Cortex Analyst | Natural-language questions over `SERVICE_HEALTH_V2` (semantic views are the recommended source) | Billed per message. Not covered by budgets. Needs the `SNOWFLAKE.CORTEX_USER` or `CORTEX_ANALYST_USER` role. Superseded by Agents |
| Cortex Agents | Orchestration over Analyst and Search, with evidence | Token-billed AI credits plus the cost of each tool. Needs an account-level enablement decision |
| Cortex Search | Retrieval over incident text | **Serving cost accrues continuously while the service is resumed** (per GB-month). Its auto-suspend is in preview, with a 30-minute minimum |
| Managed MCP server | Exposes an Agent to MCP clients | Snowflake recommends exposing an Agent, not `SYSTEM_EXECUTE_SQL`. Revora's own MCP server (`docs/MCP_SERVER.md`) already exposes only bounded, read-only tools |

Each of these is an external, billable integration. Enabling one needs your explicit approval and
a cost cap. It would sit behind the existing provider protocol (`docs/AI_ARCHITECTURE.md`), with
the `REVORA_API_READER` role kept free of Cortex roles. To turn off Cortex Analyst for the
account: `ALTER ACCOUNT SET ENABLE_CORTEX_ANALYST = FALSE` (ACCOUNTADMIN). The model allowlist
parameter `CORTEX_MODELS_ALLOWLIST` is deprecated in favour of model RBAC.
