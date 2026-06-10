# HTTP API

All routes are served under `/api` (the client reaches them via Vite's proxy in
dev, same-origin in prod). Static content assets are served from
`/content-assets`. Types referenced below live in
[`../shared/types.ts`](../shared/types.ts).

Base URL in dev: `http://localhost:5174` (or `:5173` through the Vite proxy).
In prod: `http://localhost:4173`.

## Conventions

- All JSON. Paths are **POSIX-relative to the content root** (`''` is the root);
  the server rejects anything that resolves outside it.
- Errors use a single shape (`ApiError`):
  ```json
  { "error": { "code": "BAD_REQUEST", "message": "…", "detail": null } }
  ```
  with a stable machine `code` and an appropriate HTTP status.

## Endpoints

### `GET /api/health`

Liveness probe.

```json
{ "ok": true }
```

### `GET /api/tree`

Returns the full annotated tree as a `TreeNode`. Branches carry **derived**
`status` (`empty` \| `none` \| `partial` \| `complete`), `progress`
(`completedLeaves/totalLeaves`, or `null` when there are no leaves), and
`children`. Leaves carry `completed` / `completedAt`. Served from cache.

### `GET /api/node?path=<rel>`

Returns the content of a single node as `NodeContent` — a leaf's body, or a
branch's overview file (`index.md` / `README.md`). The response is

```ts
{ path, title, frontmatter, markdown, parseError? }
```

`markdown` is the raw body with frontmatter stripped. If frontmatter is
unparseable, `parseError: true` is set and the **full raw file** is returned in
`markdown` so the reading pane never breaks.

- `400 BAD_REQUEST` — `path` query param missing/empty.

### `POST /api/node/complete`

Toggle a leaf's completion. Body (`CompleteRequest`):

```json
{ "path": "branch/01-leaf.md", "completed": true }
```

Writes `completed` / `completed_at` into the file's frontmatter
**non-destructively** (no other keys, ordering, or comments touched), updates the
server cache in place, and returns `CompleteResponse`:

```ts
{
  node: { path, completed, completedAt },
  affectedAncestors: [ { path, status, progress, completedLeaves, totalLeaves }, … ]
}
```

`affectedAncestors` is the recomputed chain from the leaf's parent up to the
root, so the client can update progress badges without refetching the tree.

- `400 BAD_REQUEST` — body isn't `{ path: string, completed: boolean }`, or the
  path escapes the content root.
- `404 NODE_NOT_FOUND` — no checkable leaf at `path` (branch, overview, or
  missing file).
- `422` — the file's frontmatter is unsafe to write.

> Note: a successful check-off is a **self-write** — it deliberately does **not**
> emit an SSE `tree-changed` event (see below).

### `GET /api/events` (SSE)

Server-Sent Events stream of **external** file changes. Each message is an
`SseEvent`:

```ts
{ type: 'tree-changed' }              // structure changed → refetch the tree
{ type: 'node-changed', path: '…' }   // one file's content changed → refetch it
```

The app's own check-off writes are suppressed and never appear here. The stream
sends a keep-alive comment every 25s and sits outside compression; the client's
`EventSource` reconnects automatically.

### `GET /content-assets/<rel>`

Serves files referenced from Markdown (images, attachments) under the content
root. Traversal- and dotfile-guarded; refuses to serve outside the root.
