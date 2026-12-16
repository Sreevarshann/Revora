# Revora Design System: Canvas

Status: **Adopted 2026-12-15.** Concept C ("Canvas") was approved as the product's design
direction (`docs/UI_REDESIGN.md`). This document replaces the earlier "Porcelain & Ink"
proposal and the monochrome token set.

## 1. Principles

1. **Understandable first.** A visitor with no knowledge of ontologies, Snowflake or Apache
   Ossie should understand what Revora does within ten seconds. Lead with plain-English
   headlines and real examples, then offer depth.
2. **Complexity is accessible, not removed.** Technical evidence (YAML, SQL, RDF, query IDs)
   lives in collapsible `Evidence` panels and in Expert mode. It is never deleted.
3. **Evidence before decoration.** Every number, edge and claim traces back to a live API
   response. Never invent data, metrics or AI capabilities. Fixture data is always labelled.
4. **One journey.** Discover → Explore → Investigate → Understand → Verify. Every page answers
   *Where am I? What am I looking at? Why does it matter? What can I do next?*
5. **Restraint.** White tiles on a soft canvas, near-black ink, and the signature gradient
   (indigo → magenta → amber) only for emphasis: a tile's top hairline, the active tab
   underline, the brand mark, progress. Never gradient body text or gradient-filled cards.

## 2. Tokens (app/globals.css)

Colours exist **only** as CSS variables in `globals.css`. Components use the Tailwind theme
names below or `var(--token)`. Hex and rgb literals anywhere else fail
`src/test/design-tokens.test.ts`, and so do raw Tailwind palette classes (`bg-blue-500`).

| Purpose | Tailwind / CSS |
|---|---|
| Page background | `bg-bg` (soft `#f6f6f9`; dark `#0a0a12`), plus a fixed radial wash on `body::before` |
| Tile surface | `bg-panel`; recessed wells `bg-recessed`; glass `rv-glass` (header, floating bars) |
| Lines | `border-hairline`, stronger `border-hairline-strong` |
| Text | `text-ink` headings and key figures; `text-body` prose; `text-muted` labels (AA); `text-faint` decorative only |
| Accent (interactive, selected) | `text-accent`, `bg-accent-soft`, `bg-accent-fill` |
| Signature hues | `var(--indigo)`, `var(--magenta)`, `var(--amber)`; gradient `rv-grad-bg`, `rv-grad-soft`, `rv-grad-text` (display headline fragments only) |
| Status (text / fill / soft) | `text-verified` `bg-verified-fill` `bg-verified-soft`; `warning`; `danger`; magenta text `text-magenta-ink` |
| Ontology classes | `var(--class-department)` indigo, `--class-application` ink, `--class-resource` green, `--class-incident` red |
| Severity | `severityFill()` / `severityInk()` from `components/ui/canvas.tsx`: critical red, high amber, medium magenta, low indigo |
| Elevation | `shadow-[var(--shadow-1)]` controls, `--shadow-2` tiles, `--shadow-3` overlays and dialogs |
| Radius | tiles 20px (`rounded-[20px]`), inner wells 14px, controls fully rounded (`rounded-full`) or 10–12px for list rows |

Dark mode is a first-class theme (`:root[data-theme="dark"]`). Every component must look
deliberate in both; test with the theme toggle.

## 3. Type

- **Geist** (UI, `font-sans`), **Sora** (display, `font-display`: page titles, tile titles,
  figures), **Geist Mono** (`font-mono`: identifiers, YAML, SQL, query IDs).
- Page title 26–30px Sora semibold, tracking −0.025em. Tile title 15px Sora semibold.
  Body 14–14.5px Geist. Labels 12–13px. Eyebrows 11px uppercase, tracking 0.12–0.14em, muted.
- Figures always carry context: a big number sits next to a sentence that says what it means
  ("4 incidents are open, 2 critical"). No oversized numbers without a label.
- `tnum` (tabular figures) on every number that can change.

## 4. Layout

- `PageContainer` (max 1320px, or `wide` 1600px for the graph) and `PageHeader` from
  `components/ui/primitives.tsx`. `PageHeader` derives breadcrumbs, the title (Guided or
  Expert wording), the description and the "Why it matters" line from `lib/nav.ts`. Pass
  props only to override.
- Bento grids of `Tile`s (`components/ui/canvas.tsx`), 16px gaps. Avoid repeating identical
  cards; vary tile size by importance. No cards inside cards: use `bg-recessed` wells.
- End every page with `NextSteps` that link to the next journey stage.
- Responsive: 360, 390, 430, 768, 1024, 1280, 1440 and 1920px. Zero horizontal overflow.
  Touch targets of 44px on phones.

## 5. Experience levels

`useExperience()` from `lib/experience.ts` returns `{ mode, guided, expert }`. Both levels
read the same live data.

| Guided (default) | Expert |
|---|---|
| Plain titles (`PageDef.title`), "Why it matters" lines | Technical titles (`expertTitle`) |
| `GuidedNote` callouts, `Term` explanations lead with plain text | `Term` opens on the technical detail |
| `Evidence` panels collapsed | `Evidence` panels open |
| Simplified visuals and recommended next actions | Ontology classes, RDF/OWL/SHACL, Ossie YAML, SQL, query IDs, advanced graph controls |

Helpers: `GuidedOnly`, `ExpertOnly`, `ByMode`, `GuidedNote`, `Term`, `Evidence`.

## 6. Glossary terms

Wrap technical words with `<Term id="semantic-view">Semantic View</Term>`. Definitions live
in `lib/glossary.ts` (plain sentence, real example, technical detail, link). Add a term there
rather than writing ad-hoc tooltips.

## 7. Motion

`motion/react` with the presets from `useMotionPresets()` (spring for layout and selection,
`fade` for content). Use motion to explain: page transitions, number count-ups
(`AnimatedNumber`), shared-layout tab indicators, relationship paths drawing along their
route, impact propagating hop by hop, and inspector panels sliding in. Everything respects
`prefers-reduced-motion`. No decorative floating objects. Loading states are shaped
skeletons (`Skeleton`, `.rv-skeleton`), not spinners.

## 8. Components

`components/ui/canvas.tsx`: `Tile`, `Reveal`, `Term`, `Evidence`, `GuidedNote`,
`GuidedOnly`/`ExpertOnly`/`ByMode`, `NextSteps`, `ExperienceSwitch`, `Segmented`,
`AnimatedNumber`, `severityFill`/`severityInk`.
`components/ui/primitives.tsx`: `PageHeader`, `PageContainer`, `Panel`, `Chip`, `Stat`,
`Button`, `Skeleton`, `LoadingBlock`, `EmptyState`, `Mono`.
`components/ui/states.tsx`: `ErrorState` (real backend error codes, never replaced by
fixture data), `ProvenanceBar`.

## 9. Accessibility

WCAG 2.2 AA intent: 4.5:1 text contrast, visible focus (`--focus` ring), keyboard paths for
every interaction (graph nodes are focusable, Enter selects, Escape clears), landmarks and
headings in order, `aria-live` for asynchronous results, colour never the only signal.
Axe runs in `e2e/a11y.spec.ts`.

## 10. Onboarding

`components/onboarding/Tour.tsx`: an optional, non-blocking coach card. Pages mark the live
element each step explains with `data-tour`: `posture` (Overview), `graph` (Explore),
`impact` (Investigate), `models` (Semantic Studio), `reconciliation` (Governance).
