# Revora web

Next.js frontend for Revora: Overview, Ontology Explorer, explainable intelligence, Apache Ossie Studio
(library, comparison, round-trip lab), Semantic Views and System pages.

The browser only talks to this origin. `/api/revora/[...path]` forwards an allow-listed set of paths
(`health`, `api/v1/...`) to the FastAPI backend at `REVORA_API_URL` (server-side only, default
`http://127.0.0.1:8000`). Snowflake credentials stay in the backend.

```bash
npm ci
npm run dev        # http://localhost:3000 (start the backend first: `make backend-fixture` from the repo root)
npm test           # Vitest + Testing Library + axe, using responses recorded from the fixture backend
npm run typecheck
npm run lint
npm run build
```

`src/lib/api/schema.ts` is generated from `openapi.json` (`make openapi` from the repo root). Recorded
test responses in `src/test/recorded/` are regenerated with `make record-fixtures`; they come from the
labelled synthetic fixture dataset, never from Snowflake.
