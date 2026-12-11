# Research Notes — Phase 1 (checked 2026-12-10)

These are facts the architecture depends on. **C** = confirmed in an official source (URL given). **NC** = not confirmed, so don't build on it until it is verified in our account.
Docs were read through a summarising fetch tool, so exact wording is paraphrased. Re-check syntax against the linked page before running anything.

## Apache Ossie

| Fact | Status | Source |
|---|---|---|
| Apache Ossie (Incubating) is the renamed Open Semantic Interchange (OSI). It entered the Incubator on 2026-06-22 and is Apache-2.0 licensed | C | https://incubator.apache.org/projects/ossie.html , https://ossie.apache.org/updates/ossie-enters-apache-incubator/ |
| The latest *released* spec version is **0.1.1** (2025-12-11). No Apache release has been published yet ("No release yet") | C | https://github.com/apache/ossie/blob/main/core-spec/spec.md , https://ossie.apache.org/downloads/ |
| `main` holds draft **0.3.0.dev0** with breaking changes: the `semantic_model` wrapper is removed and `custom_extensions` is renamed `nonportable_extensions` | C | same spec.md |
| Format is YAML or JSON with a JSON Schema. Datasets (`source`, `primary_key`, `fields`), relationships (`from`/`to`/columns, ManyToOne by default), metrics, and expressions per dialect | C | same spec.md |
| Python validator `validation/validate.py`. Python SDK with Pydantic v2 models | C | https://github.com/apache/ossie/tree/main/validation |
| The SDK is published on PyPI | NC | |
| The `ossie-converters` repo includes `snowflake`, `dbt`, `owl`, `shacl`, `rdfs` and `linkml` folders and has no releases | C | https://github.com/apache/ossie-converters |
| What the OWL and SHACL converters do and how complete they are | NC | |
| Draft ontology layer: concepts can carry an `iri` pointing to an RDF/OWL vocabulary | C | https://github.com/apache/ossie/blob/main/ontology/ontology.md |

## Snowflake and Ossie interoperability

| Fact | Status | Source |
|---|---|---|
| `CALL SYSTEM$CREATE_SEMANTIC_VIEW_FROM_OSSIE_YAML('<db>.<schema>', $$yaml$$)`. Preview, open to all accounts. Only Ossie **0.1.1** is supported. Fields with no SNOWFLAKE or ANSI_SQL dialect are skipped silently | C | https://docs.snowflake.com/en/sql-reference/stored-procedures/system_create_semantic_view_from_ossie_yaml |
| `SELECT SYSTEM$READ_OSSIE_YAML_FROM_SEMANTIC_VIEW('<db>.<schema>.<view>')` exports to 0.1.1 and drops labels, data types and ASOF/RANGE relationships | C | https://docs.snowflake.com/en/sql-reference/functions/system_read_ossie_yaml_from_semantic_view |
| `..._OSI_YAML` function names are deprecated | C (create) / NC (read) | https://docs.snowflake.com/en/sql-reference/stored-procedures/system_create_semantic_view_from_osi_yaml |
| dbt 1.12+ reads Ossie 0.1.0 and 0.1.1 files | C | https://docs.getdbt.com/docs/build/ossie-semantic-models |

## Snowflake capabilities

| Capability | Status | Key facts | Source |
|---|---|---|---|
| Semantic Views | GA (CREATE); `CREATE OR ALTER` is Preview | `CREATE SEMANTIC VIEW ... TABLES RELATIONSHIPS FACTS DIMENSIONS METRICS`; queried with `SEMANTIC_VIEW(...)` | https://docs.snowflake.com/en/sql-reference/sql/create-semantic-view |
| Business Ontology (Horizon Catalog) | Preview, rolling out in phases (sources disagree: public vs private) | A glossary: Term/Metric/Entity/Dimension/Policy nodes linked to tables and semantic-view metrics. Domain-level privileges. **No OWL/SPARQL**. No CREATE SQL is documented | https://docs.snowflake.com/en/user-guide/snowflake-horizon/business-ontology |
| Cortex Analyst | Being superseded by Agents (2026-08-28) | Per-message billing when called standalone. Regional, with cross-region fallback | https://docs.snowflake.com/en/user-guide/snowflake-cortex/cortex-analyst |
| Cortex Search | Available (GA status of the whole feature: NC) | Costs: refresh warehouse + embedding tokens + **serving per GB-month while resumed** | https://docs.snowflake.com/en/user-guide/snowflake-cortex/cortex-search/cortex-search-overview |
| Cortex Agents | GA 2025-11-04 | `CREATE AGENT ... FROM SPECIFICATION $$yaml$$`; REST `agent:run`; token billing plus the cost of each tool | https://docs.snowflake.com/en/sql-reference/sql/create-agent |
| Snowflake Intelligence → **Snowflake CoWork** | GA | Renamed | https://docs.snowflake.com/en/user-guide/snowflake-cortex/snowflake-intelligence |
| Managed MCP server | GA 2025-11-04 | `CREATE MCP SERVER ... FROM SPECIFICATION`. Tools: CORTEX_AGENT_RUN, CORTEX_SEARCH_SERVICE_QUERY, CORTEX_ANALYST_MESSAGE, SYSTEM_EXECUTE_SQL, GENERIC. OAuth or PAT. `CORTEX_MCP_SERVER_FORCE_SQL_EXEC_READ_ONLY` | https://docs.snowflake.com/en/user-guide/snowflake-cortex/cortex-agents-mcp |
| Cross-region inference | — | `CORTEX_ENABLED_CROSS_REGION` is set by ACCOUNTADMIN. Default `ANY_REGION` for organisations created after 2026-03-09 | https://docs.snowflake.com/en/user-guide/snowflake-cortex/cross-region-inference |

## Trial and cost

| Fact | Status | Source |
|---|---|---|
| **AI features are disabled by default on self-service trials.** Adding a payment method enables them without ending the trial | C | https://docs.snowflake.com/en/user-guide/admin-trial-account |
| A 120-day student trial with $400 of usage exists (signup link `?trial=student`) | C (exists) / NC (your exact terms) | https://signup.snowflake.com/?trial=student |
| A 10-credit/day AI cap for accounts with no payment method | NC | — |
| Resource monitors cover **warehouses only**. Budgets cover AI_SERVICES and serverless (they notify by default) | C | https://docs.snowflake.com/en/user-guide/resource-monitors , https://docs.snowflake.com/en/user-guide/budgets |
| An X-Small Gen1 warehouse costs 1 credit/hour, billed per second with a 60s minimum. `AUTO_SUSPEND` defaults to 600s | C | https://docs.snowflake.com/en/user-guide/warehouses-overview |
| Usage views: `ACCOUNT_USAGE.CORTEX_AGENT_USAGE_HISTORY`, `CORTEX_SEARCH_SERVING_USAGE_HISTORY`, `CORTEX_AI_FUNCTIONS_USAGE_HISTORY`, `METERING_DAILY_HISTORY`, `WAREHOUSE_METERING_HISTORY` | C | https://docs.snowflake.com/en/sql-reference/account-usage |
| Edition requirements per feature; whether Semantic Views or MCP servers have a standalone cost | NC | — |


## Security references (checked 2026-12-11)
- OWASP ASVS: the current stable release is **5.0.0** (May 2025), replacing 4.0.3. <https://asvs.owasp.org/>, <https://github.com/OWASP/ASVS/releases>
- OWASP API Security Top 10, 2023 edition. <https://owasp.org/API-Security/editions/2023/en/0x11-t10/>

## MCP Python SDK (checked 2026-12-11)
- PyPI `mcp` **2.3.0** (requires Python ≥ 3.10, repository `modelcontextprotocol/python-sdk`), docs at https://py.sdk.modelcontextprotocol.io/ ("v2, the current stable release line").
- 2.x breaking changes that matter here: `FastMCP` was renamed to `MCPServer` (`mcp.server.fastmcp` removed); the low-level `Server` takes handlers as constructor kwargs (`on_list_tools`, `on_call_tool`) with `(ctx, params)` signatures instead of decorators; the SDK does **not** validate tool arguments against `input_schema`; exceptions in low-level handlers become JSON-RPC `-32603` errors, not `is_error` results; Python field names are snake_case (`input_schema`, `is_error`, `structured_content`); `create_connected_server_and_client_session` was removed in favour of `mcp.Client(server)`.
- Verified by installing 2.3.0 in an isolated environment and inspecting signatures: `Server.__init__(name, *, version, instructions, on_list_tools, on_call_tool, …)`, `Server.run(read_stream, write_stream, initialization_options)`, `Server.create_initialization_options()`, `mcp.server.stdio.stdio_server`, `mcp.Client(server | StdioServerParameters, *, read_timeout_seconds, …)`, `Client.call_tool(name, arguments)`, and `ToolAnnotations(read_only_hint, destructive_hint, idempotent_hint, open_world_hint)`.
