# Revora Design System: Workspace

Status: **Proposed 2026-12-17** on branch `feat/workspace-redesign`, pending review. It replaces
the Canvas and monochrome token sets (`docs/UI_REDESIGN.md`, `docs/UI_CLARITY_REDESIGN_REPORT.md`)
while keeping the Canvas building blocks (`Tile`, `Evidence`, `Term`) and the Guided/Expert
experience levels.

Direction: calm product software. A warm neutral canvas, one type family, a persistent sidebar,
and colour used only to carry meaning.

## 1. Principles

1. **Clarity before density.** Each page answers one question in its first screen. Explanatory
   prose is progressive: one sentence on the page, more on request, technical evidence last.
2. **Complexity is reachable, never removed.** YAML, SQL, RDF, query IDs and proofs live in
   `Evidence` disclosures, behind `Clamp` "More", in "About this view", or in Expert mode.
3. **Evidence before decoration.** Every number traces to a live API response or a labelled,
   captured artefact. Fixture data and failed live checks are always labelled as such.
4. **One thing at a time.** Long sequences become selectors: the Data Journey opens one stage,
   the Data Bridge shows one class, the Trust Centre shows one verdict's section.
5. **Colour is a signal.** Blue means interactive or live, green verified, amber warning, red
   critical, grey inactive. No decorative gradients, coloured top borders or tinted cards.

## 2. Tokens (app/globals.css)

Colours exist **only** as CSS variables in `globals.css`. Components use the Tailwind theme
names or `var(--token)`. Hex and rgb literals anywhere else fail
`src/test/design-tokens.test.ts`, and so do raw Tailwind palette classes.

| Purpose | Token | Light | Dark |
|---|---|---|---|
| Page | `bg-bg` | `#fafaf9` | `#101112` |
| Sidebar | `bg-sidebar` | `#f5f5f3` | `#131415` |
| Workspace surface | `bg-panel` | `#ffffff` | `#161718` |
| Recessed well | `bg-recessed` | `#f2f2f0` | `#1d1f21` |
| Hover wash | `bg-hover` | ink at 4.5% | white at 5% |
| Lines | `border-hairline` / `-strong` | `#e8e8e5` / `#d6d6d2` | `#2b2d30` / `#3a3d41` |
| Text | `text-ink` / `text-body` / `text-muted` | `#171717` / `#3d3d3b` / `#626262` | `#f5f5f7` / `#c7c7cc` / `#a8a8ad` |
| Decorative only | `text-faint` | `#a3a3a0` | |
| Accent text / fill / soft | `text-accent` `bg-accent-fill` `bg-accent-soft` | `#0066cc` / `#0071e3` / `#edf4fd` | `#6aaeff` / `#4c9aff` / `#14243a` |
| Primary button | `bg-cta text-on-cta` | `#171717` on white | `#f5f5f7` on near-black |
| Status | `verified`, `warning`, `danger` (text, `-fill`, `-soft`) | AA text inks | AA text inks |

`--muted` was darkened from the brief's `#858585` to `#626262` so secondary text passes 4.5:1
on both the panel and the recessed grey. Accent text uses `#0066cc` (not the `#0071e3` fill)
for the same reason.

Radius: workspace panels 16px, controls 10px, chips 6px. Elevation: none on panels; a soft
shadow only on floating layers (menus, dialogs, the command palette).

## 3. Type

One family: **Geist** for everything, **Geist Mono** for identifiers, YAML, SQL and query IDs.

| Role | Size |
|---|---|
| Overview headline | 40 / 52 / 58px, semibold, tracking −0.045em |
| Page title (`PageHeader`) | 30px, 38px from `sm` (compact: 26 / 30px) |
| Section heading | 22–28px |
| Component title (`Tile`, `Panel`) | 17px |
| Body | 15–16px, line-height 1.55 |
| Secondary | 13–14px |
| Metadata | 12px |

No uppercase tracked eyebrows. Labels are sentence case, 12–13px medium, muted. Numbers that
change use `tnum`.

## 4. Layout and navigation

- **Sidebar** (`components/shell/AppShell.tsx`): 244px, collapsible to a 60px icon rail with
  ⌘\ / Ctrl+\; the choice persists in `localStorage["revora.sidebar"]`. Groups follow
  `lib/nav.ts`: Workspace, Ontology, Semantic Studio, Snowflake, Governance. The active page
  has a hover-wash background, a 2px accent bar and `aria-current="page"`. Search, the guided
  tour and appearance sit in the sidebar.
- **Toolbar**: sticky, 56px. Breadcrumb (area › page), the live/fixture indicator, the
  Guided/Expert switch and the account link. The window scrolls; `scroll-padding-top: 72px`
  keeps anchored content clear of the toolbar.
- **Mobile** (< 1024px): a menu button opens the same navigation as a modal drawer with a focus
  trap; Escape closes it and returns focus.
- **Page frame**: `PageContainer` (max 1240px, `wide` 1680px) and `PageHeader` (title,
  one-sentence description, "About this view"). Icons are lucide, one per page, shared by the
  sidebar and the command palette (`components/shell/icons.ts`).
- Responsive targets: 320, 390, 768, 1024, 1280, 1440, 1920px. No horizontal overflow; 44px
  touch targets on phones.

## 5. Progressive disclosure

| Level | Where it lives |
|---|---|
| Immediate | Page title, one-sentence description, the primary visual |
| Contextual | `Clamp` (two lines, "More"), `GuidedNote` ("How to read this", collapsed, Guided only), "About this view" popover, `Term` glossary popovers |
| Technical evidence | `Evidence` disclosures (open by default in Expert), code viewers, query IDs, proofs |

## 6. Experience levels

`useExperience()` returns `{ mode, guided, expert }`. Both levels read the same live data.
Guided does **not** mean more paragraphs: it means plain titles, collapsed hints and plain
first lines in `Term`. Expert means technical titles (`expertTitle`), open evidence, file
paths and advanced graph controls.

## 7. Motion

`motion/react` with `useMotionPresets()`. Hover 100–150ms, controls 150–200ms, drawers and
disclosures 200–300ms. Motion explains state (stage opening, impact path drawing, numbers
counting up); nothing floats for decoration. Everything respects `prefers-reduced-motion`.
Loading states are shaped skeletons.

## 8. Components

- `components/ui/canvas.tsx`: `Tile`, `Reveal`, `Term`, `Evidence`, `GuidedNote`,
  `GuidedOnly` / `ExpertOnly` / `ByMode`, `NextSteps`, `ExperienceSwitch`, `Segmented`,
  `AnimatedNumber`.
- `components/ui/primitives.tsx`: `PageHeader`, `AboutView`, `Clamp`, `PageContainer`,
  `Panel`, `Chip`, `Stat`, `Button`, `Skeleton`, `LoadingBlock`, `EmptyState`, `Mono`.
- `components/studio/shared.tsx`: `CodeView` (file header, YAML highlighting, line numbers,
  copy, expand).
- `components/ui/states.tsx`: `ErrorState` (real backend error codes, never replaced by
  fixture data) and `ProvenanceBar`.

## 9. Accessibility

WCAG 2.2 AA: 4.5:1 text contrast in both themes, a visible focus ring, keyboard paths for
every interaction, ordered landmarks and headings, `aria-live` for asynchronous results,
`aria-expanded` on every disclosure, and colour never the only signal. Axe runs in unit tests
and in `e2e/a11y.spec.ts` for every route in light and dark.

## 10. Onboarding

`components/onboarding/Tour.tsx`: an optional, non-blocking coach card. Pages mark the live
element each step explains with `data-tour`: `posture` (Overview), `graph` (Relationships),
`impact` (Impact Analysis), `models` (Models), `reconciliation` (Trust Centre).
