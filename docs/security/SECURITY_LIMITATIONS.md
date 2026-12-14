# Security limitations

What Revora's security work does **not** establish, as of Mission 7 (2026-12-14). Read this before
relying on any security claim in the other documents.

## Claims Revora does not make

- **No certification or compliance.** OWASP ASVS 5.0.0 and the API Top 10 2023 were used as
  review checklists only.
- **No penetration test.** All testing was local: unit, property and contract tests, plus a
  scripted in-process probe. No independent or third-party assessment has been done.
- **Not proven free of vulnerabilities.** The tests show that the listed cases are handled, not
  that no others exist.
- **No live Snowflake testing.** Snowflake controls are verified with mocks and static checks only.
- **No model red-team.** AI tests run against the deterministic tool boundary. No model is
  connected.
- **The proposal store is not tamper-proof.** The hash chain is tamper-*evident* against
  accidental or naive edits. Anyone with write access to the file can rewrite the whole chain.

## Accepted limitations (owner decision needed to change)

| Item | Limitation | What would change it |
|---|---|---|
| F-05 | Behind the Next.js proxy, every browser shares one per-client rate-limit bucket | A deployment with a verified proxy chain, then trusting exactly that hop's forwarded address |
| F-04 | CSP allows `'unsafe-inline'` scripts | Nonce-based CSP, which needs dynamic rendering of every page |
| F-01 | No browser sign-in. The backend verifies OIDC bearer tokens; the web app has no login flow | Choosing an identity provider |
| ST-1 | Proposal storage is a local, single-process JSONL file, refused in production | Choosing a production store (with approval) |
| — | Rate limits and metrics are per process and in memory | A shared store or gateway limits at deploy time |
| — | Injection detection is pattern-based | Inherent. The structural controls remain the defence |
| OS-1 | The repo CLI validator does not refuse duplicate YAML keys | Low priority: repo models go through pull-request review |
| — | MCP is local stdio with a fixed role. Anyone who can start the process gets analyst access | Remote transport with authentication, if ever needed |

## Requires external verification

- Live Snowflake: read-only role, `ORDER BY ALL`, real error text and network policy (SF-1).
- Batch 003 V02 privilege (blocked) and the V02–V05 recommendations (B3-1).
- Deployed headers, TLS, gateway behaviour and real client addresses. Nothing is deployed.
- Third-party action and package integrity beyond pinned SHAs, lockfiles and published advisories.
