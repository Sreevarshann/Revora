This is a handoff about Revora, prepared by Claude Code for the project owner to paste into ChatGPT. (The sprint brief asked for it to open "I'm Codex speaking to ChatGPT about Revora", but no Codex agent did this work, so the message says who actually did.)

**Revora** is a synthetic-data portfolio project: an ontology plus Apache Ossie 0.1.1 plus Snowflake Semantic Views, with a FastAPI backend and a Next.js frontend for IT-operations semantic intelligence.

**Done in this sprint (local only, 5 commits, not pushed; no GitHub repo exists yet):**
- A read-only FastAPI backend with two data sources. The Snowflake source uses key-pair auth and bounded queries. The fixture source is labelled synthetic data and is refused in production.
- An rdflib ontology engine: hierarchy validation, cycle detection, evidence-carrying edges, a bounded neighbourhood and explained shortest paths. There is no OWL reasoner.
- A Next.js workspace:
  - An Ontology Explorer (React Flow) with search, filters, expand/collapse, focus, paths and an evidence inspector.
  - An Ossie Studio with a library, comparison by change class (formatting, semantic, portability, metric loss, vendor, unknown) and a round-trip lab. Import is disabled.
  - Explainable intelligence views: incident impact, application health and department exposure.
- Credential-free CI, written but never run on GitHub.

**Tests and checks run locally:**
- Backend: 61 tests pass. Ossie checker: 25 pass. Web: 29 pass, including an axe check.
- mypy --strict, ruff, eslint, tsc, `next build`, the OpenAPI drift check, and pip/npm audits are all clean.

**Not verified:**
- The backend has never queried Snowflake.
- SERVICE_HEALTH_V2 is blocked at V02: SYSADMIN lacks the privilege to create a semantic view in REVORA_DB.QUALITY. V03–V05 and Section D have not run.
- No SHACL, R2RML, Cortex or MCP work yet.

**Estimate:** about 50% complete, up from 29% at the start of the sprint.

**Questions for your review:**
1. Is the classification of Ossie round-trip differences (the "metric loss" rule versus "semantic") sound?
2. Is resolving unverified column names from candidate lists, reported at `/system/contract`, an acceptable way to bridge until live verification?
3. What order would you suggest for the next steps: V2 verification, live backend connection, SHACL/R2RML, then the Cortex AI layer?
