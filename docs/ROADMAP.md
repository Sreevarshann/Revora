# Revora — Implementation Roadmap

Each phase ends with an exit check that can be demonstrated. No phase starts before the previous one's exit criteria are met and you have approved it.

## Phase 1 — Foundation (current)
- [x] Local environment inventory
- [x] Workspace + secrets-safe `.gitignore`
- [x] Research on Ossie and Snowflake capabilities, with sources
- [x] Architecture, design system, roadmap, state docs
- [x] Account verified by you in Snowsight (region AWS_US_WEST_2, version 10.44.101)
- [x] Update the architecture with the confirmed schemas and warehouse
- [ ] `git init` (local only) after you approve the architecture

**Exit:** account capabilities confirmed, and you approve the architecture.

## Phase 2 — Data, ontology and semantics (no AI credits needed)
_Status: in progress. Done by you in Snowsight: warehouse, database, 7 schemas, CORE seed data, 16 relationships, SERVICE_HEALTH Semantic View, Ossie export/import tested. Step 002 (metric round-trip fix) prepared._
1. Install tooling: Snowflake CLI (`snow`), project `uv` environment (rdflib, pyoxigraph, pySHACL, snowflake-connector-python, FastAPI), and pinned Apache Ossie validator.
2. Infrastructure SQL (`snowflake/ddl/`) is reviewed by you, then run: warehouse with safeguards, resource monitor, budget, roles, `REVORA_DB` schemas, key-pair service user.
3. Synthetic data generator with planted storylines, then load into `RAW`, then `CORE` + `KG_NODES`/`KG_EDGES`.
4. `revora.ttl`, `shapes.ttl`, `mappings.r2rml.ttl`, then build the RDF projection and the SHACL report locally.
5. `it_ops.ossie.yaml` (0.1.1), then official validation, then `SYSTEM$CREATE_SEMANTIC_VIEW_FROM_OSSIE_YAML`, then the round-trip diff.
6. An OWL ↔ Ossie ↔ column consistency check (CI test).

**Exit:** a Semantic View query reproduces the planted cost spike, SHACL finds the planted violation, and the Ossie round-trip diff is clean.

## Phase 3 — Backend + frontend core
FastAPI endpoints (graph, ontology, Ossie, semantic query, SHACL). Next.js app with the design-system tokens, then the **Explore** (graph canvas) and **Model** (Ontology Lens) screens on live data.

**Exit:** you can navigate from a cost spike to the resources, applications, teams and incidents involved, entirely from live Snowflake data.

## Phase 4 — Evidence-backed AI (requires Cortex AI enabled on the account)
Cortex Search service over incident narratives. Cortex Agent with semantic-view, search and graph-path tools. **Investigate** screen with the Evidence Rail. Measure real token and credit use per investigation.

**Exit:** the vertical-slice question is answered, every claim links to reproducible evidence, and the cost per investigation is measured.

## Phase 5 — MCP, governance, deployment
Snowflake-managed MCP server (read-only SQL forced), Revora ontology MCP tools, and the **Govern** screen. Optional Business Ontology linkage if the account has it. Backend hosting, Vercel deployment, GitHub repo + CI (validator, SHACL, tests, gitleaks).

**Exit:** a public demo URL, with green CI and no secrets in history.
