# AI architecture (provider-neutral, not enabled)

**Status:** no AI provider is enabled, and nothing in Revora sends data to a model. There is no
chat UI. This document describes the boundary a future assistant would have to use. It does
**not** claim that an agent works.

Code: `backend/src/revora_api/ai/` (`provider.py`, `tools.py`, `guard.py`) and `api/ai.py`.
Tests: `backend/tests/test_ai.py`.

## Provider

`Provider` is a protocol. Its only implementation is `UnavailableProvider`, which raises 503
`AI_UNAVAILABLE`. `REVORA_AI_PROVIDER` accepts only `none`, and any other value fails at
startup. Enabling Snowflake Cortex, Anthropic, OpenAI or a local model is an external and
possibly paid integration that needs explicit approval, a data-handling review and a new
implementation behind the same protocol.

## Tools

| Tool | Min role | Wraps | Limits |
|---|---|---|---|
| `search_entities` | viewer | entity graph search | query ≤ 100 chars, ≤ 20 results |
| `incident_impact` | viewer | `services/intelligence.py` | graph depth from settings; `evidence` lists the edge ids per purpose and each edge once with its statement and sources (Mission 6; previously omitted) |
| `application_health` | viewer | same | same |
| `department_exposure` | viewer | same | same `evidence` block |
| `ontology_inferences` | viewer | bounded reasoner | ≤ 50 facts, `rdf:type` excluded |
| `data_quality` | analyst | data contract checks | failing checks only |
| `ontology_classes` | viewer | asserted class hierarchy (`ontology/revora.ttl`) | classes only, sorted |
| `relationship_path` | viewer | `EntityGraph.shortest_path` + `explain` (same as `GET /api/v1/graph/path`) | depth ≤ 6 and the graph setting; each step carries its edge id and source evidence |
| `semantic_models` | viewer | Ossie model library | names, datasets, metric names and the SHA-256 of each document |
| `metric_definition` | viewer | one metric in one library model | exact expressions and the `dataset.field` references they read; `executed: false`, no value is computed |

### Evidence in tool output

Tools that support an answer say where it came from, so an answer built on them can be traced:

- `relationship_path` returns each edge's `evidence` (relationship-table row or foreign key) and
  states its method: breadth-first search over asserted edges, not OWL reasoning.
- `metric_definition` and `semantic_models` return the model id, origin and SHA-256, so a
  citation can be checked against the exact document.
- `ontology_inferences` names the rule behind each inferred fact; inferred facts are never mixed
  with asserted ones.

No tool output claims to be model-generated: there is no model, and every tool is deterministic.

All tools are read-only. There are no SQL, write, delete or network tools, and a test fails if
one is added under such a name. Argument models reject unknown keys (`extra=forbid`). Entity
ids must look like `Class:id`. The route requires the analyst role, and each tool's own minimum
role is checked on top of that.

## Untrusted content

Entity labels, incident titles, relationship rows and Ossie descriptions can contain text
written by anyone. Every tool result is:

1. cleaned of bidirectional-override, zero-width and control characters;
2. scanned for instruction-like text (`override_instructions`, `role_switch`, `prompt_markup`,
   `prompt_disclosure`, `tool_call_injection`, `exfiltration`, `hidden_characters`), reported
   in `signals` with JSON paths;
3. wrapped in an envelope whose `notice` labels it as data;
4. withheld entirely (`truncated: true`, `untrusted_data: null`) above
   `REVORA_AI_MAX_TOOL_OUTPUT_BYTES` (default 64 KiB), rather than cut mid-value.

Each call is written to the `revora.audit` log with the tool, the subject, the argument *keys*
(never their values), the signals and whether the output was truncated.

**Detection is a heuristic aid, not the defence.** The defence is structural: read-only typed
tools, role checks, no credentials or write paths reachable from a model, and tool output that
never enters a system prompt. Tests plant hostile labels and incident titles in the fixture and
check that they come back as inert, flagged data.

## Endpoints

- `GET /api/v1/ai/status` (viewer): `available: false`, the reason, the tool count and the policy.
- `GET /api/v1/ai/tools` (viewer): the catalogue with each tool's JSON Schema.
- `POST /api/v1/ai/tools/{name}` (analyst): runs one tool **directly, with no model involved**,
  so reviewers can see exactly what a model would receive.

## Not done

- There is no model integration, conversation memory or rate limiting of model calls; rate
  limiting is M11.
- There is no evaluation of model behaviour, because there is no model.
