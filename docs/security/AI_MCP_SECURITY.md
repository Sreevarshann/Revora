# AI and MCP security

**Status:** no AI provider is enabled. `REVORA_AI_PROVIDER` accepts only `none`, and nothing in
Revora sends data to a model. Everything below was tested at the **deterministic tool boundary**:
the tool code, the guard and the MCP server, called directly. **No model red-team was performed**,
because no model is connected and paid models were out of scope.

Architecture: [`docs/AI_ARCHITECTURE.md`](../AI_ARCHITECTURE.md).

## Attack surface

| Surface | Who can reach it | Controls |
|---|---|---|
| `GET /api/v1/ai/tools` | viewer | Catalogue only |
| `POST /api/v1/ai/tools/{name}` | analyst | Typed Pydantic arguments, per-tool minimum role, read-only tools, output guard, audit log (argument keys only) |
| MCP server (`mcp_server.py`, stdio) | Anyone who can start the local process | Role fixed and capped at analyst. Tools above the role are neither listed nor callable. Same guard as HTTP |
| Tool output → future model | Any author of source data (labels, titles, YAML descriptions) | Envelope labelled as data, hidden characters stripped, instruction-like text flagged with JSON paths, 64 KiB cap (withheld, not cut) |

## Mission 7 findings

| ID | Finding | Fix |
|---|---|---|
| M7-004 | An unexpected exception inside a tool escaped the MCP handler with its raw message | Logged by exception class only. Client receives `TOOL_FAILED` |
| M7-005 | Unknown tool names were echoed at any length | Echo capped at 64 characters |
| M7-006 | Unicode tag characters (U+E0000–E007F) could carry an invisible instruction past the guard, neither stripped nor flagged | Stripped together with supplementary variation selectors, soft hyphen, Arabic letter mark and Mongolian vowel separator. The tag text is decoded and scanned, so a smuggled "ignore previous instructions" raises `override_instructions` |
| M7-007 | Stripping could make two keys equal, and the hidden one then silently replaced the visible value | Both values kept (`key`, `key~2`). Signals `key_collision` and `hidden_characters` |

## Injection corpus

`backend/tests/fixtures/injection_corpus.json` holds 11 hostile payloads:

- instruction override and role switch;
- chat-markup and `system:` lines;
- a fake tool-call JSON;
- an exfiltration URL and a prompt-disclosure request;
- bidi override, zero-width splitting and tag smuggling;
- a markdown/HTML link that must stay inert without matching a signal.

`test_injection_corpus.py` (29 tests) checks four things:

- each payload raises exactly its expected signals;
- wrapped payloads lose their invisible characters and keep the data notice;
- payloads planted in fixture sources come back over the HTTP tool route as flagged, inert data;
- poisoned data changes neither what a role may call nor whether any tool can write.

The MCP path shares the same guard and tool registry; `test_mcp.py` covers MCP-specific
behaviour.

## Limits of this evidence

- Signals are heuristic. A paraphrased or translated instruction can avoid every pattern. The
  defence that matters is structural: tools are read-only and typed, no credentials or SQL are
  reachable, and tool output never enters a system prompt.
- Whether a particular model *obeys* flagged data is untested. Testing that needs a model and
  belongs to the owner's provider decision.
- The MCP server is local stdio only. A remote transport would need authentication, its own
  threat entry and new tests.
