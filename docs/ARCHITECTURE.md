# Architecture

A short tour of how Learning Tree is put together. The authoritative,
clause-numbered spec is [`../learning-tree-spec-sheet.md`](../learning-tree-spec-sheet.md);
this doc is the orientation you read first.

## The big picture

```
            content/ (Markdown tree = the database)
                       │
            ┌──────────┴───────────┐
            │  Express API (server/) │  walks the tree, derives progress,
            │                        │  writes frontmatter, watches files
            └──────────┬───────────┘
        HTTP /api/* + SSE /api/events │  + /content-assets/<rel>
            ┌──────────┴───────────┐
            │  React SPA (web/)      │  ARIA tree sidebar + reading pane
            └────────────────────────┘
        contracts shared by both: shared/types.ts (type-only)
```

There is **no database**. A folder of Markdown files *is* the state:

- **Folders → branches.** **`.md` files → leaves.**
- **Leaf completion** is persisted in each file's YAML frontmatter
  (`completed` / `completed_at`).
- **Branch progress** (`done/total`, status) is always **derived** at read time
  and never written to disk, so it can't drift.

## Server (`server/`)

| Module | Responsibility |
|---|---|
| `config.ts` | Loads + validates config. Precedence: **env > `learn.config.json` > defaults**. Resolves `contentRoot` to an absolute path once. |
| `paths.ts` | `resolveInside()` — safe path resolution that rejects traversal outside the content root (the main security boundary). |
| `tree.ts` | Walks the content folder into a `TreeNode` tree, resolves titles, sorts siblings, and keeps an **in-memory cache**. Provides `findNodeByPath`, `getAncestorChain`, `readNodeContent`, `invalidateCache`. |
| `progress.ts` | Derives branch `status` / `progress` (`annotate`, `reannotateAncestors`). Pure functions over the tree. |
| `frontmatter.ts` | `setCompletion()` — **non-destructive** YAML write (via `yaml` + `write-file-atomic`). Only `completed` / `completed_at` change; everything else is preserved. Rejects unsafe frontmatter (422). |
| `assets.ts` | Serves `/content-assets/<rel>` — images and files referenced from Markdown, traversal- and dotfile-guarded. |
| `watch.ts` | `chokidar` file watcher + SSE client registry. `markSelfWrite` suppresses the app's own writes; external edits broadcast. |
| `routes.ts` | Builds the `/api` router with dependencies injected (so tests use a fixture root). See [`API.md`](API.md). |
| `errors.ts` | `HttpError` + Express error middleware serializing to the `ApiError` shape. |
| `app.ts` / `index.ts` | `createApp` wires middleware + routes (used by supertest). `index.ts` is the real entry: boots the app **and** starts the watcher, serves `dist/web` in prod. |

The watcher is started in `index.ts`, **not** in `createApp`, so the supertest
integration suite never spawns real file watchers.

## Client (`web/`)

| Module | Responsibility |
|---|---|
| `api.ts` | `fetch` wrappers for the API + the `EventSource` SSE subscription. |
| `state.ts` | The store hook: tree, expansion, selection, open content, toasts. Owns the **optimistic** `toggleLeaf` and the SSE reconcile logic. |
| `tree-utils.ts` | Immutable optimistic tree updates + ancestor recomputation client-side. |
| `components/TreeSidebar.tsx`, `TreeRow.tsx` | Accessible ARIA tree with roving tabindex + keyboard nav. |
| `components/ReadingPane.tsx` | Renders Markdown: `react-markdown` + `remark-gfm` + `rehype-sanitize` **then** `rehype-highlight` (order matters — sanitize before highlight, spec §4). Rewrites asset/relative links to `/content-assets`. |
| `components/ProgressBadge.tsx`, `Toasts.tsx` | Derived-progress badge + non-blocking notifications. |
| `App.tsx`, `main.tsx`, `styles/theme.css` | Layout, mount, theming. |

## Two data flows worth knowing

### Checking off a leaf (the hot path — must stay interruption-free)

1. Client flips the leaf optimistically in local state (`toggleLeaf`) and
   recomputes ancestor progress in memory — **no reload, no layout shift**.
2. `POST /api/node/complete` writes the file via `setCompletion`.
3. The server updates its **in-memory cache in place** and recomputes the
   affected ancestor chain (deepest-first), returning `affectedAncestors`.
4. Because the write is a *self-write*, the watcher suppresses it — the server
   does **not** broadcast `tree-changed`. A later `GET /api/tree` (reload, second
   tab, reconnect) already reflects the change from the live cache.

### External edits (someone edits a file outside the app)

1. `chokidar` sees the change; `watch.ts` broadcasts an `SseEvent` over
   `/api/events`.
2. The client's `EventSource` receives `tree-changed` (refetch tree, preserving
   expansion/selection/scroll) or `node-changed` (refetch the open file in
   place). A deleted open file degrades gracefully to a "removed on disk" note.

## Contracts

Everything crossing the wire is typed in
[`../shared/types.ts`](../shared/types.ts): `TreeNode`, `NodeContent`,
`CompleteRequest` / `CompleteResponse`, `ApiError`, `SseEvent`. Both the server
and the web app import these **type-only**, so they can never disagree on shape.
