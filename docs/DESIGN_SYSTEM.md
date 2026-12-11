# Revora Design System — "Porcelain & Ink" (proposal v0.1)

Status: **Proposal** (Phase 1), now partly superseded. The colour tokens were replaced by the monochrome set in `docs/UI_CLARITY_REDESIGN_REPORT.md` §1 (the graph canvas now follows the theme). The type, spacing and motion rules below still apply.

## 1. Principles

1. **Evidence before decoration.** Every number, edge and AI claim traces back to a source row, ontology axiom or semantic metric. The UI shows where things came from as a visible element, not a hidden tooltip.
2. **Two surfaces, one language.** Work happens on a light *porcelain* workspace. Relationships live on a dark *graph canvas*. The two surfaces share type, spacing and accent hues, so moving between them feels like changing lighting, not changing apps.
3. **Restraint.** Accents are rare and they mean something. Electric blue marks interactive and selected things. Teal marks things that are verified, governed or validated. Nothing else gets colored.
4. **Density with calm.** Enterprise users want dense information. Use tight tabular rhythm, hairline rules and generous outer margins, not cards inside cards.

## 2. Color tokens

### Light workspace (default)
| Token | Hex | Use |
|---|---|---|
| `--porcelain-0` | `#FBFBF9` | App background |
| `--porcelain-1` | `#F4F4F0` | Recessed panels, table header |
| `--porcelain-2` | `#E8E8E2` | Hairline borders (1px) |
| `--ink-900` | `#0E1116` | Primary text, headings |
| `--ink-700` | `#2B313B` | Body text |
| `--ink-500` | `#5B6472` | Secondary text, labels (AA on porcelain-0) |
| `--ink-300` | `#A3AAB5` | Disabled, placeholder |
| `--electric-600` | `#2347FF` | Primary action, focus ring, selection |
| `--electric-100` | `#E6EBFF` | Selected row / chip background |
| `--teal-600` | `#0E8F87` | Verified / governed / SHACL-valid |
| `--teal-100` | `#DDF3F1` | Verified badge background |
| `--signal-amber` | `#B76E00` | Warning (SHACL warning, cost alert) |
| `--signal-red` | `#C2362B` | Violation, P1 incident |

### Dark graph canvas
| Token | Hex | Use |
|---|---|---|
| `--canvas-0` | `#0A0D12` | Canvas background |
| `--canvas-1` | `#121722` | Floating inspector panel |
| `--canvas-grid` | `#1A2030` | Dot grid (24px pitch) |
| `--canvas-edge` | `#3A4560` | Default edge stroke |
| `--canvas-text` | `#E7EAF0` | Labels |
| `--electric-400` | `#5B7CFF` | Selected node / traversal path |
| `--teal-400` | `#2EC4B6` | Edges backed by a semantic-view relationship |

Node classes on the canvas use the **ontology class**, not arbitrary color. Each top-level class gets a *shape* (Application ◆, CloudResource ■, Team ●, Department ⬡, Incident ▲, CostRecord ▬). Hue stays neutral, and only selection, evidence and violation states add color. This keeps the canvas readable with 6+ classes and works for color-blind users.

## 3. Typography

- **UI / body:** Inter (variable), `font-feature-settings: "ss01","cv11","tnum"` (tabular numbers everywhere).
- **Display:** Inter Tight 600 at -2% tracking, used for page titles only.
- **Code / IRIs / SQL:** JetBrains Mono 450.
- Scale (px): 12 · 13 · 14 (base) · 16 · 20 · 28 · 40. Line-height 1.45 for body, 1.2 for display.
- IRIs are shown as CURIEs (`rev:Application`), and the full IRI appears when you hover.

## 4. Space, shape, motion

- 4px base grid. Spacing tokens are 4/8/12/16/24/32/48/64.
- Radius: 6px for controls, 10px for panels, 999px for status chips. No heavy shadows. Elevation is a 1px hairline plus `0 1px 2px rgb(14 17 22 / 0.04)`.
- Motion: 160ms `cubic-bezier(.2,.7,.2,1)` for UI and 420ms for graph layout transitions. Honor `prefers-reduced-motion`.

## 5. Signature components

1. **Evidence Rail.** A right-hand column on every analytical or AI view. It lists each claim with its source chip: `SQL` (the generated semantic-view query, copyable), `ROW` (sample source records), `AXIOM` (OWL/SHACL statement), `DOC` (Cortex Search hit). Teal check means validated, amber means inferred.
2. **Ontology Lens.** A split view with the OWL class/property tree on the left and the Ossie semantic definition (YAML) on the right. A mapping line joins them, and hovering an ontology property highlights the Ossie field and Snowflake column it maps to.
3. **Graph Canvas.** A WebGL graph (Sigma.js + Graphology, decided in Phase 3) on `--canvas-0`. It has a floating inspector, path-tracing between two nodes (for example *Incident → Application → CloudResource → CostRecord*) and blast-radius expansion by hop count.
4. **Investigation Thread.** An AI conversation built from structured steps (question, plan, tool calls, answer). Every tool call can be expanded to show its exact SQL or search query and row counts.
5. **Shape Report.** SHACL validation results grouped by shape, with focus-node links into the graph.

## 6. Key screens (no placeholder pages)

Only screens backed by real data get built:
- **Explore**: graph canvas over the live knowledge graph built from Snowflake rows.
- **Model**: Ontology Lens (OWL ↔ Ossie ↔ Semantic View).
- **Investigate**: Investigation Thread + Evidence Rail (Cortex Agent).
- **Govern**: SHACL Shape Report + semantic-view lineage.

## 7. Accessibility

WCAG 2.2 AA contrast for all text tokens on their intended surfaces. Every interaction works from the keyboard, including graph node focus order by degree. Every graph view has an equivalent data table ("View as table").
