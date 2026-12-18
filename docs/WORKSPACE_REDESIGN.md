# Workspace redesign (2026-12-17)

Branch `feat/workspace-redesign`. A frontend and UX redesign only: the backend, the API proxy,
authentication, Snowflake, Supabase, the ontology/SHACL/R2RML/Ossie logic and the Vercel
configuration are unchanged. The design system it introduces is in `docs/DESIGN_SYSTEM.md`.

Status: **awaiting the owner's review. Not merged, not deployed.**

## What changed

### Shell and navigation
- A Notion-style **sidebar** replaces the top area tabs: Workspace, Ontology, Semantic Studio,
  Snowflake, Governance. Every page is one click away. It collapses to an icon rail (⌘\ or
  Ctrl+\) and remembers that choice.
- A compact **toolbar**: breadcrumb, live/fixture indicator, Guided/Expert, account.
- The **mobile drawer** is the same navigation as a modal dialog with a focus trap.
- The **command palette** shows each page's icon and matches every typed word ("ossie
  studio" finds Models).
- Page names are now short nouns: Relationships, Impact Analysis, Models, Data Journey, Data
  Bridge, Trust Centre. **Every URL is unchanged**, including `/governance#…` deep links.

### Type and colour
- One family (Geist plus Geist Mono); Sora was removed. Body text is 15px; page titles are
  30–38px; there are no uppercase tracked labels.
- A warm neutral palette, with colour used only for meaning. Muted text was darkened to
  `#626262` so it passes AA.

### Progressive disclosure
About 50–65% of the visible explanatory prose moved behind disclosure.
- Page "why" lines now sit behind **About this view**.
- `GuidedNote` is collapsed by default ("How to read this").
- Long leads are clamped to two lines with **More**.
- "Why this page exists" and "How this works" boxes were removed; their content lives in the
  disclosures above.

### Pages

| Page | Change |
|---|---|
| Overview | Headline "Connected data. Trusted meaning." with a live five-stage pipeline (entities → classes → models → governed metrics → verified answers), each stage linking to its page. Below it: a stats strip, Right now (open incidents), Relationships, the reconciliation tile, four entry points with live previews, and the architecture. |
| Relationships | Canvas-first; compact toolbar and legend; "Explore an entity" start panel; readable two-line node titles. |
| Impact Analysis | Laid out as what happened, then what is affected (the full-width impact path), then why we know (the evidence rail, with "Calculation" and "Source evidence"). |
| Ontology Lab | A sticky concept rail on wide screens; open chapters instead of nested cards. |
| Models | A compact model navigator and a metric list. The code viewer has a file header, YAML highlighting, line numbers, copy and expand. Tabs are Definition, Validation, Changes, YAML and Propose a change. |
| Compare, Round-trip, Interoperability | Notes and decorative accents removed. Claims are unchanged and still scoped to Ossie 0.1.1 and the tested models. |
| Data Journey | One stage open at a time with a "Next" link. The metric picker ("Trace a metric") is the focus. |
| Data Bridge | The glance list selects which class's columns and Ossie fields are shown. The class read by governed metrics opens first. |
| Trust Centre | The six verdict cards select the section shown below them; `#reconciliation`, `#quality` and the other section anchors still select it. Section intros are clamped to two lines. |
| Sign in | A centred, single-card form. The same-browser warning, the error messages and the sent state are unchanged. |

### Honesty fixes found during the redesign
- If the **live native check fails**, the overview now says "check failed". Before this fix,
  the new overview would have shown a skeleton that never finished loading. The reconciliation
  tile (with its error and disagreement states) is back on the overview.
- The overview status sentence ("2 critical. 1 resolved…") was read as one run-on word by
  screen readers; a space now separates the two sentences.

### Removed
`Hero`, `JourneyStrip`, `PillarsTile`, `DefinitionsTile` and `PostureTile` were overview tiles
with no remaining use. Each is replaced by `HeroFlow`, `Snapshot`, `RightNow`, `EntryPoints`
or the sidebar. Their tests were replaced by tests of the new components. No page, API call or
technical result was removed.

## Verification
- Typecheck, ESLint, and **196 unit tests** pass, including new tests:
  - sidebar collapse persistence, the breadcrumb, and the grouped navigation;
  - GuidedNote, AboutView and Clamp disclosure;
  - one-stage-at-a-time journey navigation;
  - Bridge class selection;
  - Trust Centre section selection with the hash.
- **e2e** (Playwright on a production build against fixture backends): 108 passed, 11 skipped
  (project-specific), 0 failed. It covers axe on every route in light and dark, an overflow
  sweep at 360–1920px, hydration, keyboard paths, onboarding, sign-in and performance budgets.
- Visual review in both themes at 1440px and on a 390px phone: see `docs/screenshots/redesign/`.

## Performance
Measured with `e2e/perf.spec.ts` on a local production build (fixture data, localhost). The
baseline comes from main's CI run of the same spec. The machines differ, so compare JavaScript
size, not milliseconds.

| Route | JS before (main CI) | JS after (local) | LCP after | CLS after |
|---|---|---|---|---|
| / | 476 KB | 543 KB | 192 ms | 0.004 |
| /explorer | 462 KB | 543 KB | 288 ms | 0.004 |
| /intelligence | 485 KB | 543 KB | 284 ms | 0.088 |
| /studio | 515 KB | 543 KB | 296 ms | 0 (0.12 before space was reserved) |
| /studio/compare | 515 KB | 543 KB | 60 ms | 0 |
| /system | 382 KB | 543 KB | 260 ms | 0 |

All routes stay within the budgets (LCP 2.5 s, CLS 0.1, 900 KB JS).
Every route now reports the same JavaScript total because the sidebar's links are prefetched
when idle. The figure includes code for pages the visitor has not opened yet. It stays within
the 900 KB budget.

## Known limitations
- The Account page was restyled through the shared components only. It was not reviewed
  signed-in, because that needs a real session.
- The Tour keeps its existing steps and was only restyled.
