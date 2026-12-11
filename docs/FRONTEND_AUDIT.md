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
