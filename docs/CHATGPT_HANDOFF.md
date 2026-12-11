This is a Revora engineering handoff prepared by Claude Code.

It is written for the project owner to share with ChatGPT or another reviewer. Nobody has contacted ChatGPT; this is only a document.

**Revora** is an independent portfolio project built on synthetic IT-operations data:
- an RDF/OWL ontology,
- Apache Ossie 0.1.1 semantic models,
- Snowflake Semantic Views,
- a FastAPI backend and a Next.js frontend.

The public repository is https://github.com/Sreevarshann/Revora, on branch `main`.

**Where it stands:** overall completion is about **60%**. The estimate at the start of this round of work was **~50%**. These are judgements; the evidence behind them is in `docs/LOCAL_ENGINEERING_COMPLETION.md`.

| Area | Estimate |
|---|---|
| Local software | ~85% |
| Security / readiness | ~70% |
| Live Snowflake | ~25% |
| Production deployment | ~15% |

**What exists and is tested locally (fixture data, not Snowflake):**
- **Security baseline:** OIDC bearer authentication with roles viewer < analyst < semantic_model_editor < administrator. Bounded inputs, a YAML pre-scan and token-bucket rate limits.
- **Ontology:** ontology v0.2.0 with a bounded reasoner that implements a named OWL 2 RL subset, not OWL 2 DL. Every inference carries an explanation.
- **Validation:** SHACL validation with size and time caps, and an R2RML bridge.
- **Ossie proposals:** immutable proposed versions of Ossie models, with diff and export. They are stored in memory, and nothing is ever applied.
- **Data checks:** an executable data contract (checks Q001–Q013) and a dry-run ingestion check that writes nothing.
- **Explainable intelligence:** answers list the paths behind them, the calculations and any missing inputs.
- **AI boundary:** no model provider is enabled. Six typed, read-only tools return their output wrapped as untrusted data. A stdio MCP server on the official SDK (`mcp` 2.3.0) exposes the same tools.
- **Quality:** 352 backend tests and 44 web tests, including property-based and fuzz tests. CI pins actions to commit SHAs and publishes SBOMs.

**What is not done:**
- **Live Snowflake.** The Ossie round trip was verified 11/11, but the V2 rehearsal is blocked by a role privilege. No service user exists, so the application has never queried real Snowflake tables.
- **Sign-in.** There is no browser sign-in because no identity provider has been chosen.
- **Branch protection** on `main` is off.
- **Container images** have been written but not built.
- **Deployment.** Nothing is deployed.
- **UI work.** The UI clarity redesign and the end-to-end test mission are still queued.

**Next three priorities:**
1. Verify live Snowflake, with the owner's approval. Fix the V02 privilege, create a read-only service user, then run the contract, quality and repository checks against real tables.
2. Choose an identity provider, implement BFF sign-in with Authorization Code + PKCE, and enable branch protection.
3. Run the queued UI clarity redesign (wire Studio to proposals; add quality and dry-run views), then the end-to-end user journeys A–J.

All data is synthetic. No employer's confidential material was used.
