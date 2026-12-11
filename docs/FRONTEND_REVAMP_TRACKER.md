# Frontend revamp tracker

Source: the 800-checkpoint frontend specification provided on 2026-12-11 (20 groups × 20 implement/verify pairs).
Status values: `TODO`, `DOING`, `DONE`, `N/A` (with reason), `BLOCKED` (with reason). An item is `DONE` only with a source change and evidence (test, screenshot path, or measured result).
Priority: P0 usability and functional integrity, P1 visual and interaction upgrades, P2 polish (from the spec's gate order).

Evidence references: `T:` automated test, `S:` screenshot under `docs/screenshots/`, `M:` measurement recorded in `docs/FRONTEND_AUDIT.md`.

<!-- summary:start -->
**Ledger:** DONE 51 · DOING 2 · TODO 747 · BLOCKED 0 · N/A 0 · total 800
<!-- summary:end -->


## 01 — Product identity and art direction

| ID | Checkpoint | Pri | Status | Files | Evidence | Commit | Blocker |
|---|---|---|---|---|---|---|---|
| F001-I | Implement: Define a distinct Revora visual identity rather than imitating a template | P1 | TODO |  |  |  |  |
| F002-V | Verify: define a distinct Revora visual identity rather than imitating a template | P1 | TODO |  |  |  |  |
| F003-I | Implement: Preserve the existing porcelain-and-ink design direction while elevating its finish | P1 | TODO |  |  |  |  |
| F004-V | Verify: preserve the existing porcelain-and-ink design direction while elevating its finish | P1 | TODO |  |  |  |  |
| F005-I | Implement: Create a single documented visual concept anchored in semantic intelligence | P1 | TODO |  |  |  |  |
| F006-V | Verify: create a single documented visual concept anchored in semantic intelligence | P1 | TODO |  |  |  |  |
| F007-I | Implement: Define a restrained palette for paper, ink, graphite, and one primary accent | P1 | TODO |  |  |  |  |
| F008-V | Verify: define a restrained palette for paper, ink, graphite, and one primary accent | P1 | TODO |  |  |  |  |
| F009-I | Implement: Define a secondary accent reserved for relationship paths and graph focus | P1 | TODO |  |  |  |  |
| F010-V | Verify: define a secondary accent reserved for relationship paths and graph focus | P1 | TODO |  |  |  |  |
| F011-I | Implement: Create a cohesive visual vocabulary for nodes, edges, metrics, and evidence | P1 | TODO |  |  |  |  |
| F012-V | Verify: create a cohesive visual vocabulary for nodes, edges, metrics, and evidence | P1 | TODO |  |  |  |  |
| F013-I | Implement: Use subtle editorial composition rather than generic dashboard tiles | P1 | TODO |  |  |  |  |
| F014-V | Verify: use subtle editorial composition rather than generic dashboard tiles | P1 | TODO |  |  |  |  |
| F015-I | Implement: Use whitespace intentionally to distinguish primary work from supporting context | P1 | TODO |  |  |  |  |
| F016-V | Verify: use whitespace intentionally to distinguish primary work from supporting context | P1 | TODO |  |  |  |  |
| F017-I | Implement: Design a recognizable product mark using scalable vector geometry | P1 | TODO |  |  |  |  |
| F018-V | Verify: design a recognizable product mark using scalable vector geometry | P1 | TODO |  |  |  |  |
| F019-I | Implement: Create a compact app wordmark treatment for narrow navigation | P1 | TODO |  |  |  |  |
| F020-V | Verify: create a compact app wordmark treatment for narrow navigation | P1 | TODO |  |  |  |  |
| F021-I | Implement: Create a full wordmark treatment for desktop navigation | P1 | TODO |  |  |  |  |
| F022-V | Verify: create a full wordmark treatment for desktop navigation | P1 | TODO |  |  |  |  |
| F023-I | Implement: Define icon stroke weights and sizes for consistent UI rhythm | P1 | TODO |  |  |  |  |
| F024-V | Verify: define icon stroke weights and sizes for consistent UI rhythm | P1 | TODO |  |  |  |  |
| F025-I | Implement: Define three levels of visual emphasis for actions and information | P1 | TODO |  |  |  |  |
| F026-V | Verify: define three levels of visual emphasis for actions and information | P1 | TODO |  |  |  |  |
| F027-I | Implement: Define a high-quality empty workspace illustration using lightweight SVG | P1 | TODO |  |  |  |  |
| F028-V | Verify: define a high-quality empty workspace illustration using lightweight SVG | P1 | TODO |  |  |  |  |
| F029-I | Implement: Define a graph-inspired ambient background that does not reduce legibility | P1 | TODO |  |  |  |  |
| F030-V | Verify: define a graph-inspired ambient background that does not reduce legibility | P1 | TODO |  |  |  |  |
| F031-I | Implement: Choose a disciplined corner-radius system instead of arbitrary rounding | P1 | TODO |  |  |  |  |
| F032-V | Verify: choose a disciplined corner-radius system instead of arbitrary rounding | P1 | TODO |  |  |  |  |
| F033-I | Implement: Define subtle border and elevation tokens for both color themes | P1 | TODO |  |  |  |  |
| F034-V | Verify: define subtle border and elevation tokens for both color themes | P1 | TODO |  |  |  |  |
| F035-I | Implement: Define light and dark canvas surfaces with deliberate contrast | P1 | TODO |  |  |  |  |
| F036-V | Verify: define light and dark canvas surfaces with deliberate contrast | P1 | TODO |  |  |  |  |
| F037-I | Implement: Create an art-direction reference page for implementation consistency | P1 | TODO |  |  |  |  |
| F038-V | Verify: create an art-direction reference page for implementation consistency | P1 | TODO |  |  |  |  |
| F039-I | Implement: Document prohibited visual patterns such as gratuitous gradients and glassmorphism | P1 | TODO |  |  |  |  |
| F040-V | Verify: document prohibited visual patterns such as gratuitous gradients and glassmorphism | P1 | TODO |  |  |  |  |

## 02 — Design tokens and component foundations

| ID | Checkpoint | Pri | Status | Files | Evidence | Commit | Blocker |
|---|---|---|---|---|---|---|---|
| F041-I | Implement: Centralize foreground and background color tokens | P1 | DONE | web/src/app/globals.css | C: tokens in :root/.dark incl. --overlay; T: tsc+build |  |  |
| F042-V | Verify: centralize foreground and background color tokens | P1 | DONE | web/src/app/globals.css | C: tokens in :root/.dark incl. --overlay; T: tsc+build |  |  |
| F043-I | Implement: Centralize surface and overlay color tokens | P1 | DONE | web/src/app/globals.css | C: tokens in :root/.dark incl. --overlay; T: tsc+build |  |  |
| F044-V | Verify: centralize surface and overlay color tokens | P1 | DONE | web/src/app/globals.css | C: tokens in :root/.dark incl. --overlay; T: tsc+build |  |  |
| F045-I | Implement: Centralize border colors and divider treatments | P1 | TODO |  |  |  |  |
| F046-V | Verify: centralize border colors and divider treatments | P1 | TODO |  |  |  |  |
| F047-I | Implement: Centralize success, warning, error, and information semantic colors | P1 | DONE | web/src/app/globals.css | C: --info/--info-soft added; --shadow-2/3 + shadow-elev-1..3; T: build |  |  |
| F048-V | Verify: centralize success, warning, error, and information semantic colors | P1 | DONE | web/src/app/globals.css | C: --info/--info-soft added; --shadow-2/3 + shadow-elev-1..3; T: build |  |  |
| F049-I | Implement: Centralize shadow and elevation levels | P1 | DONE | web/src/app/globals.css | C: --info/--info-soft added; --shadow-2/3 + shadow-elev-1..3; T: build |  |  |
| F050-V | Verify: centralize shadow and elevation levels | P1 | DONE | web/src/app/globals.css | C: --info/--info-soft added; --shadow-2/3 + shadow-elev-1..3; T: build |  |  |
| F051-I | Implement: Centralize corner radius scales | P1 | TODO |  |  |  |  |
| F052-V | Verify: centralize corner radius scales | P1 | TODO |  |  |  |  |
| F053-I | Implement: Centralize spacing increments | P1 | TODO |  |  |  |  |
| F054-V | Verify: centralize spacing increments | P1 | TODO |  |  |  |  |
| F055-I | Implement: Centralize typography font-family stacks | P1 | TODO |  |  |  |  |
| F056-V | Verify: centralize typography font-family stacks | P1 | TODO |  |  |  |  |
| F057-I | Implement: Centralize font weights and tracking presets | P1 | TODO |  |  |  |  |
| F058-V | Verify: centralize font weights and tracking presets | P1 | TODO |  |  |  |  |
| F059-I | Implement: Centralize motion duration tokens | P1 | DONE | web/src/app/globals.css | C: --dur-*, --ease-out/--ease-in-out, --control-h/-touch, --z-* tokens; T: build |  |  |
| F060-V | Verify: centralize motion duration tokens | P1 | DONE | web/src/app/globals.css | C: --dur-*, --ease-out/--ease-in-out, --control-h/-touch, --z-* tokens; T: build |  |  |
| F061-I | Implement: Centralize easing curves | P1 | TODO |  |  |  |  |
| F062-V | Verify: centralize easing curves | P1 | TODO |  |  |  |  |
| F063-I | Implement: Centralize control heights for mouse and touch | P1 | TODO |  |  |  |  |
| F064-V | Verify: centralize control heights for mouse and touch | P1 | TODO |  |  |  |  |
| F065-I | Implement: Centralize z-index layering for menus, drawers, and dialogs | P1 | DONE | web/src/app/globals.css | C: --dur-*, --ease-out/--ease-in-out, --control-h/-touch, --z-* tokens; T: build |  |  |
| F066-V | Verify: centralize z-index layering for menus, drawers, and dialogs | P1 | DONE | web/src/app/globals.css | C: --dur-*, --ease-out/--ease-in-out, --control-h/-touch, --z-* tokens; T: build |  |  |
| F067-I | Implement: Create consistent button variants with disabled and loading states | P1 | TODO |  |  |  |  |
| F068-V | Verify: create consistent button variants with disabled and loading states | P1 | TODO |  |  |  |  |
| F069-I | Implement: Create compact input variants with visible labels | P1 | TODO |  |  |  |  |
| F070-V | Verify: create compact input variants with visible labels | P1 | TODO |  |  |  |  |
| F071-I | Implement: Create reusable tooltip and popover patterns | P1 | TODO |  |  |  |  |
| F072-V | Verify: create reusable tooltip and popover patterns | P1 | TODO |  |  |  |  |
| F073-I | Implement: Create reusable section header and page title patterns | P1 | TODO |  |  |  |  |
| F074-V | Verify: create reusable section header and page title patterns | P1 | TODO |  |  |  |  |
| F075-I | Implement: Create a consistent metric treatment for real, sourced counts | P1 | TODO |  |  |  |  |
| F076-V | Verify: create a consistent metric treatment for real, sourced counts | P1 | TODO |  |  |  |  |
| F077-I | Implement: Create reusable chip and badge components with meaningful semantics | P1 | TODO |  |  |  |  |
| F078-V | Verify: create reusable chip and badge components with meaningful semantics | P1 | TODO |  |  |  |  |
| F079-I | Implement: Create a visual component gallery used during QA | P1 | TODO |  |  |  |  |
| F080-V | Verify: create a visual component gallery used during QA | P1 | TODO |  |  |  |  |

## 03 — Responsive shell and information architecture

| ID | Checkpoint | Pri | Status | Files | Evidence | Commit | Blocker |
|---|---|---|---|---|---|---|---|
| F081-I | Implement: Create a single coherent app shell for all major routes | P0 | DONE | web/src/components/shell/AppShell.tsx | T: shell.test.tsx axe clean; S: after/1440-overview-light.jpg |  |  |
| F082-V | Verify: create a single coherent app shell for all major routes | P0 | DONE | web/src/components/shell/AppShell.tsx | T: shell.test.tsx axe clean; S: after/1440-overview-light.jpg |  |  |
| F083-I | Implement: Optimize the default laptop layout for 1280–1440 pixel viewports | P0 | TODO |  |  |  |  |
| F084-V | Verify: optimize the default laptop layout for 1280–1440 pixel viewports | P0 | TODO |  |  |  |  |
| F085-I | Implement: Keep the app comfortable at 1024 pixel laptop widths | P0 | TODO |  |  |  |  |
| F086-V | Verify: keep the app comfortable at 1024 pixel laptop widths | P0 | TODO |  |  |  |  |
| F087-I | Implement: Provide a deliberate two-column or drawer layout at tablet widths | P0 | TODO |  |  |  |  |
| F088-V | Verify: provide a deliberate two-column or drawer layout at tablet widths | P0 | TODO |  |  |  |  |
| F089-I | Implement: Provide a single-column mobile layout without horizontal overflow | P0 | DONE | globals.css, SystemPage, RoundTrip, ModelInspector, Explorer, 6 grids | M: scrollWidth audit 9 routes x 320/360/390/768/1024/1440 = 0px overflow (was up to 441px); S: after/390-roundtrip-light.jpg |  |  |
| F090-V | Verify: provide a single-column mobile layout without horizontal overflow | P0 | DONE | globals.css, SystemPage, RoundTrip, ModelInspector, Explorer, 6 grids | M: scrollWidth audit 9 routes x 320/360/390/768/1024/1440 = 0px overflow (was up to 441px); S: after/390-roundtrip-light.jpg |  |  |
| F091-I | Implement: Give the content area flexible max-width behavior by route | P0 | TODO |  |  |  |  |
| F092-V | Verify: give the content area flexible max-width behavior by route | P0 | TODO |  |  |  |  |
| F093-I | Implement: Make dense data panels resizable where appropriate | P0 | TODO |  |  |  |  |
| F094-V | Verify: make dense data panels resizable where appropriate | P0 | TODO |  |  |  |  |
| F095-I | Implement: Allow the graph to occupy most available working space | P0 | TODO |  |  |  |  |
| F096-V | Verify: allow the graph to occupy most available working space | P0 | TODO |  |  |  |  |
| F097-I | Implement: Keep important action controls visible without crowding the header | P0 | TODO |  |  |  |  |
| F098-V | Verify: keep important action controls visible without crowding the header | P0 | TODO |  |  |  |  |
| F099-I | Implement: Design a compact global status indicator for source and environment | P0 | TODO |  |  |  |  |
| F100-V | Verify: design a compact global status indicator for source and environment | P0 | TODO |  |  |  |  |
| F101-I | Implement: Create an unobtrusive page-level secondary navigation pattern | P0 | TODO |  |  |  |  |
| F102-V | Verify: create an unobtrusive page-level secondary navigation pattern | P0 | TODO |  |  |  |  |
| F103-I | Implement: Ensure route transitions retain predictable shell geometry | P0 | TODO |  |  |  |  |
| F104-V | Verify: ensure route transitions retain predictable shell geometry | P0 | TODO |  |  |  |  |
| F105-I | Implement: Provide context-specific back navigation that preserves user position | P0 | TODO |  |  |  |  |
| F106-V | Verify: provide context-specific back navigation that preserves user position | P0 | TODO |  |  |  |  |
| F107-I | Implement: Make application navigation readable when the sidebar is collapsed | P0 | DONE | AppShell.tsx | T: collapse test; rail links keep aria-label + title tooltip |  |  |
| F108-V | Verify: make application navigation readable when the sidebar is collapsed | P0 | DONE | AppShell.tsx | T: collapse test; rail links keep aria-label + title tooltip |  |  |
| F109-I | Implement: Support a small laptop viewport with browser zoom enabled | P0 | TODO |  |  |  |  |
| F110-V | Verify: support a small laptop viewport with browser zoom enabled | P0 | TODO |  |  |  |  |
| F111-I | Implement: Ensure main content starts beneath fixed or sticky app chrome | P0 | DONE | AppShell.tsx | S: sticky header above main; skip link to #main |  |  |
| F112-V | Verify: ensure main content starts beneath fixed or sticky app chrome | P0 | DONE | AppShell.tsx | S: sticky header above main; skip link to #main |  |  |
| F113-I | Implement: Avoid multiple competing nested scrollbars | P0 | TODO |  |  |  |  |
| F114-V | Verify: avoid multiple competing nested scrollbars | P0 | TODO |  |  |  |  |
| F115-I | Implement: Define safe-area padding for phone notches and gesture areas | P0 | DONE | globals.css,AppShell.tsx | C: --safe-* env() insets on header/drawer/main |  |  |
| F116-V | Verify: define safe-area padding for phone notches and gesture areas | P0 | DOING |  | No notched device or simulator check yet |  |  |
| F117-I | Implement: Prevent sticky elements from obscuring content and controls | P0 | TODO |  |  |  |  |
| F118-V | Verify: prevent sticky elements from obscuring content and controls | P0 | TODO |  |  |  |  |
| F119-I | Implement: Keep the UI usable at 200 percent browser zoom | P0 | TODO |  |  |  |  |
| F120-V | Verify: keep the UI usable at 200 percent browser zoom | P0 | TODO |  |  |  |  |

## 04 — Navigation, orientation, and discoverability

| ID | Checkpoint | Pri | Status | Files | Evidence | Commit | Blocker |
|---|---|---|---|---|---|---|---|
| F121-I | Implement: Clarify the difference between Overview, Explorer, Studio, and Intelligence | P0 | TODO |  |  |  |  |
| F122-V | Verify: clarify the difference between Overview, Explorer, Studio, and Intelligence | P0 | TODO |  |  |  |  |
| F123-I | Implement: Use plain-language descriptions for less familiar semantic concepts | P0 | TODO |  |  |  |  |
| F124-V | Verify: use plain-language descriptions for less familiar semantic concepts | P0 | TODO |  |  |  |  |
| F125-I | Implement: Provide a compact desktop navigation rail or sidebar | P0 | DONE | AppShell.tsx | T: aria-current test; inert closed drawer, aria-modal, Escape restores focus (shell.test.tsx); S: after/390-nav-drawer-light.jpg |  |  |
| F126-V | Verify: provide a compact desktop navigation rail or sidebar | P0 | DONE | AppShell.tsx | T: aria-current test; inert closed drawer, aria-modal, Escape restores focus (shell.test.tsx); S: after/390-nav-drawer-light.jpg |  |  |
| F127-I | Implement: Provide mobile navigation that does not cover core interactions unexpectedly | P0 | TODO |  |  |  |  |
| F128-V | Verify: provide mobile navigation that does not cover core interactions unexpectedly | P0 | TODO |  |  |  |  |
| F129-I | Implement: Visually distinguish the active route from nearby destinations | P0 | DONE | AppShell.tsx | T: aria-current test; inert closed drawer, aria-modal, Escape restores focus (shell.test.tsx); S: after/390-nav-drawer-light.jpg |  |  |
| F130-V | Verify: visually distinguish the active route from nearby destinations | P0 | DONE | AppShell.tsx | T: aria-current test; inert closed drawer, aria-modal, Escape restores focus (shell.test.tsx); S: after/390-nav-drawer-light.jpg |  |  |
| F131-I | Implement: Add meaningful breadcrumbs only when navigation depth warrants them | P0 | TODO |  |  |  |  |
| F132-V | Verify: add meaningful breadcrumbs only when navigation depth warrants them | P0 | TODO |  |  |  |  |
| F133-I | Implement: Keep route labels consistent across menus and headers | P0 | TODO |  |  |  |  |
| F134-V | Verify: keep route labels consistent across menus and headers | P0 | TODO |  |  |  |  |
| F135-I | Implement: Preserve selected workspace state in appropriate URL parameters | P0 | TODO |  |  |  |  |
| F136-V | Verify: preserve selected workspace state in appropriate URL parameters | P0 | TODO |  |  |  |  |
| F137-I | Implement: Provide keyboard shortcuts for a few high-value actions | P0 | DONE | AppShell.tsx,CommandPalette.tsx | T: Ctrl+K opens palette test; / outside fields |  |  |
| F138-V | Verify: provide keyboard shortcuts for a few high-value actions | P0 | DONE | AppShell.tsx,CommandPalette.tsx | T: Ctrl+K opens palette test; / outside fields |  |  |
| F139-I | Implement: Show available shortcuts in an accessible help surface | P0 | DONE | CommandPalette.tsx | C: shortcut footer in palette |  |  |
| F140-V | Verify: show available shortcuts in an accessible help surface | P0 | DOING |  | Footer hidden below sm; no dedicated help dialog yet |  |  |
| F141-I | Implement: Ensure top-level navigation never becomes a carousel | P0 | DONE | CommandPalette.tsx,AppShell.tsx | T: palette route filter + entity search tests; live: 'atl' -> Atlas Billing; explicit empty/searching states |  |  |
| F142-V | Verify: ensure top-level navigation never becomes a carousel | P0 | DONE | CommandPalette.tsx,AppShell.tsx | T: palette route filter + entity search tests; live: 'atl' -> Atlas Billing; explicit empty/searching states |  |  |
| F143-I | Implement: Create a clear global search entry point or route-specific search | P0 | TODO |  |  |  |  |
| F144-V | Verify: create a clear global search entry point or route-specific search | P0 | TODO |  |  |  |  |
| F145-I | Implement: Provide useful search suggestions based on actual available entities | P0 | TODO |  |  |  |  |
| F146-V | Verify: provide useful search suggestions based on actual available entities | P0 | TODO |  |  |  |  |
| F147-I | Implement: Make empty search results explicit rather than leaving a blank pane | P0 | DONE | CommandPalette.tsx,AppShell.tsx | T: palette route filter + entity search tests; live: 'atl' -> Atlas Billing; explicit empty/searching states |  |  |
| F148-V | Verify: make empty search results explicit rather than leaving a blank pane | P0 | DONE | CommandPalette.tsx,AppShell.tsx | T: palette route filter + entity search tests; live: 'atl' -> Atlas Billing; explicit empty/searching states |  |  |
| F149-I | Implement: Offer a visible clear-filter action wherever filters can accumulate | P0 | TODO |  |  |  |  |
| F150-V | Verify: offer a visible clear-filter action wherever filters can accumulate | P0 | TODO |  |  |  |  |
| F151-I | Implement: Provide a clear way to return to the full graph from focus mode | P0 | TODO |  |  |  |  |
| F152-V | Verify: provide a clear way to return to the full graph from focus mode | P0 | TODO |  |  |  |  |
| F153-I | Implement: Make page headings explain the user task rather than the technology alone | P0 | TODO |  |  |  |  |
| F154-V | Verify: make page headings explain the user task rather than the technology alone | P0 | TODO |  |  |  |  |
| F155-I | Implement: Include contextual help for ontology, Ossie, and provenance terms | P0 | TODO |  |  |  |  |
| F156-V | Verify: include contextual help for ontology, Ossie, and provenance terms | P0 | TODO |  |  |  |  |
| F157-I | Implement: Keep technical documentation links in secondary locations | P0 | TODO |  |  |  |  |
| F158-V | Verify: keep technical documentation links in secondary locations | P0 | TODO |  |  |  |  |
| F159-I | Implement: Ensure browser back and forward navigation behaves predictably | P0 | TODO |  |  |  |  |
| F160-V | Verify: ensure browser back and forward navigation behaves predictably | P0 | TODO |  |  |  |  |

## 05 — Typography, content density, and readable data

| ID | Checkpoint | Pri | Status | Files | Evidence | Commit | Blocker |
|---|---|---|---|---|---|---|---|
| F161-I | Implement: Create a type scale for display, headings, body, label, and code | P1 | TODO |  |  |  |  |
| F162-V | Verify: create a type scale for display, headings, body, label, and code | P1 | TODO |  |  |  |  |
| F163-I | Implement: Select a reliable readable UI font with proper fallbacks | P1 | TODO |  |  |  |  |
| F164-V | Verify: select a reliable readable UI font with proper fallbacks | P1 | TODO |  |  |  |  |
| F165-I | Implement: Use a distinct monospace style for model names and SQL expressions | P1 | TODO |  |  |  |  |
| F166-V | Verify: use a distinct monospace style for model names and SQL expressions | P1 | TODO |  |  |  |  |
| F167-I | Implement: Maintain readable line height in long explanatory panels | P1 | TODO |  |  |  |  |
| F168-V | Verify: maintain readable line height in long explanatory panels | P1 | TODO |  |  |  |  |
| F169-I | Implement: Keep paragraph widths short enough for quick scanning | P1 | TODO |  |  |  |  |
| F170-V | Verify: keep paragraph widths short enough for quick scanning | P1 | TODO |  |  |  |  |
| F171-I | Implement: Use tabular numerals for metrics and timestamps where useful | P1 | TODO |  |  |  |  |
| F172-V | Verify: use tabular numerals for metrics and timestamps where useful | P1 | TODO |  |  |  |  |
| F173-I | Implement: Give numbers and their units distinct but balanced emphasis | P1 | TODO |  |  |  |  |
| F174-V | Verify: give numbers and their units distinct but balanced emphasis | P1 | TODO |  |  |  |  |
| F175-I | Implement: Distinguish labels from values using hierarchy rather than tiny text | P1 | TODO |  |  |  |  |
| F176-V | Verify: distinguish labels from values using hierarchy rather than tiny text | P1 | TODO |  |  |  |  |
| F177-I | Implement: Avoid uppercase labels across dense blocks of content | P1 | TODO |  |  |  |  |
| F178-V | Verify: avoid uppercase labels across dense blocks of content | P1 | TODO |  |  |  |  |
| F179-I | Implement: Prevent long identifiers from escaping cards or side panels | P1 | TODO |  |  |  |  |
| F180-V | Verify: prevent long identifiers from escaping cards or side panels | P1 | TODO |  |  |  |  |
| F181-I | Implement: Provide truncation with access to the full value on demand | P1 | TODO |  |  |  |  |
| F182-V | Verify: provide truncation with access to the full value on demand | P1 | TODO |  |  |  |  |
| F183-I | Implement: Use consistent timestamp display with clear timezone information | P1 | TODO |  |  |  |  |
| F184-V | Verify: use consistent timestamp display with clear timezone information | P1 | TODO |  |  |  |  |
| F185-I | Implement: Use concise, human-readable status language | P1 | TODO |  |  |  |  |
| F186-V | Verify: use concise, human-readable status language | P1 | TODO |  |  |  |  |
| F187-I | Implement: Replace jargon-only headings with understandable descriptions | P1 | TODO |  |  |  |  |
| F188-V | Verify: replace jargon-only headings with understandable descriptions | P1 | TODO |  |  |  |  |
| F189-I | Implement: Make graph labels readable without requiring zoom to extremes | P1 | TODO |  |  |  |  |
| F190-V | Verify: make graph labels readable without requiring zoom to extremes | P1 | TODO |  |  |  |  |
| F191-I | Implement: Use precise copy for fixture, live, verified, and unavailable states | P1 | TODO |  |  |  |  |
| F192-V | Verify: use precise copy for fixture, live, verified, and unavailable states | P1 | TODO |  |  |  |  |
| F193-I | Implement: Use microcopy that explains what each primary action will do | P1 | TODO |  |  |  |  |
| F194-V | Verify: use microcopy that explains what each primary action will do | P1 | TODO |  |  |  |  |
| F195-I | Implement: Distinguish headings, tables, and code with intentional rhythm | P1 | TODO |  |  |  |  |
| F196-V | Verify: distinguish headings, tables, and code with intentional rhythm | P1 | TODO |  |  |  |  |
| F197-I | Implement: Preserve text selection and copying throughout the interface | P1 | TODO |  |  |  |  |
| F198-V | Verify: preserve text selection and copying throughout the interface | P1 | TODO |  |  |  |  |
| F199-I | Implement: Provide readable empty states without verbose paragraphs | P1 | TODO |  |  |  |  |
| F200-V | Verify: provide readable empty states without verbose paragraphs | P1 | TODO |  |  |  |  |

## 06 — Theme and visual adaptability

| ID | Checkpoint | Pri | Status | Files | Evidence | Commit | Blocker |
|---|---|---|---|---|---|---|---|
| F201-I | Implement: Refine the light theme as a primary fully designed experience | P1 | TODO |  |  |  |  |
| F202-V | Verify: refine the light theme as a primary fully designed experience | P1 | TODO |  |  |  |  |
| F203-I | Implement: Refine the dark theme as a primary fully designed experience | P1 | TODO |  |  |  |  |
| F204-V | Verify: refine the dark theme as a primary fully designed experience | P1 | TODO |  |  |  |  |
| F205-I | Implement: Ensure graph nodes remain legible on both canvas themes | P1 | TODO |  |  |  |  |
| F206-V | Verify: ensure graph nodes remain legible on both canvas themes | P1 | TODO |  |  |  |  |
| F207-I | Implement: Use theme-aware syntax highlighting for YAML | P1 | TODO |  |  |  |  |
| F208-V | Verify: use theme-aware syntax highlighting for YAML | P1 | TODO |  |  |  |  |
| F209-I | Implement: Use theme-aware colors for relationship edges | P1 | TODO |  |  |  |  |
| F210-V | Verify: use theme-aware colors for relationship edges | P1 | TODO |  |  |  |  |
| F211-I | Implement: Use theme-aware focus and selection outlines | P1 | TODO |  |  |  |  |
| F212-V | Verify: use theme-aware focus and selection outlines | P1 | TODO |  |  |  |  |
| F213-I | Implement: Preserve chart and metric distinctions in monochrome where possible | P1 | TODO |  |  |  |  |
| F214-V | Verify: preserve chart and metric distinctions in monochrome where possible | P1 | TODO |  |  |  |  |
| F215-I | Implement: Use system theme as the first-run default | P1 | TODO |  |  |  |  |
| F216-V | Verify: use system theme as the first-run default | P1 | TODO |  |  |  |  |
| F217-I | Implement: Allow user choice between light and dark appearance | P1 | TODO |  |  |  |  |
| F218-V | Verify: allow user choice between light and dark appearance | P1 | TODO |  |  |  |  |
| F219-I | Implement: Prevent flash of incorrect theme at initial render | P1 | TODO |  |  |  |  |
| F220-V | Verify: prevent flash of incorrect theme at initial render | P1 | TODO |  |  |  |  |
| F221-I | Implement: Respect OS high-contrast preferences when possible | P1 | TODO |  |  |  |  |
| F222-V | Verify: respect OS high-contrast preferences when possible | P1 | TODO |  |  |  |  |
| F223-I | Implement: Use semantic color tokens instead of hard-coded per-page values | P1 | TODO |  |  |  |  |
| F224-V | Verify: use semantic color tokens instead of hard-coded per-page values | P1 | TODO |  |  |  |  |
| F225-I | Implement: Avoid dark-on-dark panels with insufficient contrast | P1 | TODO |  |  |  |  |
| F226-V | Verify: avoid dark-on-dark panels with insufficient contrast | P1 | TODO |  |  |  |  |
| F227-I | Implement: Avoid excessively bright white overlays in dark mode | P1 | TODO |  |  |  |  |
| F228-V | Verify: avoid excessively bright white overlays in dark mode | P1 | TODO |  |  |  |  |
| F229-I | Implement: Keep borders visible across varied display brightness | P1 | TODO |  |  |  |  |
| F230-V | Verify: keep borders visible across varied display brightness | P1 | TODO |  |  |  |  |
| F231-I | Implement: Ensure positive and negative states are not encoded only by color | P1 | TODO |  |  |  |  |
| F232-V | Verify: ensure positive and negative states are not encoded only by color | P1 | TODO |  |  |  |  |
| F233-I | Implement: Provide stable hover states under both themes | P1 | TODO |  |  |  |  |
| F234-V | Verify: provide stable hover states under both themes | P1 | TODO |  |  |  |  |
| F235-I | Implement: Provide clear disabled-state contrast | P1 | TODO |  |  |  |  |
| F236-V | Verify: provide clear disabled-state contrast | P1 | TODO |  |  |  |  |
| F237-I | Implement: Tune the graph minimap to match the active theme | P1 | TODO |  |  |  |  |
| F238-V | Verify: tune the graph minimap to match the active theme | P1 | TODO |  |  |  |  |
| F239-I | Implement: Keep theme changes smooth without animating the whole interface excessively | P1 | TODO |  |  |  |  |
| F240-V | Verify: keep theme changes smooth without animating the whole interface excessively | P1 | TODO |  |  |  |  |

## 07 — Motion system and microinteractions

| ID | Checkpoint | Pri | Status | Files | Evidence | Commit | Blocker |
|---|---|---|---|---|---|---|---|
| F241-I | Implement: Define a small reusable motion language for the product | P2 | DONE | globals.css | C: rv-fade/rv-pop/rv-sheet + duration/easing tokens |  |  |
| F242-V | Verify: define a small reusable motion language for the product | P2 | DONE | globals.css | C: rv-fade/rv-pop/rv-sheet + duration/easing tokens |  |  |
| F243-I | Implement: Use purposeful page entrance transitions rather than decorative movement | P2 | TODO |  |  |  |  |
| F244-V | Verify: use purposeful page entrance transitions rather than decorative movement | P2 | TODO |  |  |  |  |
| F245-I | Implement: Animate navigation selection with restrained motion | P2 | DONE | AppShell.tsx | C: scale-y indicator, transform drawer; T: drawer focus test |  |  |
| F246-V | Verify: animate navigation selection with restrained motion | P2 | DONE | AppShell.tsx | C: scale-y indicator, transform drawer; T: drawer focus test |  |  |
| F247-I | Implement: Animate drawer open and close with correct focus behavior | P2 | DONE | AppShell.tsx | C: scale-y indicator, transform drawer; T: drawer focus test |  |  |
| F248-V | Verify: animate drawer open and close with correct focus behavior | P2 | DONE | AppShell.tsx | C: scale-y indicator, transform drawer; T: drawer focus test |  |  |
| F249-I | Implement: Animate panel resizing only when it improves orientation | P2 | TODO |  |  |  |  |
| F250-V | Verify: animate panel resizing only when it improves orientation | P2 | TODO |  |  |  |  |
| F251-I | Implement: Use subtle hover feedback on interactive cards | P2 | TODO |  |  |  |  |
| F252-V | Verify: use subtle hover feedback on interactive cards | P2 | TODO |  |  |  |  |
| F253-I | Implement: Use subtle pressed-state feedback on buttons | P2 | TODO |  |  |  |  |
| F254-V | Verify: use subtle pressed-state feedback on buttons | P2 | TODO |  |  |  |  |
| F255-I | Implement: Animate selected graph node emphasis without pulsing indefinitely | P2 | TODO |  |  |  |  |
| F256-V | Verify: animate selected graph node emphasis without pulsing indefinitely | P2 | TODO |  |  |  |  |
| F257-I | Implement: Animate revealed graph paths only for intentional user actions | P2 | TODO |  |  |  |  |
| F258-V | Verify: animate revealed graph paths only for intentional user actions | P2 | TODO |  |  |  |  |
| F259-I | Implement: Provide graceful skeleton loading for asynchronous panels | P2 | TODO |  |  |  |  |
| F260-V | Verify: provide graceful skeleton loading for asynchronous panels | P2 | TODO |  |  |  |  |
| F261-I | Implement: Use a compact loading indicator for actions with unknown duration | P2 | TODO |  |  |  |  |
| F262-V | Verify: use a compact loading indicator for actions with unknown duration | P2 | TODO |  |  |  |  |
| F263-I | Implement: Animate filtering results with layout stability | P2 | TODO |  |  |  |  |
| F264-V | Verify: animate filtering results with layout stability | P2 | TODO |  |  |  |  |
| F265-I | Implement: Use transition timing that keeps interactions feeling instant | P2 | TODO |  |  |  |  |
| F266-V | Verify: use transition timing that keeps interactions feeling instant | P2 | TODO |  |  |  |  |
| F267-I | Implement: Keep motion smooth on integrated graphics hardware | P2 | TODO |  |  |  |  |
| F268-V | Verify: keep motion smooth on integrated graphics hardware | P2 | TODO |  |  |  |  |
| F269-I | Implement: Use CSS transforms and opacity where practical for animation | P2 | DONE | globals.css | C: animations use transform/opacity only |  |  |
| F270-V | Verify: use CSS transforms and opacity where practical for animation | P2 | DONE | globals.css | C: animations use transform/opacity only |  |  |
| F271-I | Implement: Avoid expensive animated blur across large surfaces | P2 | TODO |  |  |  |  |
| F272-V | Verify: avoid expensive animated blur across large surfaces | P2 | TODO |  |  |  |  |
| F273-I | Implement: Avoid perpetual decorative animations that drain battery | P2 | TODO |  |  |  |  |
| F274-V | Verify: avoid perpetual decorative animations that drain battery | P2 | TODO |  |  |  |  |
| F275-I | Implement: Support prefers-reduced-motion across all animated features | P2 | DONE | globals.css | C: prefers-reduced-motion block zeroes animation/transition |  |  |
| F276-V | Verify: support prefers-reduced-motion across all animated features | P2 | TODO |  |  |  |  |
| F277-I | Implement: Keep screen-reader announcements independent of visual motion | P2 | TODO |  |  |  |  |
| F278-V | Verify: keep screen-reader announcements independent of visual motion | P2 | TODO |  |  |  |  |
| F279-I | Implement: Create a motion demo page for review and regression checks | P2 | TODO |  |  |  |  |
| F280-V | Verify: create a motion demo page for review and regression checks | P2 | TODO |  |  |  |  |

## 08 — Mobile interaction and touch ergonomics

| ID | Checkpoint | Pri | Status | Files | Evidence | Commit | Blocker |
|---|---|---|---|---|---|---|---|
| F281-I | Implement: Design the app at a narrow 320 pixel viewport without overflow | P0 | TODO |  |  |  |  |
| F282-V | Verify: design the app at a narrow 320 pixel viewport without overflow | P0 | TODO |  |  |  |  |
| F283-I | Implement: Design common 360 and 390 pixel phone layouts | P0 | TODO |  |  |  |  |
| F284-V | Verify: design common 360 and 390 pixel phone layouts | P0 | TODO |  |  |  |  |
| F285-I | Implement: Support tall phone screens and short landscape screens | P0 | TODO |  |  |  |  |
| F286-V | Verify: support tall phone screens and short landscape screens | P0 | TODO |  |  |  |  |
| F287-I | Implement: Provide touch-friendly controls with adequate hit targets | P0 | TODO |  |  |  |  |
| F288-V | Verify: provide touch-friendly controls with adequate hit targets | P0 | TODO |  |  |  |  |
| F289-I | Implement: Keep primary graph actions reachable on phones | P0 | TODO |  |  |  |  |
| F290-V | Verify: keep primary graph actions reachable on phones | P0 | TODO |  |  |  |  |
| F291-I | Implement: Offer a full-screen graph mode on mobile | P0 | TODO |  |  |  |  |
| F292-V | Verify: offer a full-screen graph mode on mobile | P0 | TODO |  |  |  |  |
| F293-I | Implement: Use a bottom sheet or modal for entity details on mobile | P0 | TODO |  |  |  |  |
| F294-V | Verify: use a bottom sheet or modal for entity details on mobile | P0 | TODO |  |  |  |  |
| F295-I | Implement: Allow dismissing mobile panels using obvious controls | P0 | TODO |  |  |  |  |
| F296-V | Verify: allow dismissing mobile panels using obvious controls | P0 | TODO |  |  |  |  |
| F297-I | Implement: Prevent hidden overlays from intercepting taps | P0 | TODO |  |  |  |  |
| F298-V | Verify: prevent hidden overlays from intercepting taps | P0 | TODO |  |  |  |  |
| F299-I | Implement: Ensure long model names wrap or truncate responsibly | P0 | TODO |  |  |  |  |
| F300-V | Verify: ensure long model names wrap or truncate responsibly | P0 | TODO |  |  |  |  |
| F301-I | Implement: Handle the mobile keyboard without hiding the active input | P0 | TODO |  |  |  |  |
| F302-V | Verify: handle the mobile keyboard without hiding the active input | P0 | TODO |  |  |  |  |
| F303-I | Implement: Support touch pan and pinch zoom for the graph | P0 | TODO |  |  |  |  |
| F304-V | Verify: support touch pan and pinch zoom for the graph | P0 | TODO |  |  |  |  |
| F305-I | Implement: Provide an alternative to hover-only information | P0 | TODO |  |  |  |  |
| F306-V | Verify: provide an alternative to hover-only information | P0 | TODO |  |  |  |  |
| F307-I | Implement: Use responsive typography without tiny labels | P0 | TODO |  |  |  |  |
| F308-V | Verify: use responsive typography without tiny labels | P0 | TODO |  |  |  |  |
| F309-I | Implement: Make tables horizontally scroll only when unavoidable | P0 | TODO |  |  |  |  |
| F310-V | Verify: make tables horizontally scroll only when unavoidable | P0 | TODO |  |  |  |  |
| F311-I | Implement: Keep code/YAML views usable in narrow screens | P0 | TODO |  |  |  |  |
| F312-V | Verify: keep code/YAML views usable in narrow screens | P0 | TODO |  |  |  |  |
| F313-I | Implement: Avoid forcing a tiny three-column layout on mobile | P0 | TODO |  |  |  |  |
| F314-V | Verify: avoid forcing a tiny three-column layout on mobile | P0 | TODO |  |  |  |  |
| F315-I | Implement: Honor safe area insets for sticky bottom controls | P0 | TODO |  |  |  |  |
| F316-V | Verify: honor safe area insets for sticky bottom controls | P0 | TODO |  |  |  |  |
| F317-I | Implement: Prevent accidental page scrolling while directly manipulating the graph | P0 | TODO |  |  |  |  |
| F318-V | Verify: prevent accidental page scrolling while directly manipulating the graph | P0 | TODO |  |  |  |  |
| F319-I | Implement: Test mobile navigation with a screen reader and touch simulation | P0 | TODO |  |  |  |  |
| F320-V | Verify: test mobile navigation with a screen reader and touch simulation | P0 | TODO |  |  |  |  |

## 09 — Accessibility and inclusive interaction

| ID | Checkpoint | Pri | Status | Files | Evidence | Commit | Blocker |
|---|---|---|---|---|---|---|---|
| F321-I | Implement: Use a logical heading hierarchy on every route | P0 | TODO |  |  |  |  |
| F322-V | Verify: use a logical heading hierarchy on every route | P0 | TODO |  |  |  |  |
| F323-I | Implement: Use landmarks for navigation, main content, and complementary panels | P0 | TODO |  |  |  |  |
| F324-V | Verify: use landmarks for navigation, main content, and complementary panels | P0 | TODO |  |  |  |  |
| F325-I | Implement: Give icon-only buttons accessible names | P0 | TODO |  |  |  |  |
| F326-V | Verify: give icon-only buttons accessible names | P0 | TODO |  |  |  |  |
| F327-I | Implement: Give inputs persistent programmatic labels | P0 | TODO |  |  |  |  |
| F328-V | Verify: give inputs persistent programmatic labels | P0 | TODO |  |  |  |  |
| F329-I | Implement: Expose form validation errors accessibly | P0 | TODO |  |  |  |  |
| F330-V | Verify: expose form validation errors accessibly | P0 | TODO |  |  |  |  |
| F331-I | Implement: Ensure all interactive controls are keyboard reachable | P0 | TODO |  |  |  |  |
| F332-V | Verify: ensure all interactive controls are keyboard reachable | P0 | TODO |  |  |  |  |
| F333-I | Implement: Use visible keyboard focus indicators | P0 | TODO |  |  |  |  |
| F334-V | Verify: use visible keyboard focus indicators | P0 | TODO |  |  |  |  |
| F335-I | Implement: Trap and restore focus correctly in modal dialogs | P0 | TODO |  |  |  |  |
| F336-V | Verify: trap and restore focus correctly in modal dialogs | P0 | TODO |  |  |  |  |
| F337-I | Implement: Provide escape-to-close behavior for overlays | P0 | TODO |  |  |  |  |
| F338-V | Verify: provide escape-to-close behavior for overlays | P0 | TODO |  |  |  |  |
| F339-I | Implement: Make selected navigation state programmatically available | P0 | TODO |  |  |  |  |
| F340-V | Verify: make selected navigation state programmatically available | P0 | TODO |  |  |  |  |
| F341-I | Implement: Give graph nodes accessible names and roles where feasible | P0 | TODO |  |  |  |  |
| F342-V | Verify: give graph nodes accessible names and roles where feasible | P0 | TODO |  |  |  |  |
| F343-I | Implement: Provide an alternative textual graph relationship list | P0 | TODO |  |  |  |  |
| F344-V | Verify: provide an alternative textual graph relationship list | P0 | TODO |  |  |  |  |
| F345-I | Implement: Announce asynchronous result changes appropriately | P0 | TODO |  |  |  |  |
| F346-V | Verify: announce asynchronous result changes appropriately | P0 | TODO |  |  |  |  |
| F347-I | Implement: Keep contrast suitable for ordinary text | P0 | TODO |  |  |  |  |
| F348-V | Verify: keep contrast suitable for ordinary text | P0 | TODO |  |  |  |  |
| F349-I | Implement: Keep contrast suitable for essential nontext controls | P0 | TODO |  |  |  |  |
| F350-V | Verify: keep contrast suitable for essential nontext controls | P0 | TODO |  |  |  |  |
| F351-I | Implement: Avoid color-only severity and status indicators | P0 | TODO |  |  |  |  |
| F352-V | Verify: avoid color-only severity and status indicators | P0 | TODO |  |  |  |  |
| F353-I | Implement: Respect reduced-motion preferences | P0 | TODO |  |  |  |  |
| F354-V | Verify: respect reduced-motion preferences | P0 | TODO |  |  |  |  |
| F355-I | Implement: Avoid auto-playing audio or motion that cannot be stopped | P0 | TODO |  |  |  |  |
| F356-V | Verify: avoid auto-playing audio or motion that cannot be stopped | P0 | TODO |  |  |  |  |
| F357-I | Implement: Preserve reading order when responsive layouts rearrange panels | P0 | TODO |  |  |  |  |
| F358-V | Verify: preserve reading order when responsive layouts rearrange panels | P0 | TODO |  |  |  |  |
| F359-I | Implement: Run automated and manual accessibility checks on primary flows | P0 | TODO |  |  |  |  |
| F360-V | Verify: run automated and manual accessibility checks on primary flows | P0 | TODO |  |  |  |  |

## 10 — Overview and first-run experience

| ID | Checkpoint | Pri | Status | Files | Evidence | Commit | Blocker |
|---|---|---|---|---|---|---|---|
| F361-I | Implement: Create a visually compelling but functional Overview landing screen | P1 | TODO |  |  |  |  |
| F362-V | Verify: create a visually compelling but functional Overview landing screen | P1 | TODO |  |  |  |  |
| F363-I | Implement: Write a concise headline explaining Revora in plain language | P1 | TODO |  |  |  |  |
| F364-V | Verify: write a concise headline explaining Revora in plain language | P1 | TODO |  |  |  |  |
| F365-I | Implement: Show source/environment status without dominating the page | P1 | TODO |  |  |  |  |
| F366-V | Verify: show source/environment status without dominating the page | P1 | TODO |  |  |  |  |
| F367-I | Implement: Provide a short guided orientation to the main workspaces | P1 | TODO |  |  |  |  |
| F368-V | Verify: provide a short guided orientation to the main workspaces | P1 | TODO |  |  |  |  |
| F369-I | Implement: Use evidence-backed real metrics rather than filler statistics | P1 | TODO |  |  |  |  |
| F370-V | Verify: use evidence-backed real metrics rather than filler statistics | P1 | TODO |  |  |  |  |
| F371-I | Implement: Show the most important incident-health information first | P1 | TODO |  |  |  |  |
| F372-V | Verify: show the most important incident-health information first | P1 | TODO |  |  |  |  |
| F373-I | Implement: Provide a visual entry into the enterprise relationship graph | P1 | TODO |  |  |  |  |
| F374-V | Verify: provide a visual entry into the enterprise relationship graph | P1 | TODO |  |  |  |  |
| F375-I | Implement: Provide a clear entry point to inspect Apache Ossie models | P1 | TODO |  |  |  |  |
| F376-V | Verify: provide a clear entry point to inspect Apache Ossie models | P1 | TODO |  |  |  |  |
| F377-I | Implement: Show a compact recent-activity or verification panel only if data exists | P1 | TODO |  |  |  |  |
| F378-V | Verify: show a compact recent-activity or verification panel only if data exists | P1 | TODO |  |  |  |  |
| F379-I | Implement: Explain that the initial domain is synthetic IT operations | P1 | TODO |  |  |  |  |
| F380-V | Verify: explain that the initial domain is synthetic IT operations | P1 | TODO |  |  |  |  |
| F381-I | Implement: Explain the difference between demo fixtures and live Snowflake data | P1 | TODO |  |  |  |  |
| F382-V | Verify: explain the difference between demo fixtures and live Snowflake data | P1 | TODO |  |  |  |  |
| F383-I | Implement: Design a useful empty state when no database connection is configured | P1 | TODO |  |  |  |  |
| F384-V | Verify: design a useful empty state when no database connection is configured | P1 | TODO |  |  |  |  |
| F385-I | Implement: Provide a one-click transition from a metric into relevant entities | P1 | TODO |  |  |  |  |
| F386-V | Verify: provide a one-click transition from a metric into relevant entities | P1 | TODO |  |  |  |  |
| F387-I | Implement: Make summary cards actionable only when they have real destinations | P1 | TODO |  |  |  |  |
| F388-V | Verify: make summary cards actionable only when they have real destinations | P1 | TODO |  |  |  |  |
| F389-I | Implement: Use data density that fits a typical laptop screen | P1 | TODO |  |  |  |  |
| F390-V | Verify: use data density that fits a typical laptop screen | P1 | TODO |  |  |  |  |
| F391-I | Implement: Use tasteful motion to introduce the ontology concept | P1 | TODO |  |  |  |  |
| F392-V | Verify: use tasteful motion to introduce the ontology concept | P1 | TODO |  |  |  |  |
| F393-I | Implement: Offer concise context without onboarding popups | P1 | TODO |  |  |  |  |
| F394-V | Verify: offer concise context without onboarding popups | P1 | TODO |  |  |  |  |
| F395-I | Implement: Avoid fabricated customer quotes, logos, or adoption metrics | P1 | TODO |  |  |  |  |
| F396-V | Verify: avoid fabricated customer quotes, logos, or adoption metrics | P1 | TODO |  |  |  |  |
| F397-I | Implement: Ensure all calculations and labels trace to backend responses | P1 | TODO |  |  |  |  |
| F398-V | Verify: ensure all calculations and labels trace to backend responses | P1 | TODO |  |  |  |  |
| F399-I | Implement: Provide a fast path to the Explorer from the Overview | P1 | TODO |  |  |  |  |
| F400-V | Verify: provide a fast path to the Explorer from the Overview | P1 | TODO |  |  |  |  |

## 11 — Graph canvas composition and visual hierarchy

| ID | Checkpoint | Pri | Status | Files | Evidence | Commit | Blocker |
|---|---|---|---|---|---|---|---|
| F401-I | Implement: Give the interactive graph a spacious dedicated canvas | P1 | DONE | web/src/components/explorer/Explorer.tsx | M: canvas 1280:704px 1440:864px 1920:1084px (baseline ~350px@1440); full screen 1120x821@1440; phones 390x639; S: after/1440-explorer-fullscreen-light.jpg |  |  |
| F402-V | Verify: give the interactive graph a spacious dedicated canvas | P1 | DONE | web/src/components/explorer/Explorer.tsx | M: canvas 1280:704px 1440:864px 1920:1084px (baseline ~350px@1440); full screen 1120x821@1440; phones 390x639; S: after/1440-explorer-fullscreen-light.jpg |  |  |
| F403-I | Implement: Build a coherent node design for Department entities | P1 | TODO |  |  |  |  |
| F404-V | Verify: build a coherent node design for Department entities | P1 | TODO |  |  |  |  |
| F405-I | Implement: Build a coherent node design for Application entities | P1 | TODO |  |  |  |  |
| F406-V | Verify: build a coherent node design for Application entities | P1 | TODO |  |  |  |  |
| F407-I | Implement: Build a coherent node design for CloudResource entities | P1 | TODO |  |  |  |  |
| F408-V | Verify: build a coherent node design for CloudResource entities | P1 | TODO |  |  |  |  |
| F409-I | Implement: Build a coherent node design for Incident entities | P1 | TODO |  |  |  |  |
| F410-V | Verify: build a coherent node design for Incident entities | P1 | TODO |  |  |  |  |
| F411-I | Implement: Show edge direction without excessive visual noise | P1 | TODO |  |  |  |  |
| F412-V | Verify: show edge direction without excessive visual noise | P1 | TODO |  |  |  |  |
| F413-I | Implement: Use distinct labels for ownedBy, supports, and affects relationships | P1 | TODO |  |  |  |  |
| F414-V | Verify: use distinct labels for ownedBy, supports, and affects relationships | P1 | TODO |  |  |  |  |
| F415-I | Implement: Make higher-level ontology classes discoverable without confusing them with instances | P1 | TODO |  |  |  |  |
| F416-V | Verify: make higher-level ontology classes discoverable without confusing them with instances | P1 | TODO |  |  |  |  |
| F417-I | Implement: Use stable graph positions across benign data refreshes | P1 | TODO |  |  |  |  |
| F418-V | Verify: use stable graph positions across benign data refreshes | P1 | TODO |  |  |  |  |
| F419-I | Implement: Prevent nodes from overlapping at the default viewport | P1 | TODO |  |  |  |  |
| F420-V | Verify: prevent nodes from overlapping at the default viewport | P1 | TODO |  |  |  |  |
| F421-I | Implement: Keep graph labels readable at common zoom levels | P1 | TODO |  |  |  |  |
| F422-V | Verify: keep graph labels readable at common zoom levels | P1 | TODO |  |  |  |  |
| F423-I | Implement: Use a subtle but useful graph grid or guide pattern | P1 | TODO |  |  |  |  |
| F424-V | Verify: use a subtle but useful graph grid or guide pattern | P1 | TODO |  |  |  |  |
| F425-I | Implement: Make the minimap compact and visually secondary | P1 | DONE | GraphCanvas.tsx | M: minimap 120x76 desktop, absent <1024px (live check: no .react-flow__minimap at 390) |  |  |
| F426-V | Verify: make the minimap compact and visually secondary | P1 | DONE | GraphCanvas.tsx | M: minimap 120x76 desktop, absent <1024px (live check: no .react-flow__minimap at 390) |  |  |
| F427-I | Implement: Give zoom controls a consistent unobtrusive location | P1 | DONE | GraphCanvas.tsx | S: zoom/fit controls bottom-left at all widths |  |  |
| F428-V | Verify: give zoom controls a consistent unobtrusive location | P1 | DONE | GraphCanvas.tsx | S: zoom/fit controls bottom-left at all widths |  |  |
| F429-I | Implement: Give fit-view control prominent discoverability | P1 | TODO |  |  |  |  |
| F430-V | Verify: give fit-view control prominent discoverability | P1 | TODO |  |  |  |  |
| F431-I | Implement: Provide a clear visual selection state | P1 | TODO |  |  |  |  |
| F432-V | Verify: provide a clear visual selection state | P1 | TODO |  |  |  |  |
| F433-I | Implement: Provide a clear path-highlight state | P1 | TODO |  |  |  |  |
| F434-V | Verify: provide a clear path-highlight state | P1 | TODO |  |  |  |  |
| F435-I | Implement: Show loading of graph expansion without disruptive relayout | P1 | TODO |  |  |  |  |
| F436-V | Verify: show loading of graph expansion without disruptive relayout | P1 | TODO |  |  |  |  |
| F437-I | Implement: Preserve node positions when a detail panel opens | P1 | TODO |  |  |  |  |
| F438-V | Verify: preserve node positions when a detail panel opens | P1 | TODO |  |  |  |  |
| F439-I | Implement: Provide a readable graph-legend treatment on demand | P1 | TODO |  |  |  |  |
| F440-V | Verify: provide a readable graph-legend treatment on demand | P1 | TODO |  |  |  |  |

## 12 — Graph interaction and exploration

| ID | Checkpoint | Pri | Status | Files | Evidence | Commit | Blocker |
|---|---|---|---|---|---|---|---|
| F441-I | Implement: Keep search connected to available graph entities | P0 | TODO |  |  |  |  |
| F442-V | Verify: keep search connected to available graph entities | P0 | TODO |  |  |  |  |
| F443-I | Implement: Make searching by entity identifier possible | P0 | TODO |  |  |  |  |
| F444-V | Verify: make searching by entity identifier possible | P0 | TODO |  |  |  |  |
| F445-I | Implement: Make searching by human-readable entity name possible | P0 | TODO |  |  |  |  |
| F446-V | Verify: make searching by human-readable entity name possible | P0 | TODO |  |  |  |  |
| F447-I | Implement: Provide entity-type filter controls | P0 | TODO |  |  |  |  |
| F448-V | Verify: provide entity-type filter controls | P0 | TODO |  |  |  |  |
| F449-I | Implement: Provide relationship-type filter controls | P0 | TODO |  |  |  |  |
| F450-V | Verify: provide relationship-type filter controls | P0 | TODO |  |  |  |  |
| F451-I | Implement: Allow selecting nodes by pointer and keyboard | P0 | TODO |  |  |  |  |
| F452-V | Verify: allow selecting nodes by pointer and keyboard | P0 | TODO |  |  |  |  |
| F453-I | Implement: Allow selecting edges to inspect relationships | P0 | TODO |  |  |  |  |
| F454-V | Verify: allow selecting edges to inspect relationships | P0 | TODO |  |  |  |  |
| F455-I | Implement: Allow expanding a selected node neighborhood | P0 | TODO |  |  |  |  |
| F456-V | Verify: allow expanding a selected node neighborhood | P0 | TODO |  |  |  |  |
| F457-I | Implement: Allow collapsing an expanded neighborhood | P0 | TODO |  |  |  |  |
| F458-V | Verify: allow collapsing an expanded neighborhood | P0 | TODO |  |  |  |  |
| F459-I | Implement: Allow entering focus mode from a selected entity | P0 | TODO |  |  |  |  |
| F460-V | Verify: allow entering focus mode from a selected entity | P0 | TODO |  |  |  |  |
| F461-I | Implement: Allow exiting focus mode without losing prior context | P0 | TODO |  |  |  |  |
| F462-V | Verify: allow exiting focus mode without losing prior context | P0 | TODO |  |  |  |  |
| F463-I | Implement: Allow path finding between supported entities | P0 | TODO |  |  |  |  |
| F464-V | Verify: allow path finding between supported entities | P0 | TODO |  |  |  |  |
| F465-I | Implement: Highlight the selected path with clear direction | P0 | TODO |  |  |  |  |
| F466-V | Verify: highlight the selected path with clear direction | P0 | TODO |  |  |  |  |
| F467-I | Implement: Provide textual explanations for path steps | P0 | TODO |  |  |  |  |
| F468-V | Verify: provide textual explanations for path steps | P0 | TODO |  |  |  |  |
| F469-I | Implement: Make graph reset behavior explicit | P0 | TODO |  |  |  |  |
| F470-V | Verify: make graph reset behavior explicit | P0 | TODO |  |  |  |  |
| F471-I | Implement: Keep selection in sync with URL state where appropriate | P0 | TODO |  |  |  |  |
| F472-V | Verify: keep selection in sync with URL state where appropriate | P0 | TODO |  |  |  |  |
| F473-I | Implement: Prevent overlapping expansion requests from corrupting state | P0 | TODO |  |  |  |  |
| F474-V | Verify: prevent overlapping expansion requests from corrupting state | P0 | TODO |  |  |  |  |
| F475-I | Implement: Handle unknown entity IDs with useful feedback | P0 | TODO |  |  |  |  |
| F476-V | Verify: handle unknown entity IDs with useful feedback | P0 | TODO |  |  |  |  |
| F477-I | Implement: Make empty filtered graph states recoverable | P0 | TODO |  |  |  |  |
| F478-V | Verify: make empty filtered graph states recoverable | P0 | TODO |  |  |  |  |
| F479-I | Implement: Offer a relationship-list fallback for graph rendering limitations | P0 | TODO |  |  |  |  |
| F480-V | Verify: offer a relationship-list fallback for graph rendering limitations | P0 | TODO |  |  |  |  |

## 13 — Graph inspector and provenance

| ID | Checkpoint | Pri | Status | Files | Evidence | Commit | Blocker |
|---|---|---|---|---|---|---|---|
| F481-I | Implement: Create a cohesive detail inspector for nodes and edges | P1 | TODO |  |  |  |  |
| F482-V | Verify: create a cohesive detail inspector for nodes and edges | P1 | TODO |  |  |  |  |
| F483-I | Implement: Show entity type and identifier clearly | P1 | TODO |  |  |  |  |
| F484-V | Verify: show entity type and identifier clearly | P1 | TODO |  |  |  |  |
| F485-I | Implement: Show the human-readable name when available | P1 | TODO |  |  |  |  |
| F486-V | Verify: show the human-readable name when available | P1 | TODO |  |  |  |  |
| F487-I | Implement: Show source table and record identifiers where provided | P1 | TODO |  |  |  |  |
| F488-V | Verify: show source table and record identifiers where provided | P1 | TODO |  |  |  |  |
| F489-I | Implement: Distinguish direct source facts from derived relationships | P1 | TODO |  |  |  |  |
| F490-V | Verify: distinguish direct source facts from derived relationships | P1 | TODO |  |  |  |  |
| F491-I | Implement: Show relationship type and direction | P1 | TODO |  |  |  |  |
| F492-V | Verify: show relationship type and direction | P1 | TODO |  |  |  |  |
| F493-I | Implement: Show a concise list of neighboring entities | P1 | TODO |  |  |  |  |
| F494-V | Verify: show a concise list of neighboring entities | P1 | TODO |  |  |  |  |
| F495-I | Implement: Allow navigating to a neighbor from the inspector | P1 | TODO |  |  |  |  |
| F496-V | Verify: allow navigating to a neighbor from the inspector | P1 | TODO |  |  |  |  |
| F497-I | Implement: Show incident status and severity with readable labels | P1 | TODO |  |  |  |  |
| F498-V | Verify: show incident status and severity with readable labels | P1 | TODO |  |  |  |  |
| F499-I | Implement: Show application ownership and support dependencies | P1 | TODO |  |  |  |  |
| F500-V | Verify: show application ownership and support dependencies | P1 | TODO |  |  |  |  |
| F501-I | Implement: Show cloud-resource state and cost only when sourced | P1 | TODO |  |  |  |  |
| F502-V | Verify: show cloud-resource state and cost only when sourced | P1 | TODO |  |  |  |  |
| F503-I | Implement: Show lineage or path evidence in a structured layout | P1 | TODO |  |  |  |  |
| F504-V | Verify: show lineage or path evidence in a structured layout | P1 | TODO |  |  |  |  |
| F505-I | Implement: Provide copy actions for stable identifiers | P1 | TODO |  |  |  |  |
| F506-V | Verify: provide copy actions for stable identifiers | P1 | TODO |  |  |  |  |
| F507-I | Implement: Provide an accessible close or collapse action | P1 | DONE | Explorer.tsx,Inspector.tsx | T: explorer-layout.test.tsx close + minimise/expand sheet; S: after/390-explorer-sheet*.jpg |  |  |
| F508-V | Verify: provide an accessible close or collapse action | P1 | DONE | Explorer.tsx,Inspector.tsx | T: explorer-layout.test.tsx close + minimise/expand sheet; S: after/390-explorer-sheet*.jpg |  |  |
| F509-I | Implement: Support long property lists without destabilizing canvas layout | P1 | DONE | Explorer.tsx | C: inspector scrolls inside its column/sheet (max-h 62dvh); canvas size unchanged; M: canvas 639px tall at 390 with sheet over it |  |  |
| F510-V | Verify: support long property lists without destabilizing canvas layout | P1 | DONE | Explorer.tsx | C: inspector scrolls inside its column/sheet (max-h 62dvh); canvas size unchanged; M: canvas 639px tall at 390 with sheet over it |  |  |
| F511-I | Implement: Make absent properties explicit rather than inventing placeholders | P1 | TODO |  |  |  |  |
| F512-V | Verify: make absent properties explicit rather than inventing placeholders | P1 | TODO |  |  |  |  |
| F513-I | Implement: Preserve selected inspector tab when practical | P1 | TODO |  |  |  |  |
| F514-V | Verify: preserve selected inspector tab when practical | P1 | TODO |  |  |  |  |
| F515-I | Implement: Use inline explanations for unfamiliar ontology terms | P1 | TODO |  |  |  |  |
| F516-V | Verify: use inline explanations for unfamiliar ontology terms | P1 | TODO |  |  |  |  |
| F517-I | Implement: Show whether values came from live Snowflake or a fixture | P1 | TODO |  |  |  |  |
| F518-V | Verify: show whether values came from live Snowflake or a fixture | P1 | TODO |  |  |  |  |
| F519-I | Implement: Never describe unverified provenance as a confirmed audit trail | P1 | TODO |  |  |  |  |
| F520-V | Verify: never describe unverified provenance as a confirmed audit trail | P1 | TODO |  |  |  |  |

## 14 — Ossie Studio model library

| ID | Checkpoint | Pri | Status | Files | Evidence | Commit | Blocker |
|---|---|---|---|---|---|---|---|
| F521-I | Implement: Create a distinct Ossie Studio landing experience | P1 | TODO |  |  |  |  |
| F522-V | Verify: create a distinct Ossie Studio landing experience | P1 | TODO |  |  |  |  |
| F523-I | Implement: Show a scannable list of available model definitions | P1 | TODO |  |  |  |  |
| F524-V | Verify: show a scannable list of available model definitions | P1 | TODO |  |  |  |  |
| F525-I | Implement: Expose model name and version prominently | P1 | TODO |  |  |  |  |
| F526-V | Verify: expose model name and version prominently | P1 | TODO |  |  |  |  |
| F527-I | Implement: Show available dataset counts only when computed | P1 | TODO |  |  |  |  |
| F528-V | Verify: show available dataset counts only when computed | P1 | TODO |  |  |  |  |
| F529-I | Implement: Show metric counts only when computed | P1 | TODO |  |  |  |  |
| F530-V | Verify: show metric counts only when computed | P1 | TODO |  |  |  |  |
| F531-I | Implement: Show relationship counts only when computed | P1 | TODO |  |  |  |  |
| F532-V | Verify: show relationship counts only when computed | P1 | TODO |  |  |  |  |
| F533-I | Implement: Show validation status with explicit evidence | P1 | TODO |  |  |  |  |
| F534-V | Verify: show validation status with explicit evidence | P1 | TODO |  |  |  |  |
| F535-I | Implement: Distinguish source-controlled models from registry records | P1 | TODO |  |  |  |  |
| F536-V | Verify: distinguish source-controlled models from registry records | P1 | TODO |  |  |  |  |
| F537-I | Implement: Distinguish imported versus original semantic views | P1 | TODO |  |  |  |  |
| F538-V | Verify: distinguish imported versus original semantic views | P1 | TODO |  |  |  |  |
| F539-I | Implement: Allow sorting model listings by supported attributes | P1 | TODO |  |  |  |  |
| F540-V | Verify: allow sorting model listings by supported attributes | P1 | TODO |  |  |  |  |
| F541-I | Implement: Allow filtering models by exact names | P1 | TODO |  |  |  |  |
| F542-V | Verify: allow filtering models by exact names | P1 | TODO |  |  |  |  |
| F543-I | Implement: Provide clear empty library states | P1 | TODO |  |  |  |  |
| F544-V | Verify: provide clear empty library states | P1 | TODO |  |  |  |  |
| F545-I | Implement: Provide a concise model summary on selection | P1 | TODO |  |  |  |  |
| F546-V | Verify: provide a concise model summary on selection | P1 | TODO |  |  |  |  |
| F547-I | Implement: Make the selected model visually unambiguous | P1 | TODO |  |  |  |  |
| F548-V | Verify: make the selected model visually unambiguous | P1 | TODO |  |  |  |  |
| F549-I | Implement: Keep model navigation usable on mobile | P1 | TODO |  |  |  |  |
| F550-V | Verify: keep model navigation usable on mobile | P1 | TODO |  |  |  |  |
| F551-I | Implement: Avoid showing a fake import success action | P1 | TODO |  |  |  |  |
| F552-V | Verify: avoid showing a fake import success action | P1 | TODO |  |  |  |  |
| F553-I | Implement: Disable mutation actions when backend authorization is absent | P1 | TODO |  |  |  |  |
| F554-V | Verify: disable mutation actions when backend authorization is absent | P1 | TODO |  |  |  |  |
| F555-I | Implement: Make read-only capabilities discoverable | P1 | TODO |  |  |  |  |
| F556-V | Verify: make read-only capabilities discoverable | P1 | TODO |  |  |  |  |
| F557-I | Implement: Show source and version information without leaking credentials | P1 | TODO |  |  |  |  |
| F558-V | Verify: show source and version information without leaking credentials | P1 | TODO |  |  |  |  |
| F559-I | Implement: Provide a clear path from model list to model inspection | P1 | TODO |  |  |  |  |
| F560-V | Verify: provide a clear path from model list to model inspection | P1 | TODO |  |  |  |  |

## 15 — Ossie model inspector and validation

| ID | Checkpoint | Pri | Status | Files | Evidence | Commit | Blocker |
|---|---|---|---|---|---|---|---|
| F561-I | Implement: Provide clear tabs for datasets, fields, relationships, metrics, and YAML | P1 | TODO |  |  |  |  |
| F562-V | Verify: provide clear tabs for datasets, fields, relationships, metrics, and YAML | P1 | TODO |  |  |  |  |
| F563-I | Implement: Use a readable dataset outline | P1 | TODO |  |  |  |  |
| F564-V | Verify: use a readable dataset outline | P1 | TODO |  |  |  |  |
| F565-I | Implement: Show primary keys distinctly | P1 | TODO |  |  |  |  |
| F566-V | Verify: show primary keys distinctly | P1 | TODO |  |  |  |  |
| F567-I | Implement: Show field roles and expressions clearly | P1 | TODO |  |  |  |  |
| F568-V | Verify: show field roles and expressions clearly | P1 | TODO |  |  |  |  |
| F569-I | Implement: Show declared SQL dialects where supplied | P1 | TODO |  |  |  |  |
| F570-V | Verify: show declared SQL dialects where supplied | P1 | TODO |  |  |  |  |
| F571-I | Implement: Show relationship from/to datasets and key mapping | P1 | TODO |  |  |  |  |
| F572-V | Verify: show relationship from/to datasets and key mapping | P1 | TODO |  |  |  |  |
| F573-I | Implement: Show metric expressions with readable syntax formatting | P1 | TODO |  |  |  |  |
| F574-V | Verify: show metric expressions with readable syntax formatting | P1 | TODO |  |  |  |  |
| F575-I | Implement: Show metric descriptions and model-level scope | P1 | TODO |  |  |  |  |
| F576-V | Verify: show metric descriptions and model-level scope | P1 | TODO |  |  |  |  |
| F577-I | Implement: Show vendor extensions without confusing them with native metrics | P1 | TODO |  |  |  |  |
| F578-V | Verify: show vendor extensions without confusing them with native metrics | P1 | TODO |  |  |  |  |
| F579-I | Implement: Provide a safe read-only YAML viewer | P1 | TODO |  |  |  |  |
| F580-V | Verify: provide a safe read-only YAML viewer | P1 | TODO |  |  |  |  |
| F581-I | Implement: Support copying YAML from the inspector | P1 | TODO |  |  |  |  |
| F582-V | Verify: support copying YAML from the inspector | P1 | TODO |  |  |  |  |
| F583-I | Implement: Provide validation diagnostics grouped by severity | P1 | TODO |  |  |  |  |
| F584-V | Verify: provide validation diagnostics grouped by severity | P1 | TODO |  |  |  |  |
| F585-I | Implement: Link diagnostics to relevant model sections | P1 | TODO |  |  |  |  |
| F586-V | Verify: link diagnostics to relevant model sections | P1 | TODO |  |  |  |  |
| F587-I | Implement: Use the pinned Ossie 0.1.1 schema for local validation where applicable | P1 | TODO |  |  |  |  |
| F588-V | Verify: use the pinned Ossie 0.1.1 schema for local validation where applicable | P1 | TODO |  |  |  |  |
| F589-I | Implement: Distinguish malformed YAML from invalid semantic structure | P1 | TODO |  |  |  |  |
| F590-V | Verify: distinguish malformed YAML from invalid semantic structure | P1 | TODO |  |  |  |  |
| F591-I | Implement: Explain unsupported spec features without claiming compatibility | P1 | TODO |  |  |  |  |
| F592-V | Verify: explain unsupported spec features without claiming compatibility | P1 | TODO |  |  |  |  |
| F593-I | Implement: Provide a safe validate-only scratchpad | P1 | TODO |  |  |  |  |
| F594-V | Verify: provide a safe validate-only scratchpad | P1 | TODO |  |  |  |  |
| F595-I | Implement: Keep scratchpad input local unless the backend explicitly requires submission | P1 | TODO |  |  |  |  |
| F596-V | Verify: keep scratchpad input local unless the backend explicitly requires submission | P1 | TODO |  |  |  |  |
| F597-I | Implement: Prevent scratchpad content from executing SQL | P1 | TODO |  |  |  |  |
| F598-V | Verify: prevent scratchpad content from executing SQL | P1 | TODO |  |  |  |  |
| F599-I | Implement: Make successful validation distinct from successful Snowflake import | P1 | TODO |  |  |  |  |
| F600-V | Verify: make successful validation distinct from successful Snowflake import | P1 | TODO |  |  |  |  |

## 16 — Ossie comparison and round-trip laboratory

| ID | Checkpoint | Pri | Status | Files | Evidence | Commit | Blocker |
|---|---|---|---|---|---|---|---|
| F601-I | Implement: Provide a clear two-model selection interaction | P1 | TODO |  |  |  |  |
| F602-V | Verify: provide a clear two-model selection interaction | P1 | TODO |  |  |  |  |
| F603-I | Implement: Keep left and right model identities visible | P1 | TODO |  |  |  |  |
| F604-V | Verify: keep left and right model identities visible | P1 | TODO |  |  |  |  |
| F605-I | Implement: Display an explicit comparison summary | P1 | TODO |  |  |  |  |
| F606-V | Verify: display an explicit comparison summary | P1 | TODO |  |  |  |  |
| F607-I | Implement: Highlight added datasets | P1 | TODO |  |  |  |  |
| F608-V | Verify: highlight added datasets | P1 | TODO |  |  |  |  |
| F609-I | Implement: Highlight removed datasets | P1 | TODO |  |  |  |  |
| F610-V | Verify: highlight removed datasets | P1 | TODO |  |  |  |  |
| F611-I | Implement: Highlight changed primary keys | P1 | TODO |  |  |  |  |
| F612-V | Verify: highlight changed primary keys | P1 | TODO |  |  |  |  |
| F613-I | Implement: Highlight changed field roles | P1 | TODO |  |  |  |  |
| F614-V | Verify: highlight changed field roles | P1 | TODO |  |  |  |  |
| F615-I | Implement: Highlight changed relationships | P1 | TODO |  |  |  |  |
| F616-V | Verify: highlight changed relationships | P1 | TODO |  |  |  |  |
| F617-I | Implement: Highlight added metrics | P1 | TODO |  |  |  |  |
| F618-V | Verify: highlight added metrics | P1 | TODO |  |  |  |  |
| F619-I | Implement: Highlight removed metrics | P1 | TODO |  |  |  |  |
| F620-V | Verify: highlight removed metrics | P1 | TODO |  |  |  |  |
| F621-I | Implement: Highlight changed metric expressions | P1 | TODO |  |  |  |  |
| F622-V | Verify: highlight changed metric expressions | P1 | TODO |  |  |  |  |
| F623-I | Implement: Distinguish capitalization-only differences where safe | P1 | TODO |  |  |  |  |
| F624-V | Verify: distinguish capitalization-only differences where safe | P1 | TODO |  |  |  |  |
| F625-I | Implement: Distinguish formatting-only from semantic changes | P1 | TODO |  |  |  |  |
| F626-V | Verify: distinguish formatting-only from semantic changes | P1 | TODO |  |  |  |  |
| F627-I | Implement: Distinguish portability warnings from confirmed loss | P1 | TODO |  |  |  |  |
| F628-V | Verify: distinguish portability warnings from confirmed loss | P1 | TODO |  |  |  |  |
| F629-I | Implement: Give vendor extension changes an explicit category | P1 | TODO |  |  |  |  |
| F630-V | Verify: give vendor extension changes an explicit category | P1 | TODO |  |  |  |  |
| F631-I | Implement: Provide a side-by-side structured difference view | P1 | TODO |  |  |  |  |
| F632-V | Verify: provide a side-by-side structured difference view | P1 | TODO |  |  |  |  |
| F633-I | Implement: Show the tested round-trip stages in their actual order | P1 | TODO |  |  |  |  |
| F634-V | Verify: show the tested round-trip stages in their actual order | P1 | TODO |  |  |  |  |
| F635-I | Implement: Expose 11/11 verification only with its authentic fixture scope | P1 | TODO |  |  |  |  |
| F636-V | Verify: expose 11/11 verification only with its authentic fixture scope | P1 | TODO |  |  |  |  |
| F637-I | Implement: Show metric preservation evidence for both test generations | P1 | TODO |  |  |  |  |
| F638-V | Verify: show metric preservation evidence for both test generations | P1 | TODO |  |  |  |  |
| F639-I | Implement: Disable unapproved import or promotion operations in the UI | P1 | TODO |  |  |  |  |
| F640-V | Verify: disable unapproved import or promotion operations in the UI | P1 | TODO |  |  |  |  |

## 17 — Intelligence workspace and explainability

| ID | Checkpoint | Pri | Status | Files | Evidence | Commit | Blocker |
|---|---|---|---|---|---|---|---|
| F641-I | Implement: Present Incident Impact as an understandable user task | P1 | TODO |  |  |  |  |
| F642-V | Verify: present Incident Impact as an understandable user task | P1 | TODO |  |  |  |  |
| F643-I | Implement: Present Application Health as an understandable user task | P1 | TODO |  |  |  |  |
| F644-V | Verify: present Application Health as an understandable user task | P1 | TODO |  |  |  |  |
| F645-I | Implement: Present Department Exposure as an understandable user task | P1 | TODO |  |  |  |  |
| F646-V | Verify: present Department Exposure as an understandable user task | P1 | TODO |  |  |  |  |
| F647-I | Implement: Use clear entity pickers for each insight workflow | P1 | TODO |  |  |  |  |
| F648-V | Verify: use clear entity pickers for each insight workflow | P1 | TODO |  |  |  |  |
| F649-I | Implement: Show the selected source entity prominently | P1 | TODO |  |  |  |  |
| F650-V | Verify: show the selected source entity prominently | P1 | TODO |  |  |  |  |
| F651-I | Implement: Show impact paths in a readable compact layout | P1 | TODO |  |  |  |  |
| F652-V | Verify: show impact paths in a readable compact layout | P1 | TODO |  |  |  |  |
| F653-I | Implement: Explain how counts are calculated | P1 | TODO |  |  |  |  |
| F654-V | Verify: explain how counts are calculated | P1 | TODO |  |  |  |  |
| F655-I | Implement: Identify involved applications and resources | P1 | TODO |  |  |  |  |
| F656-V | Verify: identify involved applications and resources | P1 | TODO |  |  |  |  |
| F657-I | Implement: Identify the owning department when supported | P1 | TODO |  |  |  |  |
| F658-V | Verify: identify the owning department when supported | P1 | TODO |  |  |  |  |
| F659-I | Implement: Show relevant severity and status values | P1 | TODO |  |  |  |  |
| F660-V | Verify: show relevant severity and status values | P1 | TODO |  |  |  |  |
| F661-I | Implement: Show source evidence adjacent to the conclusion | P1 | TODO |  |  |  |  |
| F662-V | Verify: show source evidence adjacent to the conclusion | P1 | TODO |  |  |  |  |
| F663-I | Implement: Avoid claiming causal impact from mere graph adjacency | P1 | TODO |  |  |  |  |
| F664-V | Verify: avoid claiming causal impact from mere graph adjacency | P1 | TODO |  |  |  |  |
| F665-I | Implement: Use qualified language for dependency exposure | P1 | TODO |  |  |  |  |
| F666-V | Verify: use qualified language for dependency exposure | P1 | TODO |  |  |  |  |
| F667-I | Implement: Keep derived summaries deterministic unless AI is explicitly enabled | P1 | TODO |  |  |  |  |
| F668-V | Verify: keep derived summaries deterministic unless AI is explicitly enabled | P1 | TODO |  |  |  |  |
| F669-I | Implement: Provide useful empty states for entities with no incidents | P1 | TODO |  |  |  |  |
| F670-V | Verify: provide useful empty states for entities with no incidents | P1 | TODO |  |  |  |  |
| F671-I | Implement: Show where a metric definition came from when available | P1 | TODO |  |  |  |  |
| F672-V | Verify: show where a metric definition came from when available | P1 | TODO |  |  |  |  |
| F673-I | Implement: Provide links back to corresponding Explorer nodes | P1 | TODO |  |  |  |  |
| F674-V | Verify: provide links back to corresponding Explorer nodes | P1 | TODO |  |  |  |  |
| F675-I | Implement: Keep insight panels readable on a phone | P1 | TODO |  |  |  |  |
| F676-V | Verify: keep insight panels readable on a phone | P1 | TODO |  |  |  |  |
| F677-I | Implement: Let users reset an insight without refreshing the page | P1 | TODO |  |  |  |  |
| F678-V | Verify: let users reset an insight without refreshing the page | P1 | TODO |  |  |  |  |
| F679-I | Implement: Never fabricate a resource risk score | P1 | TODO |  |  |  |  |
| F680-V | Verify: never fabricate a resource risk score | P1 | TODO |  |  |  |  |

## 18 — Data states, trust, and API boundaries

| ID | Checkpoint | Pri | Status | Files | Evidence | Commit | Blocker |
|---|---|---|---|---|---|---|---|
| F681-I | Implement: Show a visible distinction between fixture and live data modes | P0 | TODO |  |  |  |  |
| F682-V | Verify: show a visible distinction between fixture and live data modes | P0 | TODO |  |  |  |  |
| F683-I | Implement: Do not present fixture values as live Snowflake metrics | P0 | TODO |  |  |  |  |
| F684-V | Verify: do not present fixture values as live Snowflake metrics | P0 | TODO |  |  |  |  |
| F685-I | Implement: Use backend-provided source metadata when available | P0 | TODO |  |  |  |  |
| F686-V | Verify: use backend-provided source metadata when available | P0 | TODO |  |  |  |  |
| F687-I | Implement: Show connection failure rather than replacing it silently with fixtures | P0 | TODO |  |  |  |  |
| F688-V | Verify: show connection failure rather than replacing it silently with fixtures | P0 | TODO |  |  |  |  |
| F689-I | Implement: Show an explicit loading state per independent data region | P0 | TODO |  |  |  |  |
| F690-V | Verify: show an explicit loading state per independent data region | P0 | TODO |  |  |  |  |
| F691-I | Implement: Show a useful zero-results state | P0 | TODO |  |  |  |  |
| F692-V | Verify: show a useful zero-results state | P0 | TODO |  |  |  |  |
| F693-I | Implement: Show a useful partial-data state | P0 | TODO |  |  |  |  |
| F694-V | Verify: show a useful partial-data state | P0 | TODO |  |  |  |  |
| F695-I | Implement: Show a useful permission-denied state | P0 | TODO |  |  |  |  |
| F696-V | Verify: show a useful permission-denied state | P0 | TODO |  |  |  |  |
| F697-I | Implement: Show a useful network-timeout state | P0 | TODO |  |  |  |  |
| F698-V | Verify: show a useful network-timeout state | P0 | TODO |  |  |  |  |
| F699-I | Implement: Provide retry actions only when retry is safe | P0 | TODO |  |  |  |  |
| F700-V | Verify: provide retry actions only when retry is safe | P0 | TODO |  |  |  |  |
| F701-I | Implement: Prevent stale responses from overwriting newer user selections | P0 | TODO |  |  |  |  |
| F702-V | Verify: prevent stale responses from overwriting newer user selections | P0 | TODO |  |  |  |  |
| F703-I | Implement: Handle unknown or missing fields gracefully | P0 | TODO |  |  |  |  |
| F704-V | Verify: handle unknown or missing fields gracefully | P0 | TODO |  |  |  |  |
| F705-I | Implement: Avoid exposing internal SQL or secrets in UI errors | P0 | TODO |  |  |  |  |
| F706-V | Verify: avoid exposing internal SQL or secrets in UI errors | P0 | TODO |  |  |  |  |
| F707-I | Implement: Use typed API responses generated from the current backend contract | P0 | TODO |  |  |  |  |
| F708-V | Verify: use typed API responses generated from the current backend contract | P0 | TODO |  |  |  |  |
| F709-I | Implement: Keep API calls behind the configured same-origin proxy | P0 | TODO |  |  |  |  |
| F710-V | Verify: keep API calls behind the configured same-origin proxy | P0 | TODO |  |  |  |  |
| F711-I | Implement: Never embed Snowflake credentials in client bundles | P0 | TODO |  |  |  |  |
| F712-V | Verify: never embed Snowflake credentials in client bundles | P0 | TODO |  |  |  |  |
| F713-I | Implement: Use bounded client-side caching where appropriate | P0 | TODO |  |  |  |  |
| F714-V | Verify: use bounded client-side caching where appropriate | P0 | TODO |  |  |  |  |
| F715-I | Implement: Provide clear refresh or recency information when available | P0 | TODO |  |  |  |  |
| F716-V | Verify: provide clear refresh or recency information when available | P0 | TODO |  |  |  |  |
| F717-I | Implement: Keep destructive or unavailable actions visibly disabled | P0 | TODO |  |  |  |  |
| F718-V | Verify: keep destructive or unavailable actions visibly disabled | P0 | TODO |  |  |  |  |
| F719-I | Implement: Explain that an unverified integration is not production-ready | P0 | TODO |  |  |  |  |
| F720-V | Verify: explain that an unverified integration is not production-ready | P0 | TODO |  |  |  |  |

## 19 — Performance, rendering, and resilience

| ID | Checkpoint | Pri | Status | Files | Evidence | Commit | Blocker |
|---|---|---|---|---|---|---|---|
| F721-I | Implement: Measure initial route load rather than guessing performance | P2 | TODO |  |  |  |  |
| F722-V | Verify: measure initial route load rather than guessing performance | P2 | TODO |  |  |  |  |
| F723-I | Implement: Measure interaction latency for graph selection | P2 | TODO |  |  |  |  |
| F724-V | Verify: measure interaction latency for graph selection | P2 | TODO |  |  |  |  |
| F725-I | Implement: Measure graph relayout latency with realistic fixture sizes | P2 | TODO |  |  |  |  |
| F726-V | Verify: measure graph relayout latency with realistic fixture sizes | P2 | TODO |  |  |  |  |
| F727-I | Implement: Lazy-load heavy graph modules where appropriate | P2 | TODO |  |  |  |  |
| F728-V | Verify: lazy-load heavy graph modules where appropriate | P2 | TODO |  |  |  |  |
| F729-I | Implement: Lazy-load heavyweight code highlighting where appropriate | P2 | TODO |  |  |  |  |
| F730-V | Verify: lazy-load heavyweight code highlighting where appropriate | P2 | TODO |  |  |  |  |
| F731-I | Implement: Keep first-render bundles focused on the active route | P2 | TODO |  |  |  |  |
| F732-V | Verify: keep first-render bundles focused on the active route | P2 | TODO |  |  |  |  |
| F733-I | Implement: Avoid unnecessary full-app rerenders on graph hover | P2 | TODO |  |  |  |  |
| F734-V | Verify: avoid unnecessary full-app rerenders on graph hover | P2 | TODO |  |  |  |  |
| F735-I | Implement: Memoize expensive derived graph data when justified | P2 | TODO |  |  |  |  |
| F736-V | Verify: memoize expensive derived graph data when justified | P2 | TODO |  |  |  |  |
| F737-I | Implement: Use request cancellation for superseded searches | P2 | TODO |  |  |  |  |
| F738-V | Verify: use request cancellation for superseded searches | P2 | TODO |  |  |  |  |
| F739-I | Implement: Use stable list keys across dynamic panels | P2 | TODO |  |  |  |  |
| F740-V | Verify: use stable list keys across dynamic panels | P2 | TODO |  |  |  |  |
| F741-I | Implement: Avoid layout shift when fonts and icons load | P2 | TODO |  |  |  |  |
| F742-V | Verify: avoid layout shift when fonts and icons load | P2 | TODO |  |  |  |  |
| F743-I | Implement: Avoid oversized raster backgrounds | P2 | TODO |  |  |  |  |
| F744-V | Verify: avoid oversized raster backgrounds | P2 | TODO |  |  |  |  |
| F745-I | Implement: Prefer scalable vectors for decorative graphics | P2 | TODO |  |  |  |  |
| F746-V | Verify: prefer scalable vectors for decorative graphics | P2 | TODO |  |  |  |  |
| F747-I | Implement: Keep animated effects GPU-friendly | P2 | TODO |  |  |  |  |
| F748-V | Verify: keep animated effects GPU-friendly | P2 | TODO |  |  |  |  |
| F749-I | Implement: Keep loops and timers stoppable on unmount | P2 | TODO |  |  |  |  |
| F750-V | Verify: keep loops and timers stoppable on unmount | P2 | TODO |  |  |  |  |
| F751-I | Implement: Provide resilience to temporarily unavailable backend | P2 | TODO |  |  |  |  |
| F752-V | Verify: provide resilience to temporarily unavailable backend | P2 | TODO |  |  |  |  |
| F753-I | Implement: Prevent uncaught exceptions from blanking the entire application | P2 | TODO |  |  |  |  |
| F754-V | Verify: prevent uncaught exceptions from blanking the entire application | P2 | TODO |  |  |  |  |
| F755-I | Implement: Keep mobile rendering usable on mid-range hardware | P2 | TODO |  |  |  |  |
| F756-V | Verify: keep mobile rendering usable on mid-range hardware | P2 | TODO |  |  |  |  |
| F757-I | Implement: Avoid memory leaks from event listeners and observers | P2 | TODO |  |  |  |  |
| F758-V | Verify: avoid memory leaks from event listeners and observers | P2 | TODO |  |  |  |  |
| F759-I | Implement: Run a production build and address its warnings | P2 | TODO |  |  |  |  |
| F760-V | Verify: run a production build and address its warnings | P2 | TODO |  |  |  |  |

## 20 — QA, visual polish, and release readiness

| ID | Checkpoint | Pri | Status | Files | Evidence | Commit | Blocker |
|---|---|---|---|---|---|---|---|
| F761-I | Implement: Create a screenshot checklist for every major route | P2 | TODO |  |  |  |  |
| F762-V | Verify: create a screenshot checklist for every major route | P2 | TODO |  |  |  |  |
| F763-I | Implement: Review the Overview at mobile and desktop sizes | P2 | TODO |  |  |  |  |
| F764-V | Verify: review the Overview at mobile and desktop sizes | P2 | TODO |  |  |  |  |
| F765-I | Implement: Review the Explorer at mobile and desktop sizes | P2 | TODO |  |  |  |  |
| F766-V | Verify: review the Explorer at mobile and desktop sizes | P2 | TODO |  |  |  |  |
| F767-I | Implement: Review the Studio at mobile and desktop sizes | P2 | TODO |  |  |  |  |
| F768-V | Verify: review the Studio at mobile and desktop sizes | P2 | TODO |  |  |  |  |
| F769-I | Implement: Review the Intelligence page at mobile and desktop sizes | P2 | TODO |  |  |  |  |
| F770-V | Verify: review the Intelligence page at mobile and desktop sizes | P2 | TODO |  |  |  |  |
| F771-I | Implement: Review light-theme contrast and visual balance | P2 | TODO |  |  |  |  |
| F772-V | Verify: review light-theme contrast and visual balance | P2 | TODO |  |  |  |  |
| F773-I | Implement: Review dark-theme contrast and visual balance | P2 | TODO |  |  |  |  |
| F774-V | Verify: review dark-theme contrast and visual balance | P2 | TODO |  |  |  |  |
| F775-I | Implement: Review empty, loading, error, and fixture states visually | P2 | TODO |  |  |  |  |
| F776-V | Verify: review empty, loading, error, and fixture states visually | P2 | TODO |  |  |  |  |
| F777-I | Implement: Run automated component tests after meaningful UI milestones | P2 | TODO |  |  |  |  |
| F778-V | Verify: run automated component tests after meaningful UI milestones | P2 | TODO |  |  |  |  |
| F779-I | Implement: Run keyboard-only walkthroughs of primary workflows | P2 | TODO |  |  |  |  |
| F780-V | Verify: run keyboard-only walkthroughs of primary workflows | P2 | TODO |  |  |  |  |
| F781-I | Implement: Run axe checks on routes and modal interactions | P2 | TODO |  |  |  |  |
| F782-V | Verify: run axe checks on routes and modal interactions | P2 | TODO |  |  |  |  |
| F783-I | Implement: Run type checking with the current generated API types | P2 | TODO |  |  |  |  |
| F784-V | Verify: run type checking with the current generated API types | P2 | TODO |  |  |  |  |
| F785-I | Implement: Run frontend linting | P2 | TODO |  |  |  |  |
| F786-V | Verify: run frontend linting | P2 | TODO |  |  |  |  |
| F787-I | Implement: Run the Next.js production build | P2 | TODO |  |  |  |  |
| F788-V | Verify: run the Next.js production build | P2 | TODO |  |  |  |  |
| F789-I | Implement: Check common tablet breakpoints and browser zoom | P2 | TODO |  |  |  |  |
| F790-V | Verify: check common tablet breakpoints and browser zoom | P2 | TODO |  |  |  |  |
| F791-I | Implement: Check that motion stops under reduced-motion preference | P2 | TODO |  |  |  |  |
| F792-V | Verify: check that motion stops under reduced-motion preference | P2 | TODO |  |  |  |  |
| F793-I | Implement: Inspect the staged diff before every UI commit | P2 | TODO |  |  |  |  |
| F794-V | Verify: inspect the staged diff before every UI commit | P2 | TODO |  |  |  |  |
| F795-I | Implement: Scan staged changes for credentials and unwanted attribution | P2 | TODO |  |  |  |  |
| F796-V | Verify: scan staged changes for credentials and unwanted attribution | P2 | TODO |  |  |  |  |
| F797-I | Implement: Commit each tested coherent frontend milestone separately | P2 | TODO |  |  |  |  |
| F798-V | Verify: commit each tested coherent frontend milestone separately | P2 | TODO |  |  |  |  |
| F799-I | Implement: Provide a final before-and-after screenshot index with honest verification notes | P2 | TODO |  |  |  |  |
| F800-V | Verify: provide a final before-and-after screenshot index with honest verification notes | P2 | TODO |  |  |  |  |
