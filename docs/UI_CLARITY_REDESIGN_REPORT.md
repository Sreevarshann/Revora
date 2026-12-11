# UI clarity redesign — report

Queued mission 1 after M16. Scope: monochrome design tokens, a simpler ontology graph, a clearer Inspector, plain-language guided questions, Studio around "contains / valid / changed", an Overview redesign, and checks at eight viewport widths.

All data shown is the synthetic local fixture (`REVORA_DATA_SOURCE=fixture`). Nothing here was run against Snowflake.

## 1. Design tokens (`web/src/app/globals.css`)

The light theme now uses the brief's monochrome set. The graph canvas follows the theme: it is light in the light theme, where it used to be dark in both.

| Role | Token | Value |
|---|---|---|
| Page and panels | `--bg`, `--panel` | `#FFFFFF` |
| Recessed surfaces | `--bg-recessed` | `#F6F7F8` |
| Primary text | `--text` | `#17191C` |
| Secondary text | `--text-muted` | `#667085` |
| Hairlines | `--hairline` | `#E5E7EB` |

Each accent has two strengths, because the brief's accent hues are too light for body text on white:

| Accent | `-fill` (dots, strokes, bars, focus) | Ratio on #FFF | Text ink | Ratio on #FFF / #F6F7F8 |
|---|---|---|---|---|
| Blue | `#4386E8` | 3.61 | `#2563C4` | 5.74 / 5.35 |
| Green | `#2BA98B` | 2.94 | `#1D7A64` | 5.22 / 4.87 |
| Amber | `#E4A54B` | 2.15 | `#93600F` | 5.36 / 4.99 |
| Red | `#D95757` | 3.85 | `#B83B3B` | 5.63 / 5.25 |
| Muted text | — | — | `#667085` | 4.97 / 4.64 |

How these ratios were obtained:
- They were computed with the WCAG 2.x relative-luminance formula. They were not measured by a tool.
- Text uses only the ink column. The `-fill` values appear only where colour sits next to a label, an icon or a shape. Status is never shown by colour alone.
- Green and amber fills fall below 3:1. Wherever they mark state, a text label or icon carries the same meaning.

Other token changes:
- **Class marks:** department, application, resource and incident each have a class token (`--class-*`). The node shape still carries the class (hexagon, diamond, square, triangle).
- **Hard-coded colours:** the graph's hex values (markers, dots, minimap) were replaced with variables.
- **Dark theme:** retuned to the same hues and kept.
- **Decorative text:** `--text-faint` (`#98A2B3`) is only for separators and decoration, never for text a user must read.

`docs/DESIGN_SYSTEM.md` (the original "Porcelain & Ink" proposal) is superseded for colour by this section. Its type, spacing and motion rules still apply.

## 2. Ontology Explorer modes

Three modes sit in a segmented control in the Explorer toolbar (a `radiogroup`). The chosen mode is remembered in `localStorage` (`revora.explorer.mode`). Mode logic is a pure module, `web/src/lib/graph/modes.ts`.

| Mode | Draws | Labels | Extras |
|---|---|---|---|
| **Simple** (default) | Departments → Applications → Infrastructure, left to right, under column headings | Only on the selection's relationships | Incidents are not nodes. Each affected entity carries an alert badge: icon, count, and red for critical or amber otherwise, with the full text in its accessible name. No minimap |
| Explore | Every class, incidents included | Only on the selection's relationships | Minimap on wide screens |
| Expert | Everything | Every relationship label and entity id | Dashed links for domain/range violations |

Behaviour that holds in every mode:
- **Edge direction:** edges are drawn left to right, and the arrowhead keeps the relationship's real direction. For example, "owned by" points back at the department. This stops ownership edges looping backwards across the canvas.
- **Alerts:** alert counts use every loaded incident link, even in Simple mode where incident nodes are hidden. Hiding incidents never hides an outage.
- **List view:** gains an "Open incidents" column.

## 3. Inspector (`web/src/components/explorer/Inspector.tsx`)

The Inspector is now split into sections:

1. **Header:** the class name, the entity name and a status chip (open incident count, critical count, or "No open incidents").
2. **Overview:** one plain-language paragraph, "Focus" and "Show/Hide neighbours", and **guided questions**.
3. **Relationships:** grouped by phrase ("Owned by", "Runs on", "Depends on", "Used by", "Affected by"…). Each item selects the neighbour; the arrow opens the relationship. Also holds the path search, "How is this connected to…".
4. **Operational status:** insight metrics and the SHACL data checks.
5. **Evidence:** every relationship with its source rows or keys.
6. **Technical details:** collapsed by default. Lineage, IRI, raw attributes and source table.

How the plain language and guided questions are built (`web/src/lib/graph/explain.ts`):
- **Deterministic:** they are built only from the entity's recorded edges. No model is involved.
- **Questions by class:**
  - *Applications:* "Is anything wrong right now?", "Who owns this?", "What does it run on?", "What does it depend on?", "What else is affected if it fails?" (direct dependants only; it points to Intelligence for the full chain).
  - *Departments:* "Which applications does it own?"
  - *Cloud resources:* "Which applications run here?"
  - *Incidents:* "Is it still open?", "What does this incident affect?"
- **Unmapped codes:** codes with no ontology mapping (the fixture's `MONITORS`) are shown as "recorded, not interpreted".

## 4. Ossie Studio

**Model page** (`web/src/components/studio/ModelInspector.tsx`):
- One sentence describing what the model contains.
- An at-a-glance strip with three cards: **Contains** (metrics, datasets, fields, relationships), **Valid?** (schema and lint result) and **Changed?** (number of proposed versions).
- Tabs renamed to *Contains*, *Valid?*, *Changes*, *YAML* and *Try an edit*.

**Changes** reads `GET /api/v1/semantic/proposals?model=…`:
- Each proposal expands to show `GET …/proposals/{id}/diff` as a summary plus the change list, and a link to the exact YAML export.
- The storage limit is stated as the API reports it: process memory, with slot usage.

**Try an edit:**
- Keeps "Check", which validates and saves nothing.
- Adds "Propose this version", which calls `POST /semantic/proposals`.
- An analyst gets the server's 403 with the required role, "semantic model editor". This was checked in the browser.
- The UI never claims a change was applied, and there is no apply path.

**Compare** (and each proposal) opens with an **Added / Removed / Modified / Unchanged** summary (`web/src/lib/ossie/summary.ts`):
- Diff rows are grouped per object. An add or remove outranks edits on the same object. Fields inside a removed dataset count as removed.
- "Unchanged" means baseline objects that no change touched. It shows "–" when the baseline document is unavailable, for example with pasted YAML.
- Kind chips with zero counts are hidden.
- Hand-checked case: OSSIE_RT_FIXTURE → SERVICE_HEALTH_V2 gives 5 added, 4 removed, 10 modified and 0 unchanged. That matches the 17 objects in A.

## 5. Overview

- **Heading:** "See how your IT estate fits together", followed by one plain sentence on what Revora does.
- **Question cards:** three task-first cards ("Which applications have problems?", "What does an incident affect?", "Has a metric definition changed?").
- **Right now:** a sentence such as "4 incidents are open, 2 critical. 2 resolved of 6 recorded.", then the open incidents sorted by severity. Each links to its application in the Explorer. Provenance is shown underneath.
- **Panels below:** the metric, ontology and Ossie panels stay, with plainer titles. The ontology chip now reads "Asserted class hierarchy". The previous "no reasoner" wording is gone because the M3 rule-subset reasoner now exists. It is still not shown as OWL reasoning.

## 6. Verification

**Automated**, all run on this machine:

| Check | Result |
|---|---|
| `make check` | ruff and mypy clean; backend 352 passed / 3 skipped; web 60 passed; production `next build` succeeded |
| New unit tests (`web/src/lib/graph/__tests__/clarity.test.ts`, 14) | Covers modes, alert counting, open-status rules, phrasing order and determinism under edge reordering, guided answers limited to recorded neighbours, and the change-summary arithmetic |
| New component tests (`web/src/components/__tests__/components.test.tsx`) | Simple is the default and incidents become alerts; class filtering in Explore; a guided question opens and answers |
| axe-core | Runs over the Explorer with the Inspector open, with `color-contrast` disabled because jsdom cannot compute it |

**Viewport checks** in the in-app browser (Chromium), against the dev server and fixture backend:
- **Method:** horizontal overflow was measured as `document.documentElement.scrollWidth` against the viewport width on 7 routes (`/`, `/explorer`, `/intelligence`, `/studio`, `/studio/compare`, `/bridge`, `/system`) at each width, via client-side navigation.
- **Result:** no horizontal overflow in any of the 56 checks.

| Width | Overflow | Screenshot inspected |
|---|---|---|
| 360 | none on 7 routes | Explorer Simple mode (phone toolbar, 44 px mode buttons) |
| 390 | none on 7 routes | — |
| 430 | none on 7 routes | — |
| 768 | none on 7 routes | — |
| 1024 | none on 7 routes | — |
| 1280 | none on 7 routes | — |
| 1440 | none on 7 routes | Overview, Explorer (all three modes, inspector, guided answer), Studio, Compare |
| 1920 | none on 7 routes | Explorer Explore mode, dark theme, incident selected |

The screenshots were inspected during the session and are not committed. The overflow numbers are the evidence for the widths without a screenshot.

Fixes made because of these checks:
- Mode buttons are 44 px tall on phones (they were 28 px).
- The entity count chip is hidden below 640 px, so the phone toolbar fits in three rows instead of four.
- The `SNOWFLAKE` dialect label no longer wraps.
- "joined by 0 relationships" now reads naturally.

## 7. What this does not establish

- **Accessibility:** this is not a claim of WCAG conformance. axe in jsdom cannot check contrast; contrast was computed for the token pairs above, not audited per screen. No screen-reader pass was done (VoiceOver/NVDA). The new controls are native buttons, but keyboard-only operation was not tested for them; the tests use pointer clicks.
- **Phones:** at 360–430 px the Simple graph fits, but node text is small until the user zooms. The list view is the readable alternative. A phone-first graph layout is open work.
- **Editor flow:** the successful path for "Propose this version" was not exercised in the browser. The dev backend runs as analyst; the API path is covered by `backend/tests/test_proposals.py`.
- **Live data:** everything here uses fixture data. A live Snowflake source has not been connected.
- **Performance:** not measured for the new UI beyond the existing build and tests.
- **Next mission:** Mission 4 (Playwright journeys A–J) will add browser-automated evidence for these flows.
