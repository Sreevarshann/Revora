# Ossie model proposals

Studio edits become **immutable proposed versions**. A proposal is never applied: nothing here
writes to Snowflake, to the semantic view, or to Git. Model imports stay disabled.

Code: `backend/src/revora_api/ossie/proposals.py`, `backend/src/revora_api/api/semantic.py`.
Tests: `backend/tests/test_proposals.py`.

## Endpoints

| Method and path | Role | Behaviour |
|---|---|---|
| `POST /api/v1/semantic/proposals` | Semantic model editor | Body: `base_id` (a library model id, or `prop_…` to build on a proposal), `yaml` (≤ 256 KiB), `message` (≤ 500 chars, no control characters). Returns 201 for a new proposal, or 200 with `created=false` if the same parent already has an identical proposal |
| `GET /api/v1/semantic/proposals?model=` | Viewer | History, oldest first, optionally limited to one root library model, plus capacity and usage |
| `GET /api/v1/semantic/proposals/{id}` | Viewer | The proposal with its YAML and full validation report |
| `GET /api/v1/semantic/proposals/{id}/diff` | Viewer | Structural diff against the parent, with totals by kind |
| `GET /api/v1/semantic/proposals/{id}/export` | Viewer | The exact YAML as `application/yaml`, with `Content-Disposition: attachment`, `X-Content-SHA256` and `Cache-Control: no-store` |

There are no PUT, PATCH or DELETE routes. A further edit is a new proposal whose parent is the
previous one, and `generation` counts the depth.

## What is checked before a proposal is stored

1. The untrusted-YAML pre-scan: no anchors, aliases or tags, and nesting depth ≤ 64 (400).
2. The base must exist (404). A text identical to its parent is refused (400).
3. Validation against the pinned Ossie 0.1.1 schema and the Revora lint. Any error → 422
   `PROPOSAL_INVALID` with up to 20 errors, and nothing is stored. Warnings are allowed and kept.
4. The author is the authenticated principal's `subject`; it is never taken from the request.
   Creation is written to the `revora.audit` log (`proposal_created`).

## Integrity

Each proposal records the SHA-256 of its own text and of its parent's text. If a library parent
changes after the proposal was made (for example, the Git file was edited), the diff endpoint
returns 409 `PARENT_CHANGED` instead of diffing against text the proposal was not based on.
The proposal itself stays readable and exportable.

## Diff kinds

`semantic`, `metric_loss`, `portability`, `vendor`, `unknown`, `formatting`, and, since M6,
`documentation` (description or `ai_context` text changed; what can be queried is unchanged).
Before M6, a description-only edit showed up as "no changes".

## Storage, honestly

By default, proposals live in **bounded process memory** (`REVORA_MAX_PROPOSALS`, default 500).
They are lost on restart and are not shared between workers. When the store is full, it returns
503 `PROPOSAL_STORE_FULL` rather than evicting anything silently.

### Optional local log (development and test)

Set `REVORA_PROPOSALS_PATH` (for example `.data/proposals.jsonl`, under the ignored
`backend/.data/`) to keep proposals across restarts. The API's `storage` field then reads
"local append-only log"; the file path itself is never returned.

- **Write-ahead.** A proposal is appended and `fsync`ed before it becomes visible, so an
  acknowledged proposal is on disk.
- **Append-only.** There is still no update or delete; an identical resubmission is not appended
  twice.
- **Tamper-evident.** Each JSON line carries `record_sha256` over all of its other fields and
  `prev_record_sha256` linking it to the line before (the first links to 64 zeros). On start, the
  log is re-verified: record checksums, the chain, the text SHA-256, unique ids, and that every
  parent proposal precedes its child. Any failure raises `ProposalLogCorrupt` and the API does not
  start, rather than serving a history that may have been altered. A log holding more than
  `REVORA_MAX_PROPOSALS` records is also refused.
- **Failed writes (Mission 6).** If a write or `fsync` fails, the file is cut back to its previous
  size and the request gets 503 `PROPOSAL_STORAGE_FAILED`; nothing was stored and a retry is safe.
  If even the cut-back fails, the store refuses further writes until it is restarted.
- **Interrupted writes (Mission 6).** A crash mid-append leaves an unterminated last line. That
  record was never acknowledged, so on start it is moved to `proposals.jsonl.torn-<time>` and the
  log is cut to its last complete line, with a warning in the log. A complete record that only lost
  its newline is kept and verified like any other, so this path cannot hide an edited record.
- **Other writers (Mission 6).** Appends take an exclusive POSIX `flock` and check that the file is
  the size this process last left it. If another process appended, or the file was cut, the write
  is refused with 409 `PROPOSAL_LOG_CONFLICT` instead of forking the hash chain. New log files are
  created with mode `0600`.
- **Limits.** This is tamper-*evident*, not tamper-proof: anyone who can rewrite the file can
  recompute the checksums, and removing whole records from the end cannot be detected without an
  external anchor. It is still one log per process: a second process is detected and refused, not
  supported. Production refuses the setting (`REVORA_ENV=production` fails validation).

### Stale edits (Mission 6)

`POST /api/v1/semantic/proposals` accepts an optional `base_sha256`: the SHA-256 of the base text
the editor started from. If the base has changed since (for example, the Git model was updated
while the edit was open), the request is refused with 409 `BASE_CHANGED`, so a proposal never
records a parent its author did not see. Studio always sends it. Proposals themselves are
immutable, so two editors proposing on the same base create two sibling proposals; that is
branching, not a conflict.

Durable production storage still needs a decision first: a Git branch per proposal, a Snowflake
table (a live mutation that needs approval), or a database. Until then, the export endpoint is how
a proposal leaves the system.

## Not done

- No apply, merge or publish path, by design.
- The Studio UI does not call these endpoints yet. That is planned with the Studio redesign in
  the UI clarity mission.
- In local development the default `dev_role` is analyst, so creating a proposal returns 403.
  Set `REVORA_DEV_ROLE=semantic_model_editor` to try it.
