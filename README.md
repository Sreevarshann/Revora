# Revora — Enterprise Semantic Intelligence

Revora is an ontology and semantic-intelligence platform for enterprise IT operations. It connects a formal **RDF/OWL/SHACL** knowledge model to governed **Snowflake Semantic Views** through **Apache Ossie** portable semantic definitions. It answers operational questions with **evidence-backed AI**: Cortex Agents and Cortex Search, exposed over MCP.

> Status: **Phase 2, data, ontology and semantics.** Snowflake foundation is live; nothing is deployed yet. See [PROJECT_STATE.md](PROJECT_STATE.md).

## What it demonstrates
- **Ontology engineering:** an OWL 2 model of IT operations, SHACL constraints, and W3C R2RML mappings onto Snowflake tables.
- **Apache Ossie:** semantic definitions written to the released 0.1.1 spec, checked with the official validator, imported into Snowflake Semantic Views, and round-trip verified.
- **Snowflake engineering:** Semantic Views, Cortex Search, Cortex Agents, a managed MCP server, least-privilege roles, and cost safeguards.
- **Full stack:** a Next.js + TypeScript frontend (Vercel) and a FastAPI orchestration backend.

## Repository layout (planned)
```
ARCHITECTURE.md          system design
PROJECT_STATE.md         verified status, decisions, open questions
docs/                    design system, roadmap, research notes (with sources)
snowflake/discovery/     read-only discovery SQL
snowflake/batches/       numbered, idempotent SQL batches you run in Snowsight
tools/ossie_check.py     Ossie lint, SQL safety, embed and round-trip diff checks
data/                    (Phase 2) deterministic synthetic data generator
ontology/                (Phase 2) revora.ttl, shapes.ttl, mappings.r2rml.ttl
semantic/                Apache Ossie 0.1.1 YAML (fixtures/ + production models)
backend/                 (Phase 3) FastAPI
frontend/                (Phase 3) Next.js
```

## Data
All data is **synthetic** and produced by a seeded generator. Revora contains no data, schemas, code, prompts or architecture from any employer.

## Security
Credentials are never committed. `.gitignore` excludes `.env*`, private keys, and Snowflake connection files. Snowflake access uses key-pair auth through a least-privilege role.

## License
To be decided before the repository is published.
