# End-to-end quality report (Mission 4)

Status, 2026-12-11. Everything here ran on this machine against the **synthetic fixture data source** and a local production build. None of it is evidence that a live Snowflake account works: no Snowflake connection was made, nothing was deployed, and no paid service was used.

## 1. What was built

**Playwright suite in `web/e2e/`** (`make e2e`):
- It builds the web app (`next build`), then starts three stacks in the installed Google Chrome (`channel: "chrome"`, so no browser download):

  | Stack | Web → API | Backend |
  |---|---|---|
  | analyst | :3100 → :8100 | fixture data, default development role |
  | editor | :3101 → :8101 | fixture data, `REVORA_DEV_ROLE=semantic_model_editor` |
  | offline | :3102 → :8102 | `REVORA_DATA_SOURCE=snowflake` with no credentials: the real "not configured" path; nothing contacts Snowflake |

- All three use the existing development auth mode, which production settings refuse to start with. No test-only auth path was added to the application.
- There are two projects: `desktop` (1440×900) and `phone` (Pixel 7 emulation with touch). The phone project runs the journeys, phone and responsive specs.

| Spec | Cases | Covers |
|---|---|---|
| `keyboard.spec.ts` | 6 | Skip link; command palette (Ctrl+K, type, Enter); ARIA radio pattern on graph modes; select an entity with Enter → focus moves to the details → guided question → Escape returns focus to the entity; ARIA tabs in Studio; an editor proposal written and submitted with the keyboard only |
| `proposals.spec.ts` | 3 | Editor success path: check → propose → idempotent re-submit → listed under Changes → summary 0 added / 0 removed / 1 modified → byte-identical YAML export with the right content type. Invalid YAML refused with nothing stored. Analyst refused (403, required role named) with nothing stored |
| `a11y.spec.ts` | 23 | axe (WCAG 2.0–2.2 A/AA tags, contrast included) on 9 routes × light and dark; the Explorer with the Inspector open and a guided answer shown, in every mode; compare results. Accessibility tree: one `main`, navigation, exactly one `h1` per route; entity names announce class, name and open incidents; the mode hint is a polite live region; the Inspector exposes named sections |
| `phone.spec.ts` | 5 | At 360, 390 and 430 px, Simple mode shows the hierarchy outline: names ≥ 14 px, rows ≥ 44 px, no overflow, correct ownership and alerts, the unowned application listed separately, tap opens the Inspector. The Diagram toggle, and Explore keeps the canvas. A 768 px tablet keeps the diagram |
| `journeys.spec.ts` | 11 | Journeys A–J (below), real offline behaviour, retry after a simulated failure, browser-side security, cross-feature consistency |
| `responsive.spec.ts` | 8 | 9 routes at each of 360, 390, 430, 768, 1024, 1280, 1440 and 1920 px. Fails on horizontal overflow, console errors, uncaught exceptions and failed same-origin requests (except the documented Semantic Views 503 on fixture data) |
| `perf.spec.ts` | 7 | Cold-load budgets on 6 routes; mode-switch and selection latency |

**Journeys:**

| | Journey | How |
|---|---|---|
| A | First-time visitor | Overview headline, "Fixture data · not Snowflake" visible, the "Right now" sentence, three question cards |
| B | Find an application | Command palette (search button on phone) → "Atlas" → Explorer opens on Atlas Billing with its owner |
| C | Investigate an incident | Overview INC-1001 → Explorer → "Is anything wrong right now?" → "Full explanation with evidence" → Intelligence evidence rail names SERVICE_HEALTH_V2 and source tables |
| D | Explore the ontology | Explore shows 6 incident nodes, Simple shows 0, column headings, path from Beacon Portal to Payments highlighted (desktop) |
| E | Inspect an Ossie model | Plain-language sentence, at-a-glance card, Valid? tab, YAML tab |
| F | Compare models | Summary 5 / 4 / 10 / 0, validator "Not metric-equivalent"; the same model on both sides is byte-identical |
| G | Unavailable data | Offline stack: badge says "Data source unavailable", **no "Fixture data" anywhere**, the Explorer shows "Snowflake isn't configured for this backend" with Retry, and Git-backed Studio still works. Retry: a simulated 502 (request interception), then Retry loads the graph |
| H | Phone | Menu → Ontology Explorer → outline → Atlas Billing details (phone project) |
| I | Keyboard | `keyboard.spec.ts` |
| J | Security boundaries | Below |

**Unit tests added:**
- `web/src/lib/graph/__tests__/hierarchy.test.ts` (4)
- `web/src/test/design-tokens.test.ts` (2): fails on any hard-coded hex or rgb() colour, or raw Tailwind palette class, outside the tokens

**CI:**
- New `e2e` job in `.github/workflows/ci.yml`. Actions are pinned to the same SHAs, the runner's preinstalled Chrome is used, and the report is uploaded on failure.
- The result of its first run is in §6.

## 2. Results

**Local runs:**

| Run | Result |
|---|---|
| Full Playwright suite, twice in a row (`--repeat-each=2`) | **152 passed, 0 failed**, 22 skipped. Skips are by design: desktop-only or phone-only cases |
| Keyboard spec, 5 repeats after the focus fix | 30/30 |
| `make check` (before the e2e work) | Ruff and mypy clean; backend 352 passed / 3 skipped; production build OK |
| Web unit and component tests, latest tree | 66 passed |
| `pip-audit` | No known vulnerabilities |
| `npm audit` (all packages) | 0 vulnerabilities |
| `npm audit --omit=dev` | 0 vulnerabilities |

**Performance** (cold load, local production build, fixture data; the budgets are LCP < 2.5 s, CLS < 0.1, JS < 900 KB, < 25 API requests):

| Route | LCP | CLS | JS transferred | API requests |
|---|---|---|---|---|
| `/` | 56 ms | 0.072 | 321 KB | 6 |
| `/explorer` | 124 ms | 0.001 | 321 KB | 3 |
| `/intelligence` | 92 ms | 0.004 | 321 KB | 2 |
| `/studio` | 96 ms | 0.001 | 326 KB | 4 |
| `/studio/compare` | 44 ms | 0.001 | 321 KB | 3 |
| `/system` | 120 ms | 0.062 | 321 KB | 4 |

- Interaction timings: mode switches 64–74 ms; entity selection 37–412 ms. The 412 ms case is the first selection that fetches entity detail. All timings include Playwright's own round trips.
- The graph library ships in its own ~277 KB chunk. The Overview page's HTML doesn't reference it.
- These are localhost numbers. They bound render and bundle cost, not real-network or field performance.

## 3. Bugs found and fixed

Each fix is its own commit and was verified on the staged tree (`next typegen`, `tsc`, eslint, vitest) before being pushed.

| Commit | Bug | Found by |
|---|---|---|
| `ad290f0` | Graph-mode radios and Studio tabs were three or five Tab stops with no arrow keys, which breaks the ARIA radio and tabs patterns | `keyboard.spec.ts` |
| `359ef4e` | Selecting a graph entity with the keyboard left focus on the canvas, so reaching the details meant tabbing through every node; Escape didn't return focus. First fix raced the closing render (1/3 runs failed); final fix restores focus after commit (30/30) | `keyboard.spec.ts` |
| `4ddf4f3` | `#98A2B3` (2.6:1) used for readable text: sidebar group labels, workspace note, placeholders, struck-out filters, "–" empty values, the round-trip "missing" icon | axe in Chrome, every route |
| `5efaee0` | Dark theme primary buttons: white on `#79A8F0`, about 2.5:1 | axe, dark |
| `a7847d3` | Selected Studio and Semantic Views cards: muted text on the blue tint, about 4.4:1 | axe |
| `b8eb579` | The Explorer had no `h1` below the 2xl breakpoint (the title lived in the hidden filter sidebar) | Accessibility-tree check |
| `221adc2` | Inspector "relationship details" arrows were about 16 px, under the WCAG 2.2 target size | axe `target-size` |
| `771f045` | Model Bridge link distinguishable only by colour | axe `link-in-text-block` |
| `3ba3633`, `0650d24` | On 360–430 px phones the fitted diagram drew labels at **5.6–6.6 px** (measured). Simple mode on phones is now a nested outline with names ≥ 14 px and 44 px rows; the diagram is one tap away and Explore/Expert are unchanged | Phone measurement |

**Test-side mistakes, corrected and not counted as product bugs:**
- An assertion in the radio test was written wrong.
- `role=alert` matched Next's route announcer.
- The anchor/alias YAML refusal is `400 BAD_REQUEST`; I had assumed 422.
- Two locators were ambiguous.
- A proposal test raced parallel writers (`5de57d2`).

## 4. Security regression checks (browser side, journey J)

**Response headers:**
- CSP includes `frame-ancestors 'none'` and has no `unsafe-eval` in production.
- `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and no `X-Powered-By`.
- Same-origin framing is blocked; observed during the UI redesign session.

**Proxy:**
- `/api/revora/docs`, `/api/revora/openapi.json` and encoded dot-segment paths are refused with 4xx.

**Server-side roles:**
- An analyst gets 403 on `POST /semantic/proposals` and on `/system/metrics`.
- An editor still gets 403 on the administrator metrics endpoint.

**Untrusted YAML:**
- Anchor/alias YAML (billion-laughs shape) is refused with 400 before parsing.

**Coverage elsewhere:**
- Rate limiting is covered by `backend/tests/test_ratelimit.py`. The e2e stacks raise the limits so the suite doesn't trip them, and the config says so.
- `docs/security/AUDIT_M0.md` and `THREAT_MODEL.md` are unchanged by this mission.

## 5. What this does not establish

- **Live Snowflake:** no live query ran. Every e2e pass is on fixture data or the offline stack.
- **WCAG conformance:** not claimed. axe in Chrome and accessibility-tree assertions find a subset of issues. No human screen-reader session (VoiceOver, NVDA, JAWS) was run, and the tree checks are a proxy for what a screen reader announces. Keyboard coverage is the six flows above, not every control.
- **Performance:** localhost only. No throttled-network or real-device measurements, and no load testing of the API.
- **Browsers:** Chrome only (desktop and Pixel 7 emulation). No Safari or Firefox runs, and no real phone.
- **Editor flow:** exercised through the development role on a local backend. The production OIDC sign-in flow still waits on an IdP choice (F-01, `docs/security/AUTH.md`).
- **Proposals:** stored in process memory, as the UI states. Persistence, review and approval workflows don't exist.

## 6. CI gate

- The `e2e` job runs on every push and pull request. Its first run (commit `ab83474`, GitHub Actions run 48807878521) passed, alongside the backend, web and secrets jobs, using the runner's preinstalled Chrome.
- Branch protection is enabled on `main` (2026-12-11, read back through the GitHub API). The four CI jobs are required status checks, and changes land only through pull requests.

## 7. Release checklist

| Item | State |
|---|---|
| Lint, types, unit, component and backend tests green (`make check`) | Done locally and in CI |
| Playwright journeys green on a production build | Done locally (152/152 over two runs) and in CI (run 48807878521) |
| Accessibility: axe clean in both themes, keyboard flows, phone readability | Done (automated); **human screen-reader pass outstanding** |
| Dependency audits | Done (pip-audit, npm audit: 0 known) |
| Secrets scan | Runs in CI (gitleaks, full history) |
| Branch protection on `main` | Done (required checks, PRs, no force push or deletion) |
| Live Snowflake read path verified with a service user | **Not done.** Needs credentials and owner approval |
| Production auth (OIDC IdP chosen and configured) | **Not done** |
| Persistent proposal storage | **Not done** (in memory by design for now) |
| Container images built and scanned | **Not done** (Docker daemon not started on this machine) |
| Deployment | **Not done, not authorised** |

**Verdict: not release-ready.** The local product is well tested on fixture data. The required external integrations (live Snowflake, production auth, deployment) are unverified, and per the mission rules the release must not be marked ready until they are.
