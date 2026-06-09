# Learning Tree

A local-first, check-off-as-you-learn study tracker over a folder of Markdown files.
Folders become **branches**, `.md` files become **leaves**. You read a leaf, tick it complete,
and completion rolls up automatically — a branch is complete when all of its leaf descendants are.

Two hard constraints (see [the spec](./learning-tree-spec-sheet.md)):

1. **Friction-free.** Ticking a box never reloads the page, opens a dialog, shifts layout, jumps
   scroll, or collapses the tree.
2. **Files are the database.** Leaf completion is stored in each file's YAML frontmatter, written
   non-destructively. Branch progress is always *derived*, never stored — so it can't go stale.

## Requirements

- **Node ≥ 20** and npm.

## Quick start

```bash
npm install
npx playwright install --with-deps   # only needed for E2E tests

# Develop (Vite HMR client on :5173, API on :5174; Vite proxies /api + /content-assets)
npm run dev          # open http://localhost:5173

# Run it for real (single process serving the built client + API)
npm run build
npm start            # open http://localhost:4173
```

`npm start` serves the **prebuilt** client from `dist/web`; it exits with a clear message if you
forgot to `npm run build` first.

## Authoring content

Put Markdown under `content/` (override with `CONTENT_DIR` or `learn.config.json`). For example:

```
content/
  algebra/
    index.md            # branch overview (readable, NOT a checkable leaf)
    01-variables.md     # a leaf
    equations/
      01-linear.md
      02-quadratic.md
  geometry/
    angles.md
```

Optional leaf frontmatter:

```yaml
---
title: Linear Equations     # else first # H1, else humanized filename
order: 1                     # manual ordering within a folder
id: linear-equations         # stable id; defaults to the relative path
completed: true              # app-managed
completed_at: 2026-06-08T14:23:00Z  # app-managed
---
```

The app writes **only** `completed`/`completed_at`; all other keys, ordering, and comments are
preserved. Keeping `content/` under git makes every check-off a reviewable, revertible diff.

## Configuration

Zero-config works. Override via `learn.config.json` (repo root) or env vars (env wins):

| Key | Env | Default | Meaning |
|---|---|---|---|
| `contentDir` | `CONTENT_DIR` | `./content` | Markdown tree root |
| `port` | `PORT` | `4173` (prod) / `5174` (dev api) | Server port |
| `host` | `HOST` | `127.0.0.1` | Bind address (local-only) |
| `theme` | — | `system` | `light` \| `dark` \| `system` |
| `indexFiles` | — | `["index.md","README.md"]` | Branch overview filenames |
| `indexIsCheckable` | — | `false` | Treat overview files as leaves |

## Tests

```bash
npm test              # unit + integration (Vitest + supertest)
npm run test:coverage # with coverage gates (frontmatter.ts, progress.ts ≥ 95%)
npm run test:e2e      # Playwright E2E (interruption-free + persistence)
```

## Project layout

`shared/types.ts` — contracts shared by server + web · `server/` — Express API, tree walk,
frontmatter writer, watcher/SSE · `web/` — Vite + React SPA (ARIA tree, reading pane) ·
`tests/` — unit/integration/E2E + fixtures. See `CLAUDE.md` for the build log and conventions.
