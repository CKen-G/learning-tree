# Contributing to Learning Tree

Developer-facing guide. For what the app *is* and how to use it, see
[`README.md`](README.md); for the normative behaviour spec, see
[`learning-tree-spec-sheet.md`](learning-tree-spec-sheet.md).

## Prerequisites

- **Node ≥ 20** and npm.
- That's it — there's no database or external service. The content tree under
  `content/` is the only state.

## Getting set up

```bash
npm install
npm run dev          # client on :5173, API on :5174 (Vite proxies /api → API)
```

Open <http://localhost:5173>. Edits to `server/`, `web/`, or `shared/` hot-reload.

## Everyday scripts

| Script | What it does |
|---|---|
| `npm run dev` | Live-reloading client (`:5173`) + API (`:5174`) together. |
| `npm run build` | Vite builds the client into `dist/web`. |
| `npm start` | Production: one process serving `dist/web` + the API on `:4173`. Run `build` first. |
| `npm run typecheck` | `tsc --noEmit` across the whole project. |
| `npm test` | Vitest unit + integration suite (one shot). |
| `npm run test:watch` | Vitest in watch mode. |
| `npm run test:coverage` | Vitest with coverage gates. |
| `npm run test:e2e` | Playwright E2E — proves check-off is interruption-free. |

## Project layout

```
shared/types.ts   Contracts shared by server + web (imported type-only by both).
server/           Express API — see docs/ARCHITECTURE.md.
web/              Vite + React single-page app.
tests/            Unit + integration (Vitest/supertest); tests/e2e/ is Playwright.
content/          The Markdown study tree the dev server serves.
docs/             This developer documentation.
```

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for how the pieces fit together
and [`docs/API.md`](docs/API.md) for the HTTP contract.

## Conventions

- **TypeScript throughout.** Run `npm run typecheck` before pushing.
- **Don't drift the contracts.** Anything in `shared/types.ts` and the routes in
  `docs/API.md` is consumed by both halves of the app — change them deliberately
  and update both sides plus the spec.
- **Two invariants the whole design protects** (spec §15):
  1. **Interruption-free.** Ticking a leaf must never reload, dialog, shift
     layout, jump scroll, or collapse the tree. The E2E suite guards this.
  2. **Files are the database.** Completion lives in each file's YAML
     frontmatter; the writer only ever touches `completed` / `completed_at` and
     leaves all other keys, ordering, and comments intact. Branch progress is
     *derived*, never stored.
- **Git author** is configured locally as `kenn <kenncg15@gmail.com>`. Work on
  `main`; commit per logical change.

## Testing

- **Unit/integration** (Vitest + supertest) run in the sandbox and cover the
  tree walk, progress derivation, frontmatter writer, and API routes.
- **E2E** (Playwright) builds the app and drives a real browser to assert the
  interruption-free behaviour. It needs a real machine with a browser.

Add or update tests alongside any change to server logic or the API contract.

## Adding content

The fastest way to add a concept (leaf) or branch with correct frontmatter,
filename prefix, and ordering is the **`new-concept`** skill — run
`/new-concept`. The mechanics are documented in `README.md` under *Adding your
own content*.
