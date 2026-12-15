# UI redesign (started 2026-12-15)

## Why

The owner's verdict on the current UI: boring, unnecessarily complicated and visually
unimpressive. It reads as a generic admin dashboard. The goal is a distinctive, premium
enterprise intelligence platform. Its priorities:

- intuitive navigation;
- interactive visualisations;
- sophisticated motion;
- beautiful typography;
- clear business storytelling;
- an impressive ontology exploration experience.

## Constraints that do not change

- Every verified backend capability stays:
  - the live Snowflake path (CORE and native Semantic View metrics, with query IDs);
  - the RDF/OWL/SHACL ontology engine;
  - Apache Ossie validate / compare / propose / review;
  - Supabase sign-in, roles and RLS persistence.
- Security stays as it is: the browser talks only to the Next.js origin, holds no tokens, and
  the backend enforces roles.
- Live data only. Provenance (source, query IDs) is always visible, and fixture data is always
  labelled.
- Accessibility: landmarks, keyboard paths, reduced motion, AA contrast.
- **No public deployment** (Render, Vercel) until the owner approves the redesigned UI.

## Process

1. Build three significantly different, browser-rendered prototypes on the live API, under
   `/concepts/*`. The product shell is hidden there, and each concept brings its own chrome.
2. The owner reviews them and picks a direction, or a combination.
3. Rebuild the product pages in the chosen direction, page by page, behind the existing tests.
   Then run the full end-to-end and accessibility suites.

## The three concepts

| | A · Observatory | B · Briefing | C · Canvas |
|---|---|---|---|
| Route | `/concepts/observatory` | `/concepts/briefing` | `/concepts/canvas` |
| Mood | Cinematic dark, luminous data, glass panels | Editorial intelligence briefing, warm paper, serif | Bright, spatial, bento tiles, electric gradient |
| Home screen | The ontology constellation itself, with a guided storyline rail | A scrolling narrative in chapters, with sticky index and footnoted sources | A canvas of live tiles that expand into focus |
| Navigation | Floating orbit or command bar, plus storyline chapters | Masthead and chapter index | ⌘K command palette first, plus a slim top bar |
| Ontology | Force-directed constellation; blast radius animated along impact paths | Layered or radial diagram linked to prose; margin notes | Pivotable column lens (Department → Application → Resource), with a force-graph toggle |
| Signature | Light travelling along evidence paths | Every number has a sentence and a footnoted source | Shared-layout tile expansion and the command palette |

Libraries added for the prototypes and kept for the product: `motion` (animation) and
`d3-force` (graph layout). The per-concept tokens were removed with the prototypes.

## Review status (2026-12-15)

All three prototypes run on the live local API (Snowflake through `REVORA_API_DEV_SVC`), at
`http://localhost:3000/concepts/{observatory,briefing,canvas}`; the index is `/concepts`.
Before the owner's review, each was checked in the browser at 1440 px, 1024 px and 390 px,
and these layout defects were fixed:

- **A · Observatory:** the camera now frames the constellation between the headline panel, the
  drawer and the storyline rail. Edge labels no longer overlap. Node labels are counter-scaled
  when the camera zooms out, and a greedy collision pass hides lower-priority labels that would
  overlap (they reappear on hover or selection).
- **B · Briefing:** the ontology map is drawn at real pixel size with label gutters (no clipped
  department names). The chapter 2 impact tree is larger, and content appears even when the
  scroll reveal does not fire. On mobile the map becomes a nested list.
- **C · Canvas:** the lens connectors are measured from layout offsets, not from transformed
  bounding boxes, so curves join the right cards during and after the expand animation. The
  compact lens uses wrapping HTML cards. Query IDs wrap instead of clipping, and tile titles
  wrap. Blast-radius paths are one labelled row each, with dividers between them.

Gates on the branch: `tsc`, `eslint`, `next build`, and 106 web tests all pass.

## Decision

**Concept C · Canvas, approved by the owner on 2026-12-15**, with the instruction to make it
significantly more premium, sophisticated and intuitive without changing direction. The other
two prototypes and the `/concepts/*` routes have been removed now that Canvas is integrated
(the prototype code stays in the Git history at `ffaa88f`).

## Integration (built locally, awaiting the owner's final approval)

- **Design system:** Canvas tokens replace the monochrome set in `app/globals.css` (light and
  dark), with Geist / Sora / Geist Mono type and the gradient brand mark. See
  `docs/DESIGN_SYSTEM.md`.
- **Journey and navigation:** five areas follow the visitor's questions:
  Overview (Discover: what is happening?), Explore (how is everything connected?),
  Investigate (what is affected?), Semantic Studio (Understand: what does the data mean?)
  and Governance (Verify: can I trust it?). One model (`lib/nav.ts`) drives the top bar, the
  area tabs, the breadcrumbs, page headers and the ⌘K palette. Existing URLs are kept.
- **Experience levels:** Guided (the default: plain English, collapsed evidence, suggested
  next steps) and Expert (full terminology, YAML, SQL, query IDs, advanced graph controls),
  switched in the header and stored on the device. Both read the same live API.
- **Explanations:** a glossary (`lib/glossary.ts`) of plain sentences, real examples and
  technical detail, shown inline through `Term`.
- **Onboarding:** an optional, non-blocking tour (welcome → the five stages, on the most severe
  open incident from the API), with progress, previous/next, skip and restart.
- **Trust centre:** a new `/governance` page that gathers reconciliation, data quality, SHACL,
  reasoning, lineage, proposals and an honest AI status.
