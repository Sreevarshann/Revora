# Local engineering completion (M0–M16)

_As of 2026-12-11, commit range `77b28a6`…HEAD on `main`._

These percentages are **judgements**, not measurements. Each is backed by the evidence listed
next to it, and the gaps say what is missing. "Fixture" means the labelled synthetic dataset,
never Snowflake.

| Area | Estimate | Evidence | Main gaps |
|---|---|---|---|
| **Local software** | **~90%** (was ~85% at M16) | Since M16: the UI clarity redesign and Mission 4 (`docs/END_TO_END_QUALITY_REPORT.md`): 87 Playwright cases on a production build (journeys A–J, keyboard, axe in both themes, phone, responsive, performance), 66 web unit/component tests, 9 UI bugs fixed. Before that: 352 backend tests (3 live tests skipped by design), 44 web tests, ruff and `mypy --strict` clean, OpenAPI drift check. Features: ontology v0.2.0 with a bounded OWL 2 RL *subset* reasoner, SHACL with bounds, R2RML bridge, Ossie proposals, data contract and dry run, explainable intelligence, a typed AI tool boundary and a stdio MCP server | No UI for data quality or dry runs; proposals are in memory only; no human screen-reader session; Chrome only |
| **Security / readiness** | **~70%** | OIDC bearer auth and the role matrix (M2); input bounds and a fuzz corpus (M1, M12); rate limits (M11); CI pinned to SHAs with SBOMs (M14); production refuses fixture data, disabled auth, non-https and disabled rate limiting; threat model T1–T24 and audit F-01–F-17 | No browser sign-in (no IdP chosen); `main` is not branch-protected (GitHub API); CSP keeps `'unsafe-inline'`; limits are per process; images not built or scanned; no external review |
| **Live Snowflake** | **~25%** | Ossie round trip verified 11/11 in batch 002 (your captured results); data contract written with 5 INCIDENTS columns verified | The V2 rehearsal is blocked at V02 by a role privilege (`CREATE SEMANTIC VIEW` on `REVORA_DB.QUALITY`); no service user is configured, so the repositories, quality checks, reasoner and SHACL have **never run against Snowflake data** |
| **Production deployment** | **~15%** | Dockerfiles, a hardened compose file and a deployment checklist; the standalone web server was smoke-tested locally | Images not built (no Docker daemon was running); no hosting, TLS, IdP, gateway or secret store; nothing is deployed, by design |
| **Overall** | **~63%** (was ~60% at M16) | Weighted towards working, tested software, with live and production work largely ahead | The three priorities below |

The starting estimate for this directive was **~50% overall**.

## What M3–M16 added (all pushed to `origin/main`, CI green through `1f387fe`)

| Milestone | Commit | Summary |
|---|---|---|
| M3 | `85af681` | Ontology v0.2.0 (disjointness, inverses, metadata); reasoner rules `cax-sco`, `prp-dom/rng`, `prp-inv1/2`, `prp-trp` and `cax-dw`, with proof trees; `/ontology/inferences` |
| M4 | `a7c4668` | SHACL triple cap, single-flight deadline, result cap, shapes lint S001–S004 |
| M5 | `13bd36d` | R2RML R009 (inferred-only properties may not be mapped) |
| M6 | `b7e47b7` | Immutable Ossie proposals with lineage, hashes, diff (409 on a changed parent) and export; `documentation` diff kind |
| M7 | `8a605da` | Data contract checks Q001–Q013, `/data/quality`, `/data/dry-run` (writes nothing) |
| M8 | `b92b81c` | Fixed double counting in intelligence; `data_gaps`; order-independent output |
| M9 | `deb73cb` | Provider-neutral AI boundary: no provider, 6 typed read-only tools, untrusted-data envelope |
| M10 | `1d313e6` | Stdio MCP server on the official SDK `mcp==2.3.0` |
| M11 | `36df89b` | Token-bucket rate limits (429 + Retry-After), route-template metrics |
| M12 | `6370f86` | Hypothesis property, fuzz and adversarial tests; fixed a guard key leak |
| M13 | `431838d` | Local benchmarks on synthetic graphs; fixed the reasoner budget semantics |
| M14 | `9c51f54` | CI: SHA pins, no persisted credentials, timeouts, CycloneDX SBOMs |
| M15 | `1f387fe` | Container and compose artifacts (not built, not deployed) |

## Bugs found by the new tests and measurements

1. Inverse `ownedBy`/`owns` pairs were double-counted in department exposure (F-15, M8).
2. The AI guard let control and hidden characters through in dict keys (F-16, M12).
3. The reasoner budget counted asserted facts, so large graphs got no inferences (F-17, M13).
4. The MCP server crashed on start (`@cache` on an unhashable `Settings`). The real stdio
   subprocess test caught it before commit (M10).

## Honest limits

- The reasoner implements a named OWL 2 RL subset. It is **not** an OWL 2 DL reasoner.
- No AI agent exists. The tool boundary is tested directly, without a model.
- Passing scanners shows no *known* vulnerabilities. It does not show the code is
  vulnerability-free.
- Performance numbers are from one laptop on synthetic data (`docs/PERFORMANCE.md`).

## Next three priorities

1. **Live Snowflake verification (needs your approval and a privilege decision).** Resolve V02,
   create a read-only service user, then run the contract check, the repositories and
   `/data/quality` against real tables.
2. **Identity and sign-in.** Choose an IdP and implement BFF Authorization Code + PKCE. (Branch
   protection on `main` was enabled on 2026-12-11.)
3. **The queued UI missions.** First the UI clarity redesign (wiring Studio to proposals and
   adding quality and dry-run views), then Mission 4, the end-to-end journeys A–J.
