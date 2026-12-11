# Frontend audit and design direction

## Baseline (2026-12-11, before the revamp)
Captured against the local fixture backend (`make backend-fixture`) and `next dev`, in Chromium (the in-app browser). WebKit has not been exercised.

### Screenshots
`docs/screenshots/before/`:
- `1440-overview-light.jpg`
- `1440-explorer-selected-light.jpg`
- `1440-studio-light.jpg`
- `390-explorer-light.jpg`
- `390-roundtrip-overflow-light.jpg`

### Measured matrix
Method: each route was loaded in a same-origin iframe at the given width, 800 px tall. The script recorded:
- horizontal overflow (`scrollWidth − width`, in px);
- interactive elements whose smaller side is under 24 px;
- text elements rendered below 11.5 px;
- the number of `h1` elements and skipped heading levels;
- whether a `main` landmark exists.

| Route | Overflow @320 | @390 | @768+ | Small targets | Tiny text |
|---|---|---|---|---|---|
| `/` | 0 | 0 | 0 | 4/17 | 1 |
| `/explorer` | 4 | 0 | 0 | 3/20 (12/28 at 1440) | **74** |
| `/intelligence` | 0 | 0 | 0 | 2/19 | 1 |
| `/studio` | **99** | **29** | 0 | 2/20 | **35** |
| `/studio/compare` | 0 | 0 | 0 | 3/17 | 1 |
| `/studio/roundtrip` | **441** | **371** | 0 | 3/13 | 10 |
| `/bridge` | 3 | 0 | 0 | 2/13 | 8 |
| `/semantic-views` | 0 | 0 | 0 | 3/13 | 1 |
| `/system` | **263** | **193** | 0 | 3/13 | 9 |

All routes had exactly one `h1`, no skipped heading levels, and a `main` landmark.

### Defects, prioritised
**P0 (usability and integrity)**
1. Phone overflow on Studio, Round-trip, System and Bridge. It comes from long monospace identifiers (paths, FQNs, JSON) with no wrapping.
2. The mobile Explorer is a shrunk desktop canvas: the minimap covers a third of the graph, the view isn't fitted, and the inspector is a dashed box under the canvas instead of a sheet.
3. The mobile navigation drawer stays in the tab order when closed (it's only translated off-screen). It has no Escape-to-close and no focus management.
4. The "Menu" control is a text button with a small hit area, and other targets are undersized (24 px or less) on every route.

**P1 (visual and interaction)**
5. At 1440 the Explorer canvas gets only about 350 px of width. App navigation, filters and inspector compete with it.
6. Graph labels: 74 text elements are below 11.5 px. Edge labels collide with node labels, and labels truncate.
7. The identity is generic: a lettered square mark, equal-weight dashboard tiles on the Overview, and no visual entry into the graph.
8. Path highlighting reuses the "verified" teal. A path is not a verification, so it needs its own accent.
9. There is no global search or command entry. Entities are only findable inside the Explorer.
10. There is no keyboard-shortcut help, and the nav has no grouping or descriptions to explain the workspaces.

**P2 (polish)**
11. Motion is limited to a 160 ms fade. There's no navigation indicator motion and no drawer transition quality.
12. No safe-area insets are applied for notched phones.

## Design direction — "Porcelain & Ink, instrument grade"
Revora is a precision instrument for meaning. The interface keeps the porcelain (light) and ink (dark) surfaces and the dark graph canvas. It sharpens them with:
- **A product mark built from the ontology itself:** three linked nodes (hexagon, diamond and triangle, the shapes used for Department, Application and Incident), with one edge drawn in the path accent. The mark is the product's core gesture: following a relationship.
- **One primary accent (ink-blue)** for actions and selection, and **one path accent (signal magenta)** reserved for relationship paths and graph focus. Teal stays "verified", amber "warning" and red "danger". Colour never carries meaning alone: every status has a label or icon.
- **Editorial composition.** A strong headline and a clear primary task per page, with supporting context in quieter type. Tiles only where a number has a source.
- **Motion that explains.** Short (120–240 ms) transform/opacity transitions for navigation, drawers, sheets and path reveal. Nothing loops forever, and everything collapses under `prefers-reduced-motion`.
- **Mobile as a companion.** Single column, a full-height graph with a bottom sheet for details, 44 px touch targets, and safe-area padding.

### Prohibited patterns
- Glassmorphism panels.
- Gradient fills as decoration.
- Neon glows.
- Stock imagery.
- Decorative charts without a sourced number.
- Perpetual animation.
- Uppercase blocks of dense text.
- Fake metrics, logos or quotes.

## Progress after Gates 1–2 (2026-12-11, commits `a3a6466`, `c588f82`)

These figures were measured in the local preview (fixture backend, Chromium) with the same iframe `scrollWidth` audit as the baseline. The screenshots are in `docs/screenshots/after/`.

| Baseline defect | Status | Evidence |
|---|---|---|
| 1. Phone overflow | **Fixed** | 9 routes × 320/360/390/768/1024/1440: 0 px horizontal overflow (was up to 441 px on Round-trip) |
| 2. Mobile Explorer | **Mostly fixed** | Canvas 390×639; the minimap is hidden on phones; the inspector is a minimisable bottom sheet. *Open:* the selected node isn't re-centred above the sheet |
| 3. Drawer focus | **Fixed** | `inert` when closed, `aria-modal`, focus trap, Escape returns focus to the menu button (unit-tested) |
| 4. Small targets | **Partly fixed** | Menu, search, close and nav rows are 44 px on phones. *Open:* the Explorer toolbar buttons and inspector actions are still 32 px |
| 5. Narrow canvas | **Fixed at ≥1280** | Canvas 704 px @1280, 864 @1440, 1084 @1920; full screen gives 1120×821 @1440. *Open:* 448 px @1024 unless the rail is collapsed |
| 6. Graph labels | **Partly fixed** | All 10–10.5 px text raised to 11 px. *Open:* edge labels still overlap where edges bundle |
| 7. Generic identity | **Partly fixed** | New product mark, grouped navigation. *Open:* the Overview hierarchy and its entry into the graph |
| 8. Path colour | **Fixed** | Dedicated `--path` / `--canvas-path` magenta, separate from verified teal |
| 9. Global search | **Fixed** | Command palette (⌘K / Ctrl+K / "/"), searching pages plus live entity search |
| 10. Shortcut help and nav descriptions | **Partly fixed** | Grouped nav with descriptions; shortcut footer in the palette. *Open:* a dedicated help surface on phones |
| 11. Motion | **Partly fixed** | Motion tokens; nav indicator, drawer, dialog and sheet transitions; reduced-motion respected |
| 12. Safe areas | **Implemented, not device-verified** | `env(safe-area-inset-*)` on the header, drawer, sheet and main |

### Still incomplete from the redesign (to be picked up after the engineering milestones)
- Gate 2 leftovers: re-centre the selection above the phone sheet; de-collide edge labels; an on-demand legend; 44 px toolbar targets on touch.
- Gate 3: Studio / Compare / Round-trip / Intelligence visual pass, and an Overview hierarchy redesign.
- Gate 4: dark-mode screenshot pass, 200% zoom check, a contrast audit with colour-contrast enabled in axe, and a motion review page.
- Gate 5: a full before/after screenshot set at all 8 widths, and performance measurements (LCP/INP, bundle size).
- Tracker ledger: 51 DONE, 2 DOING, 747 TODO of 800 (`docs/FRONTEND_REVAMP_TRACKER.md`).
