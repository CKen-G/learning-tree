# 🌳 Learning Tree

**Turn a folder of Markdown notes into a check-off-as-you-learn study tree.**

Point Learning Tree at a folder. Your subfolders become **branches**, your `.md`
files become **leaves**. Read a leaf, tick it complete, and your progress rolls
up the tree automatically — a branch is done when all the leaves inside it are.

It's built around two promises:

1. **Friction-free.** Ticking a box never reloads the page, opens a dialog,
   shifts the layout, jumps your scroll, or collapses the tree. You stay in the
   flow of studying.
2. **Your files are the database.** Completion is saved right inside each file's
   YAML frontmatter — so your progress is just text you own, diff in git, and
   back up by copying a folder. Branch progress is always *derived*, never
   stored, so it can't drift out of sync.

## Try it in 60 seconds

```bash
npm install
npm run dev          # then open http://localhost:5173
```

Expand **Getting Started** in the sidebar and work through its leaves in order.
It's a built-in, hands-on tutorial that teaches the app *by using the app* —
each short leaf covers one idea, and a nested sub-branch lets you watch progress
roll up the tree as you tick things off. When you're done, delete the sample
branches and drop in your own notes.

## Requirements

- **Node ≥ 20** and npm.

## Running it

```bash
# Develop — live-reloading client on :5173, API on :5174 (Vite proxies /api)
npm run dev          # http://localhost:5173

# Run it for real — one process serving the built client + API
npm run build
npm start            # http://localhost:4173
```

`npm start` serves the **prebuilt** client from `dist/web`, so run `npm run
build` first — it'll tell you clearly if you forget.

## Adding your own content

Drop Markdown files under `content/` and they appear in the tree — no build or
restart needed. A folder layout like this:

```
content/
  algebra/
    index.md            # branch overview (readable, NOT a checkable leaf)
    01-variables.md     # a leaf you can tick off
    equations/
      01-linear.md
      02-quadratic.md
  geometry/
    angles.md
```

Each leaf can carry optional frontmatter:

```yaml
---
title: Linear Equations             # else first # H1, else the filename
order: 1                            # manual ordering within a folder
id: linear-equations                # stable id; defaults to the file path
completed: true                     # app-managed — don't hand-edit
completed_at: 2026-06-08T14:23:00Z  # app-managed
---
```

The app writes **only** `completed` / `completed_at`; every other key, your
ordering, and your comments are left untouched. Keep `content/` under git and
each check-off becomes a reviewable, revertible diff.

> ✨ The easiest way to add a concept with correct frontmatter, filename prefix,
> and ordering is the **`new-concept`** skill — just run `/new-concept`.

## Configuration

Zero-config works out of the box. To override, add a `learn.config.json` at the
repo root or set an environment variable (env wins):

| Key | Env | Default | Meaning |
|---|---|---|---|
| `contentDir` | `CONTENT_DIR` | `./content` | Markdown tree root |
| `port` | `PORT` | `4173` (prod) / `5174` (dev api) | Server port |
| `host` | `HOST` | `127.0.0.1` | Bind address (local-only by default) |
| `theme` | — | `system` | `light` \| `dark` \| `system` |
| `indexFiles` | — | `["index.md","README.md"]` | Branch overview filenames |
| `indexIsCheckable` | — | `false` | Treat overview files as leaves |

## Tests

```bash
npm test              # unit + integration (Vitest + supertest)
npm run test:coverage # with coverage gates
npm run test:e2e      # Playwright E2E (proves check-off is interruption-free)
```

## How it's put together

`shared/types.ts` — the contracts shared by server and web · `server/` — the
Express API: tree walk, frontmatter writer, file watcher + live updates (SSE) ·
`web/` — the Vite + React single-page app (accessible ARIA tree, reading pane) ·
`tests/` — unit, integration, and E2E suites plus fixtures.

See `CLAUDE.md` for conventions and the build log.
