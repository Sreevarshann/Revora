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

Tokens for each concept are scoped in `web/src/app/globals.css` (`[data-concept=…]`). Libraries
added for the prototypes: `motion` (animation) and `d3-force` (graph layout).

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

_Pending the owner's review of the three prototypes._ Nothing in `/concepts/*` is merged to
`main`, and nothing is deployed, until a concept is approved.
