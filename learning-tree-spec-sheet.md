# Learning Tree — Build Specification (v2.2, build-ready)

> **Working title:** Learning Tree (rename freely)
> **Status:** Buildable spec — all decisions resolved, no open questions.
> **Audience:** An engineer or autonomous agent who will implement this without further clarification.
> **Last updated:** 2026-06-09

This document is self-contained. Sections 3–5 fix every decision and the stack; Sections 8–14 define the data, algorithms, API, and UI precisely enough to implement; Section 19 defines how to verify it; Section 21 gives the build order. Code blocks are **reference implementations** — correct and copyable, but an implementer may refactor as long as the contracts (Sections 9, 13) and the interruption-free criteria (Section 15) hold.

> **v2.2 corrections (accuracy/efficiency review of v2.1).** Fixes applied to v2.1, in order of severity:
> 1. **Branch overview was specified as "readable" but unreachable.** Goals/§7.1/§23 call `index.md`/`README.md` overview content "readable," but §14 never wired any way to view it: branches only expanded/collapsed and the reading pane only rendered leaves. §14.2/§14.5/§14.6 now define selecting a branch to load its `overviewPath` into the reading pane, and §13 clarifies `GET /api/node` may target an overview file.
> 2. **`NodeContent` had no `parseError`, contradicting §13.** §13 said a node "returns with `parseError: true`" on malformed frontmatter, but the `NodeContent` schema (§9) lacked the field, so the reading pane had no way to know. Added `NodeContent.parseError` and defined the body/frontmatter returned on parse failure (§9, §13).
> 3. **"Re-annotate the ancestor chain" (§11) was O(subtree)-per-ancestor with the recursive `annotate`.** The reference `annotate` always recurses the *whole* subtree, so applying it per ancestor re-walks each ancestor's entire subtree (worst case O(n·depth)). Added a pure O(depth) `reannotateAncestors(delta)` (§12.4) and made §11 use it; the completion route now derives `delta` from the cached leaf's actual change so a no-op toggle leaves the cache untouched.
> 4. **`node-changed` refetch could 404 on deletion and was undefined behavior.** An external delete emits `node-changed` for the open file; the §14.4 refetch would 404. §14.4 now treats a 404 refetch exactly like a `tree-changed` deletion (keep last content, show the "removed on disk" note, never move scroll).
> 5. **`walkTree` reference impl serialized all disk I/O.** §17 invited parallel sibling reads, but the reference body `await`ed every leaf *and* every recursive subdirectory walk sequentially — the dominant cold-start/rebuild cost. §12.2 now maps entries to promises and `Promise.all`s them; final order is still deterministic (`sortNodes` runs after). §17 wording aligned.
> 6. **Index-file detection was case-sensitive and non-deterministic with two index files.** `cfg.indexFiles.includes(e.name)` missed `README.MD` on case-insensitive filesystems (it then became a *checkable leaf*), and a folder with both `index.md` and `README.md` picked one by OS `readdir` order. §12.2 now matches case-insensitively and uses `indexFiles` order as a deterministic precedence; `resolveBranchTitle`'s unused `cfg` param removed.
> 7. **Leaf checkbox created a second Tab stop, fighting the ARIA tree's roving tabindex (criterion 7 risk).** §14.2/§14.6 now pin the checkbox to `tabindex={-1}` with focus and `Space` handled at the treeitem level, so the tree keeps a single tab stop while preserving the `role="checkbox"` the §19.4 locator depends on.
> 8. **Toasts and SSE flush were under-specified relative to the interruption-free criteria.** Toasts must be out of document flow (criteria 3–4); the SSE route must not sit behind compression and should heartbeat so proxies don't drop idle streams (§13, §14.3, §18).
> 9. **Smaller notes folded in:** §13 example `progress` values are the rounded *display* of the raw float the API actually returns; permanent (`422`) vs retryable write errors get distinct toast copy (§14.3); duplicate author-supplied `id`s break React keying and fall back to path (§7.3); the `/content-assets` dotfile guard rejects a dot in *any* segment, not just the basename (§13); `firstH1` should skip fenced code blocks (§12.2 note); `npm start` requires a prior `npm run build` and fails loudly if `dist/web` is absent (§5.1).
>
> Everything in v2.1 was otherwise sound — the in-place cache update, parser-divergence guard, atomic-write strategy, plugin order, build-path reconciliation, and the byte-level frontmatter fixtures are all kept.

> **v2.1 corrections (correctness/efficiency review).** Fixes applied to v2, in order of severity:
> 1. **Stale cache after check-off (would fail the §19.4 reload-persistence test).** Self-writes are suppressed from the watcher, so they never invalidated the cache. §11 now requires the completion route to update the cached leaf **in place** and re-`annotate` its ancestor chain. Added a §19.3 regression test.
> 2. **File-corruption risk from read/write parser divergence.** Read path (`gray-matter`) recognizes frontmatter shapes the write-path `FM_RE` does not (empty `---\n---`, trailing-space fence, BOM), and the old `!m` branch would **prepend a second frontmatter block**. §12.3 now guards against this; §19.1 adds fixtures.
> 3. **Build-output path mismatch.** Vite writes `dist/web` but §5.1 said Express serves `web/dist` → SPA 404s under `npm start`. Paths reconciled.
> 4. **`node-changed` defined but never emitted** → external edits to the *open* file didn't refresh the reader. Watcher now emits it (§12.5) and the client consumes it (§14.4).
> 5. **`npm start` not cross-platform** (inline `NODE_ENV=` fails on Windows) → now uses `cross-env`.
> 6. **rehype plugin order** would strip syntax highlighting → `rehype-sanitize` now runs before `rehype-highlight` (§4, §14.5).
> 7. **Watcher temp-file false positives** from `write-file-atomic` → watcher now ignores atomic temp files and reacts only to `.md` (§12.5).
> 8. **`resolveBranchTitle` was called but never defined** → reference implementation added (§12.2).
> 9. **`shared/types.ts` imported everywhere but missing from the repo tree** → added (§5). **`/api/health`** (used by M0 DoD) added to the API contract (§13). **`/content-assets` now refuses dotfiles** (§13). Express major pinned (wildcard-route syntax differs between v4/v5, §4). §17 performance wording aligned with the actual full-rebuild implementation. §19.4 now asserts criterion 1 (no navigation) and notes a criterion-7 keyboard test.
>
> Everything else in v2 was sound — the derived-branch model, non-destructive `eemeli/yaml` write strategy, optimistic-update + self-write-suppression flow, atomic writes, path-traversal guard, ARIA/keyboard plan, and the byte-level frontmatter test priority are all kept as-is.

---

## 1. Overview

Learning Tree turns a folder of Markdown files into a hierarchical, check-off-as-you-learn study tracker that runs locally. Folders are branches; `.md` files are leaves. The learner reads a leaf, ticks it complete, and completion rolls up automatically: a branch is complete when all its leaf-descendants are complete, recursively to the root.

Two hard constraints shape everything:

1. **Friction-free.** Ticking a box must never reload the page, open a dialog, shift layout, jump the scroll, or collapse the tree. (Formalised as testable criteria in Section 15.)
2. **Files are the database.** Leaf completion is persisted inside each file's YAML frontmatter, written **non-destructively**. Branch state is always *derived*, never stored, so it can never go stale.

The app runs as a small local server plus a browser SPA, started with one command.

---

## 2. Goals & Non-Goals

**Goals (v1):** render the folder as a tree; read rendered Markdown per node; toggle leaf completion instantly and non-disruptively; derive and show branch progress; persist completion to frontmatter without damaging files; run via one command on localhost; reflect external file edits live without disrupting the learner's place.

**Non-Goals (v1):** in-app content authoring/editing; multi-user/auth/cloud sync; quizzing/spaced repetition; analytics beyond progress %; public hosting. (See Section 22.)

---

## 3. Resolved Decisions

These were previously open; all are now fixed to the most practical option. They are normative.

| # | Decision | Resolution | Why this is practical |
|---|---|---|---|
| 3.1 | Stack | Node ≥ 20, TypeScript, Vite + React client, Express API, Vitest + Playwright tests | Single language; best Markdown/frontmatter/watch tooling; ubiquitous and easy for any agent |
| 3.2 | Is `index.md` a checkable leaf? | **No.** `index.md`/`README.md` is the branch's *overview content only*; excluded from leaf counts | Keeps the completion model clean; branch completion depends solely on real leaves |
| 3.3 | Manual branch "complete all" | **Deferred to future.** Only leaves are directly checkable in v1 | Smaller surface; avoids accidental mass file writes; matches the stated model |
| 3.4 | Branch completion storage | **Derived only, never written to disk** | Adding/removing leaves auto-recomputes; no stale flags |
| 3.5 | Ordering within a parent | `frontmatter.order` asc (nulls last) → numeric filename prefix (`01-`) → case-insensitive alphabetical; `index.md` is not ordered (it's overview) | Predictable, author-controllable, zero-config default |
| 3.6 | Progress persistence | Leaf `completed`/`completed_at` in frontmatter; written non-destructively + atomically | Portable, git-diffable, human-readable; no separate DB |
| 3.7 | Markdown rendering | Client-side (`react-markdown`), server sends raw Markdown | Thin server; themable, fast reading pane |
| 3.8 | Completion broadcast | Self-writes (check-offs) are **not** broadcast over SSE; only *external* edits are | Check-off stays purely optimistic and flicker-free |

---

## 4. Tech Stack (exact)

**Runtime:** Node ≥ 20 LTS. TypeScript throughout.

**Client:** Vite + React 18+ + TypeScript. Markdown via `react-markdown` with `remark-gfm` (tables/strikethrough/task-lists), `rehype-sanitize` (XSS defense), then `rehype-highlight` (code) + `highlight.js` stylesheet.

> **Plugin order is load-bearing.** Run `rehype-sanitize` **before** `rehype-highlight`. If sanitize runs *after* highlight, its default schema strips the `<span class="hljs-…">` nodes and `hljs`/`language-*` classes that highlight injects, so code renders unstyled. Sanitizing first cleans untrusted author HTML; the highlighter then adds trusted, already-safe markup. (Alternatively keep highlight-then-sanitize but extend the sanitize schema to allow `span` + `className` on `code`/`span`.) `rehypePlugins={[rehypeSanitize, rehypeHighlight]}`.

**Server:** Express. **Pin a single major (Express 4 recommended for v1).** The wildcard route used for `/content-assets` differs between majors: Express 4 accepts `app.get('/content-assets/*', …)`, whereas Express 5 (path-to-regexp v8) requires a named splat, e.g. `app.get('/content-assets/*splat', …)`. Pick one major and write the route accordingly. Modules:
- `gray-matter` — **read-only** frontmatter parsing for tree building.
- `yaml` (eemeli/yaml) — **write path**; `parseDocument().toString()` preserves comments and key order on round-trip. (This is why we do not use `gray-matter.stringify`, which re-serializes and can reorder/strip.)
- `write-file-atomic` — atomic, durable writes (temp file → fsync → rename; handles cross-platform replace).
- `chokidar` — filesystem watcher (use `awaitWriteFinish` to avoid reading partial files).

**Dev/build:** `vite`, `@vitejs/plugin-react`, `tsx` (run TS server without a build step), `concurrently` (run client + API together).

**Tests:** `vitest` (unit + integration), `supertest` (API integration), `@testing-library/react` + `jsdom` (component), `@playwright/test` (E2E, including interruption-free assertions).

> Use current stable versions of each package; pin only Node ≥ 20. None of these choices require a network service.

---

## 5. Repository Structure

```
learning-tree/
├─ content/                     # the Markdown tree (the data) — default content root
│  └─ ...                       # author-owned .md files and folders
├─ shared/
│  └─ types.ts                  # TreeNode, NodeContent, Complete*, SseEvent, etc. (imported by server + web; type-only)
├─ server/
│  ├─ index.ts                  # express bootstrap, static serving in prod, port binding
│  ├─ config.ts                 # load + validate learn.config.json + env, resolve contentRoot
│  ├─ tree.ts                   # walkTree, readLeaf, sortNodes, title/order resolution, cache
│  ├─ progress.ts               # annotate() — derive branch totals/status (pure, unit-tested)
│  ├─ frontmatter.ts            # readCompletion (gray-matter), setCompletion (yaml + atomic)
│  ├─ paths.ts                  # resolveInside() path-traversal guard
│  ├─ watch.ts                  # chokidar → SSE; self-write suppression
│  ├─ routes.ts                 # /api/* handlers
│  └─ errors.ts                 # HttpError + error response shape
├─ web/
│  ├─ index.html
│  ├─ main.tsx
│  ├─ App.tsx                   # layout: sidebar + reading pane + global progress
│  ├─ api.ts                    # typed fetch wrappers + EventSource subscription
│  ├─ state.ts                  # tree state, expandedIds, selectedId, optimistic update logic
│  ├─ components/
│  │  ├─ TreeSidebar.tsx        # ARIA tree, rows, checkboxes, progress indicators
│  │  ├─ TreeRow.tsx
│  │  ├─ ReadingPane.tsx        # react-markdown render, asset/link rewriting, "Mark complete"
│  │  └─ ProgressBadge.tsx
│  └─ styles/                   # theme tokens (light/dark), highlight.js css
├─ tests/
│  ├─ fixtures/                 # sample content folders for deterministic tests
│  ├─ frontmatter.test.ts       # round-trip / non-destructive write cases
│  ├─ tree.test.ts              # folder→tree mapping
│  ├─ progress.test.ts          # derivation math
│  ├─ api.test.ts               # supertest integration
│  └─ e2e/
│     └─ checkoff.spec.ts       # Playwright interruption-free + persistence
├─ learn.config.json            # optional; sensible defaults if absent
├─ vite.config.ts
├─ tsconfig.json
├─ playwright.config.ts
└─ package.json
```

### 5.1 package.json scripts

```json
{
  "scripts": {
    "dev": "concurrently -n api,web \"npm:dev:api\" \"npm:dev:web\"",
    "dev:api": "tsx watch server/index.ts",
    "dev:web": "vite",
    "build": "vite build",
    "start": "cross-env NODE_ENV=production tsx server/index.ts",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:e2e": "playwright test"
  }
}
```

- **Dev:** `npm run dev` → Vite on `5173` (HMR), Express API on `5174`, Vite proxies `/api` and `/content-assets` to the API.
- **Run it (single process, one URL):** `npm run build` then `npm start` → Express serves the Vite build output and the API on one port (default `4173`). This satisfies "run the project, start localhost."

> **Build-output path (must match):** `vite.config.ts` writes to `dist/web` (see §5.2: `outDir: '../dist/web'`, resolved relative to `root: 'web'` → repo-root `dist/web`). `server/index.ts` **must serve that same directory** in production. Do not write `web/dist` (a different path) anywhere; serving the wrong directory yields 404s for the SPA. Recommended: `express.static(path.resolve(process.cwd(), 'dist/web'))` with an SPA fallback to `dist/web/index.html`. Because `npm start` serves a *prebuilt* directory, in production mode `server/index.ts` should check that `dist/web/index.html` exists at boot and, if absent, exit with a clear message (e.g. `dist/web not found — run \`npm run build\` first`) rather than starting a server that 404s every page.

### 5.2 vite.config.ts (proxy)

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  root: 'web',
  build: { outDir: '../dist/web', emptyOutDir: true },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:5174', changeOrigin: true },
      '/content-assets': { target: 'http://localhost:5174', changeOrigin: true }
    }
  }
});
```
SSE (`/api/events`) proxies over plain HTTP without special config.

### 5.3 Dependencies

```
# runtime
express gray-matter yaml write-file-atomic chokidar
# client
react react-dom react-markdown remark-gfm rehype-highlight rehype-sanitize highlight.js
# dev / build
typescript tsx vite @vitejs/plugin-react concurrently cross-env
# test
vitest @testing-library/react @testing-library/jest-dom jsdom supertest @playwright/test
# types
@types/express @types/node @types/react @types/react-dom @types/supertest
```

---

## 6. Configuration

Zero-config works (defaults below). Override via `learn.config.json` at repo root or environment variables (env wins).

| Key | Env | Default | Meaning |
|---|---|---|---|
| `contentDir` | `CONTENT_DIR` | `./content` | Markdown tree root (resolved to absolute at startup) |
| `port` | `PORT` | `4173` (prod) / `5174` (dev api) | Server port |
| `theme` | — | `system` | `light` \| `dark` \| `system` |
| `indexFiles` | — | `["index.md","README.md"]` | Filenames treated as branch overview |
| `indexIsCheckable` | — | `false` | Per decision 3.2 |
| `host` | `HOST` | `127.0.0.1` | Bind address (local-only) |

`config.ts` must resolve `contentRoot = path.resolve(contentDir)` once and reject if it does not exist or is not a directory.

---

## 7. Content Model

### 7.1 Mapping (per decisions 3.2, 3.5)
- Folder = branch. `.md` file = leaf. Nesting depth = concept depth.
- A folder may contain one overview file (`index.md`/`README.md`): attached to the branch as `overviewPath`, **not** a leaf, **not** counted.
- Hidden entries (dotfiles/dirs) are ignored.

### 7.2 Frontmatter schema (leaf files)
```yaml
---
title: Linear Equations            # optional (resolution in 7.3)
completed: true                    # the only app-written flag; absent/false = not done
completed_at: 2026-06-08T14:23:00Z # optional ISO-8601; set only on false→true transition
order: 1                           # optional manual order within parent
id: linear-equations               # optional stable id; defaults to relative path
---
```
The app writes/edits **only** `completed` and `completed_at`. All other keys, their order, and any comments are author-owned and preserved (Section 12.3).

### 7.3 Title and order resolution
- **Leaf title:** `frontmatter.title` → first `# H1` in body → humanized filename (`01-linear-equations.md` → "Linear Equations", stripping a leading `NN-` and replacing `-`/`_` with spaces, title-cased).
- **Branch title:** overview file's `frontmatter.title` → overview's first `# H1` → humanized folder name.
- **Order:** `frontmatter.order` (number, asc, nulls last) → numeric filename prefix → case-insensitive alphabetical by resolved title.
- **Stable id:** `frontmatter.id` else POSIX relative path from content root.

---

## 8. Diagrams

**Folder → tree:**
```mermaid
graph TD
  Root["content/ (root branch)"] --> A["algebra/ (branch)"]
  Root --> B["geometry/ (branch)"]
  A --> A0["index.md — overview (NOT a leaf)"]
  A --> A1["01-variables.md (leaf)"]
  A --> A2["equations/ (branch)"]
  A2 --> A2a["01-linear.md (leaf)"]
  A2 --> A2b["02-quadratic.md (leaf)"]
  B --> B1["angles.md (leaf)"]
```

**Runtime architecture:**
```mermaid
flowchart LR
  subgraph Browser["Browser SPA (Vite/React)"]
    Tree["TreeSidebar (ARIA tree)"]
    Reader["ReadingPane (react-markdown)"]
  end
  subgraph Server["Express — binds 127.0.0.1"]
    Routes["/api/* routes"]
    TreeMod["walkTree + annotate (cached)"]
    FM["setCompletion (yaml + atomic)"]
    Watch["chokidar → SSE; self-write suppression"]
    Assets["/content-assets/* (guarded)"]
  end
  FS[("content/ — *.md, index.md, images")]
  Tree -- "GET /api/tree" --> Routes
  Reader -- "GET /api/node" --> Routes
  Tree -- "POST /api/node/complete" --> Routes
  Reader -- "img/src" --> Assets
  Routes --> TreeMod --> FS
  Routes --> FM --> FS
  Watch -- watches --> FS
  Watch -- "SSE: tree-changed (external edits only)" --> Browser
```

**Completion propagation:**
```mermaid
flowchart TD
  T["User toggles a leaf"] --> O["Optimistic local update (no layout shift)"]
  O --> P["POST /api/node/complete"]
  P --> W["setCompletion: yaml edit + atomic write (self-write suppressed from SSE)"]
  W --> R["Server returns updated node + affectedAncestors"]
  R --> A["Client applies ancestor progress (or recomputes locally)"]
  A --> Done["UI reflects state; no refetch, no reload"]
  P -. error .-> Rev["Revert optimistic change + non-blocking toast"]
```

---

## 9. Data Schemas

```ts
// shared/types.ts (import in both server and web)
export type NodeType = 'branch' | 'leaf';
export type BranchStatus = 'empty' | 'none' | 'partial' | 'complete';

export interface TreeNode {
  id: string;                 // stable id (frontmatter id or POSIX relative path)
  path: string;               // POSIX relative path from content root ('' for root)
  title: string;
  type: NodeType;
  order: number | null;

  // leaf-only
  completed?: boolean;
  completedAt?: string | null;
  parseError?: boolean;       // frontmatter failed to parse; node still usable

  // branch-only (DERIVED — never persisted)
  children?: TreeNode[];
  overviewPath?: string | null;
  totalLeaves?: number;
  completedLeaves?: number;
  progress?: number | null;   // completedLeaves/totalLeaves, null when totalLeaves === 0
  status?: BranchStatus;
}

export interface NodeContent {
  path: string;
  title: string;
  frontmatter: Record<string, unknown>;  // {} when parseError is true
  markdown: string;           // raw body (no frontmatter); the full raw file when frontmatter is unparseable
  parseError?: boolean;       // frontmatter failed to parse; content still served so the pane never breaks
}

export interface CompleteRequest { path: string; completed: boolean; }
export interface CompleteResponse {
  node: Pick<TreeNode,'path'|'completed'|'completedAt'>;
  affectedAncestors: Array<Pick<TreeNode,'path'|'status'|'progress'|'completedLeaves'|'totalLeaves'>>;
}
export interface ApiError { error: { code: string; message: string; detail?: unknown } }
export type SseEvent = { type: 'tree-changed' } | { type: 'node-changed'; path: string };
```

---

## 10. Completion Model & Propagation Rules (normative)

1. Only **leaves** are directly checkable. Truth = leaf `completed` frontmatter.
2. For a branch: `totalLeaves` / `completedLeaves` = sums over all leaf descendants; `progress = total > 0 ? done/total : null`.
3. Branch is `complete` iff `total > 0 && done === total`. `status` ∈ {`empty` (total 0), `none` (done 0), `partial`, `complete`}.
4. An `empty` branch is excluded from any ancestor's counts (cannot falsely complete a parent).
5. Propagation is implicit because branch state is recomputed from leaves on every read.

**Edge cases (all handled by deriving):** adding a leaf to a complete branch reopens it; moving/renaming a leaf keeps its completion (it lives in the file); deleting a leaf drops its progress; empty branches stay neutral.

---

## 11. Architecture & Data Flow

- **Tree cache:** `tree.ts` builds the annotated tree once and caches it in memory keyed by content root. `watch.ts` invalidates the cache on external file changes. `GET /api/tree` returns the cached tree.
- **Reading:** `GET /api/node?path=` returns `NodeContent` (raw Markdown + parsed frontmatter). Client renders.
- **Completion:** `POST /api/node/complete` calls `setCompletion`, then **mutates the cached tree in place**: it looks up the toggled leaf in the cached tree, and **only if its cached `completed` actually differs from the request** does it update `completed`/`completedAt`, compute `delta = next ? +1 : -1`, and call `reannotateAncestors(chain, delta)` (§12.4) on that leaf's ancestor chain — an O(depth) update, not the whole-subtree-recursive `annotate`. (If the cached value already matches the request, `delta = 0`, totals are unchanged, and ancestors are returned as-is — the write is idempotent.) It returns those ancestor nodes as `affectedAncestors` and marks the write as a self-write so the watcher does **not** invalidate the cache or emit `tree-changed`.

  > **Why the in-place update is required (do not skip).** Self-writes are suppressed from the watcher, so they do **not** trigger `invalidateCache()`. If the route recomputed ancestors without writing the new leaf value back into the cache, two things break: (a) the cached tree stays stale, so a later `GET /api/tree` (e.g. the §19.4 `page.reload()` persistence check, a second tab, or an `EventSource` reconnect refetch) returns the leaf as **un-checked** until some *unrelated* external edit happens to rebuild the cache; and (b) `affectedAncestors` for the *next* check-off would be derived from the stale cache and be wrong, and `applyAncestors` would then overwrite the client's correct optimistic state with bad numbers. The cache is authoritative; every self-write must keep it consistent. Equivalently, an implementer may make `GET /api/tree` always rebuild from disk — but then §11's "returns the cached tree" no longer holds and startup/refetch cost rises; the in-place update is preferred.
- **Live external edits:** chokidar (with `awaitWriteFinish`) detects edits the user makes in their editor, invalidates the cache, and broadcasts `tree-changed`. Client refetches `/api/tree` and reconciles **without** losing expansion/selection/scroll (Section 14.4).
- **Assets:** relative non-`.md` files (images, etc.) are served by `/content-assets/*` (path-guarded, read-only). Client rewrites relative URLs in Markdown to this base.

---

## 12. Core Algorithms (reference implementations)

### 12.1 Path-traversal guard — `server/paths.ts`
```ts
import path from 'node:path';
import { HttpError } from './errors';

export function resolveInside(root: string, rel: string): string {
  const abs = path.resolve(root, rel);
  const rootSep = root.endsWith(path.sep) ? root : root + path.sep;
  if (abs !== root && !abs.startsWith(rootSep)) {
    throw new HttpError(400, 'PATH_OUTSIDE_ROOT', 'Resolved path escapes the content root');
  }
  return abs;
}
```

### 12.2 Tree walk + leaf read — `server/tree.ts`
```ts
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';
import type { TreeNode } from '../shared/types';

const humanize = (file: string) =>
  file.replace(/\.md$/i, '').replace(/^\d+[-_ ]+/, '').replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase()).trim();

function firstH1(body: string): string | null {
  // Strip fenced code blocks first, so a comment like `# build step` inside ```bash
  // is not mistaken for the document's H1 title.
  const noFences = body.replace(/^```[\s\S]*?^```/gm, '');
  const m = noFences.match(/^\s*#\s+(.+?)\s*$/m);
  return m ? m[1] : null;
}

export async function readLeaf(abs: string, rel: string): Promise<TreeNode> {
  const raw = await readFile(abs, 'utf8');
  let data: any = {}, body = raw, parseError = false;
  try { const p = matter(raw); data = p.data ?? {}; body = p.content; }
  catch { parseError = true; }
  const title = (typeof data.title === 'string' && data.title) || firstH1(body) || humanize(path.basename(rel));
  return {
    id: typeof data.id === 'string' ? data.id : rel,
    path: rel, type: 'leaf', title,
    order: typeof data.order === 'number' ? data.order : null,
    completed: data.completed === true,
    completedAt: typeof data.completed_at === 'string' ? data.completed_at : null,
    parseError,
  };
}

function sortNodes(nodes: TreeNode[]): TreeNode[] {
  const prefix = (p: string) => { const m = path.basename(p).match(/^(\d+)/); return m ? parseInt(m[1],10) : null; };
  return nodes.sort((a, b) => {
    if (a.order != null || b.order != null) {
      if (a.order == null) return 1; if (b.order == null) return -1;
      if (a.order !== b.order) return a.order - b.order;
    }
    const pa = prefix(a.path), pb = prefix(b.path);
    if (pa != null && pb != null && pa !== pb) return pa - pb;
    return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
  });
}

async function resolveBranchTitle(node: TreeNode, absDir: string): Promise<string> {
  // overview frontmatter.title → overview first H1 → humanized folder name
  if (node.overviewPath) {
    const overviewAbs = path.join(absDir, path.basename(node.overviewPath));
    try {
      const raw = await readFile(overviewAbs, 'utf8');
      const { data, content } = matter(raw);
      if (typeof data?.title === 'string' && data.title) return data.title;
      const h1 = firstH1(content);
      if (h1) return h1;
    } catch { /* fall through to folder name */ }
  }
  const base = path.basename(absDir);
  return base ? humanize(base) : 'Home'; // root content dir → friendly label, not "Content"
}

export async function walkTree(absDir: string, rel: string, cfg: Config): Promise<TreeNode> {
  const entries = await readdir(absDir, { withFileTypes: true });
  const node: TreeNode = { id: rel || '.', path: rel, type: 'branch', title: '', order: null, children: [], overviewPath: null };
  const childPromises: Promise<TreeNode>[] = [];
  let overviewRank = Infinity; // lower index in cfg.indexFiles wins — deterministic if several index files exist
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const childAbs = path.join(absDir, e.name);
    const childRel = rel ? path.posix.join(rel, e.name) : e.name;
    if (e.isDirectory()) { childPromises.push(walkTree(childAbs, childRel, cfg)); continue; }
    if (!e.isFile() || !e.name.toLowerCase().endsWith('.md')) continue;
    // Index detection is case-insensitive (consistent with the `.md` check above) so a
    // `README.MD` on a case-insensitive FS is treated as overview, not a checkable leaf.
    const idx = cfg.indexFiles.findIndex(f => f.toLowerCase() === e.name.toLowerCase());
    if (idx !== -1 && !cfg.indexIsCheckable) {
      if (idx < overviewRank) { overviewRank = idx; node.overviewPath = childRel; } // overview, not a leaf
    } else {
      childPromises.push(readLeaf(childAbs, childRel)); // siblings + subtrees read in parallel
    }
  }
  node.children = sortNodes(await Promise.all(childPromises)); // parallel reads; sortNodes restores deterministic order
  node.title = await resolveBranchTitle(node, absDir);         // overview title → overview H1 → humanized folder
  return node;
}
```

### 12.3 Non-destructive completion write — `server/frontmatter.ts`
```ts
import { readFile } from 'node:fs/promises';
import { parseDocument } from 'yaml';
import writeFileAtomic from 'write-file-atomic';
import { markSelfWrite } from './watch';
import { HttpError } from './errors';

// group1 = frontmatter text; group2 = rest (leading EOL + body), '' if none
const FM_RE = /^---\r?\n([\s\S]*?)\r?\n---((?:\r?\n[\s\S]*)|)$/;

export async function setCompletion(absFile: string, completed: boolean): Promise<void> {
  const raw = await readFile(absFile, 'utf8');
  const nowIso = new Date().toISOString();
  const m = raw.match(FM_RE);

  let out: string;
  if (!m) {
    // Guard: the read path (gray-matter) recognizes some frontmatter shapes that FM_RE does not
    // (empty `---\n---`, a closing fence with trailing whitespace, `...` end-markers, leading BOM).
    // If the file *looks* like it already has frontmatter, do NOT prepend — that would create a
    // second block and corrupt the file. Refuse loudly so the caller surfaces an error instead.
    if (/^\uFEFF?\s*---\r?\n/.test(raw)) {
      throw new HttpError(422, 'FRONTMATTER_UNPARSEABLE',
        'File appears to have frontmatter the write path cannot safely edit; refusing to prepend.');
    }
    // No frontmatter: prepend a minimal block; body kept byte-for-byte.
    const fm = completed ? `completed: true\ncompleted_at: ${nowIso}\n` : `completed: false\n`;
    out = `---\n${fm}---\n${raw}`;
  } else {
    const [, fmText, rest] = m;
    const doc = parseDocument(fmText);                  // preserves comments + key order
    const wasCompleted = doc.get('completed') === true;
    doc.set('completed', completed);
    if (completed) {
      if (!wasCompleted && !doc.has('completed_at')) doc.set('completed_at', nowIso); // only on false→true
    } else {
      doc.delete('completed_at');
    }
    const newFm = doc.toString().replace(/\n$/, '');     // normalize single trailing newline
    out = `---\n${newFm}\n---${rest}`;                    // body (`rest`) spliced verbatim
  }

  markSelfWrite(absFile);                                 // suppress watcher echo (decision 3.8)
  await writeFileAtomic(absFile, out);                    // temp → fsync → rename
}
```
Notes: this is idempotent for normal inputs (re-completing an already-complete leaf leaves `completed_at` untouched). The "byte-identical re-completion" property (§19.1) holds when the file's frontmatter is already in `eemeli/yaml`'s canonical serialization (true for the test fixtures); arbitrary author formatting may be normalized on first write, after which it is stable. Assumes UTF-8 without BOM (typical for authored Markdown); if a BOM may appear, detect and preserve it before matching. **Read/write parser agreement is a hard requirement:** the tree-building read path (`gray-matter`) and this write path must agree on what counts as frontmatter. The guard above prevents the most dangerous divergence (prepending a duplicate block); §19.1 must additionally include fixtures for empty frontmatter (`---\n---\n`) and a closing fence with trailing whitespace to lock this down.

### 12.4 Progress derivation — `server/progress.ts` (pure, heavily unit-tested)
```ts
import type { TreeNode } from '../shared/types';

export function annotate(node: TreeNode): TreeNode {
  if (node.type === 'leaf') {
    node.totalLeaves = 1;
    node.completedLeaves = node.completed ? 1 : 0;
    return node;
  }
  let total = 0, done = 0;
  for (const c of node.children ?? []) { annotate(c); total += c.totalLeaves ?? 0; done += c.completedLeaves ?? 0; }
  node.totalLeaves = total;
  node.completedLeaves = done;
  node.progress = total > 0 ? done / total : null;
  node.status = total === 0 ? 'empty' : done === 0 ? 'none' : done === total ? 'complete' : 'partial';
  return node;
}

// Incremental ancestor update for the check-off path (§11). Only one leaf's `completed`
// changed, so totals are unchanged and each ancestor's completedLeaves shifts by `delta`.
// O(depth) — avoids re-walking whole subtrees via `annotate` per ancestor. Pass `delta = 0`
// for a no-op toggle (already in the requested state) to recompute nothing.
export function reannotateAncestors(ancestors: TreeNode[], delta: number): TreeNode[] {
  if (delta === 0) return ancestors;
  for (const b of ancestors) {
    const total = b.totalLeaves ?? 0;
    b.completedLeaves = (b.completedLeaves ?? 0) + delta;
    b.progress = total > 0 ? b.completedLeaves / total : null;
    b.status = total === 0 ? 'empty'
      : b.completedLeaves === 0 ? 'none'
      : b.completedLeaves === total ? 'complete' : 'partial';
  }
  return ancestors;
}
```

### 12.5 Watcher → SSE with self-write suppression — `server/watch.ts`
```ts
import chokidar from 'chokidar';
import path from 'node:path';
import type { SseEvent } from '../shared/types';

const clients = new Set<(e: SseEvent) => void>();
const recentSelfWrites = new Map<string, number>(); // abs → expiry ms

export function addClient(send: (e: SseEvent) => void) { clients.add(send); return () => clients.delete(send); }
export function broadcast(e: SseEvent) { for (const s of clients) s(e); }
export function markSelfWrite(abs: string) { recentSelfWrites.set(path.resolve(abs), Date.now() + 750); }
function isSelfWrite(abs: string) {
  const exp = recentSelfWrites.get(abs);
  if (exp && exp > Date.now()) return true;
  if (exp) recentSelfWrites.delete(abs);
  return false;
}

export function startWatcher(contentRoot: string, invalidateCache: () => void) {
  chokidar.watch(contentRoot, {
    ignoreInitial: true,
    // Ignore dotfiles AND write-file-atomic temp files (e.g. `01-linear.md.4f3a2b1c`),
    // which otherwise fire add/unlink events that are NOT in recentSelfWrites and would
    // leak a spurious tree-changed, defeating the friction-free guarantee.
    ignored: /(^|[/\\])\.|\.md\.[0-9a-z]+$/i,
    awaitWriteFinish: { stabilityThreshold: 200, pollInterval: 50 },
  }).on('all', (_event, p) => {
    const abs = path.resolve(p);
    if (isSelfWrite(abs)) return;                     // our own completion writes do not refetch
    // Only .md files affect the tree (title/order/completion/structure). Asset changes are
    // ignored here; the rename target of an atomic write IS a `.md` path and is suppressed above.
    if (!p.toLowerCase().endsWith('.md')) return;
    invalidateCache();
    broadcast({ type: 'tree-changed' });
    // Also notify clients so a reader currently showing this file can refetch its body
    // (the tree refetch alone does not re-pull node content). Path is POSIX-relative to root.
    const rel = path.relative(contentRoot, abs).split(path.sep).join('/');
    broadcast({ type: 'node-changed', path: rel });
  });
}
```

---

## 13. API Contract

| Method | Path | Body | 200 response |
|---|---|---|---|
| GET | `/api/tree` | — | annotated `TreeNode` (root) |
| GET | `/api/node?path=<rel>` | — | `NodeContent` |
| POST | `/api/node/complete` | `CompleteRequest` | `CompleteResponse` |
| GET | `/api/health` | — | `{ ok: true }` (liveness; used by M0 DoD) |
| GET | `/api/events` | — | SSE stream of `SseEvent` |
| GET | `/content-assets/<rel>` | — | binary asset (non-`.md`, non-dotfile only) |

**Rules:**
- Every `path`/`<rel>` is validated with `resolveInside` before any fs access; failure → `400 PATH_OUTSIDE_ROOT`.
- `GET /api/node` on a non-existent file → `404 NODE_NOT_FOUND`. `path` may target **any** readable `.md` file inside the root — a leaf **or** a branch's overview (`index.md`/`README.md`). Index files are excluded only from *leaf counting* (decision 3.2); they remain readable, which is how the reading pane shows a branch's overview (§14.5).
- `/content-assets` refuses `.md` (`403`), anything outside root (`400`), and any path with a dotfile/dot-dir in **any** segment (`403`) — not just the basename, so `assets/.git/config` and `sub/.env` are both rejected. (The tree ignores dotfiles; the asset route must too, or a `content/.env` could be read directly even though it's invisible in the tree.)
- Errors use `ApiError`. Malformed frontmatter does **not** error — the node returns with `parseError: true`, `frontmatter: {}`, and the raw file as `markdown` so the reader still renders.

**Example — completion:**
```http
POST /api/node/complete
Content-Type: application/json

{ "path": "algebra/equations/01-linear.md", "completed": true }
```
```json
{
  "node": { "path": "algebra/equations/01-linear.md", "completed": true, "completedAt": "2026-06-08T14:23:00Z" },
  "affectedAncestors": [
    { "path": "algebra/equations", "status": "partial", "progress": 0.5, "completedLeaves": 1, "totalLeaves": 2 },
    { "path": "algebra",          "status": "partial", "progress": 0.333, "completedLeaves": 1, "totalLeaves": 3 },
    { "path": "",                 "status": "partial", "progress": 0.25,  "completedLeaves": 1, "totalLeaves": 4 }
  ]
}
```
> `progress` is the raw ratio `completedLeaves / totalLeaves`; `0.333` above is the rounded *display* of `0.3333…`. The API does not round — format for presentation on the client.

**SSE endpoint (Express):**
```ts
app.get('/api/events', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',                 // disable proxy buffering (nginx etc.)
  });
  res.write('\n');
  const send = (e) => res.write(`data: ${JSON.stringify(e)}\n\n`);
  const remove = addClient(send);
  const ping = setInterval(() => res.write(': keep-alive\n\n'), 25_000); // survive idle-connection timeouts
  req.on('close', () => { clearInterval(ping); remove(); });
});
```
> **Do not place compression middleware in front of `/api/events`.** gzip buffers the stream and defeats per-event flushing, so the client never sees updates until the buffer fills. If `compression()` is used app-wide, exclude this route (mount the SSE handler before it, or use a `filter` that skips `text/event-stream`). The `X-Accel-Buffering: no` header and the periodic comment ping above keep the stream live through reverse proxies and idle timeouts; the client's `EventSource` still auto-reconnects if it drops (§18).

---

## 14. Frontend Architecture

### 14.1 Layout (`App.tsx`)
Two panes: left `TreeSidebar`, right `ReadingPane`, plus a slim global progress badge (root `progress`). Responsive: sidebar collapses to a drawer on narrow viewports. Reading pane scroll container has a stable id (`#reader`) for tests.

### 14.2 Tree (`TreeSidebar`, `TreeRow`)
- Render as an ARIA `tree` of `treeitem`s with `aria-level`, `aria-expanded` (branches), `aria-selected`. Keyboard focus uses the standard **roving-tabindex** tree pattern: exactly one row is in the tab order at a time; arrows move focus between rows.
- **Branch row:** chevron + title + `ProgressBadge` (status/ratio, rendered *after* the title so a badge width change never shifts the title — criterion 4). Clicking the chevron toggles expansion; clicking the title (or `Enter` on the row) **selects the branch and loads its `overviewPath` into the reading pane** via `GET /api/node?path=<overviewPath>` (§14.5). A branch with no overview only toggles expansion, and if selected shows a neutral "no overview for this section" placeholder.
- **Leaf row:** a checkbox (`role="checkbox"`, `aria-checked`, accessible name = title) + title. The checkbox is `tabindex={-1}` so it is **not** a second tab stop competing with the tree's single roving tab stop; focus stays on the treeitem and `Space` on the focused row toggles completion (§14.6). This preserves full keyboard operability and keeps background SSE re-renders from stealing focus (criterion 7), while keeping the `role="checkbox"` that the §19.4 locator relies on.
- Expansion is client state (`expandedIds: Set<string>`), never derived from server data — so server refreshes never collapse the tree. `selectedPath` (the path of the file currently in the reading pane — a leaf path **or** an `overviewPath`) is likewise client state.

### 14.3 Optimistic completion (the critical path)
```ts
async function toggleLeaf(node: TreeNode, next: boolean) {
  const prev = node.completed;
  applyLocal(node.path, next);                 // 1. instant UI update + local ancestor recompute
  try {
    const res = await api.complete(node.path, next);   // 2. persist
    applyAncestors(res.affectedAncestors);              // 3. reconcile with server truth
  } catch (e) {
    applyLocal(node.path, prev);               // 4. revert
    // Distinguish a permanent failure (422 FRONTMATTER_UNPARSEABLE — retrying never helps)
    // from a transient write error. Toasts are non-blocking AND rendered out of document
    // flow (position: fixed/absolute) so they never shift layout or scroll (criteria 3-4).
    const permanent = e?.code === 'FRONTMATTER_UNPARSEABLE';
    toast(permanent ? "This file's frontmatter can't be edited safely — fix it on disk"
                    : 'Could not save — retry', { blocking: false });
  }
}
```
No refetch of the whole tree; no navigation; no dialog.

### 14.4 SSE reconciliation that preserves UI state
On `tree-changed`: refetch `/api/tree`, then `setTree(newTree)`. Because `expandedIds` and `selectedId` are independent client state and rows are keyed by `node.id`, React reuses DOM nodes and **scroll/expansion/selection persist**. If the selected node disappeared, keep the last content visible and show a subtle "removed on disk" note. Never reset scroll.

On `node-changed` (`{ path }`): if `path === selectedPath`, refetch `GET /api/node?path=…` and replace the reading-pane content **in place** — do not touch scroll, expansion, or selection. **If that refetch returns `404`** (the open file was deleted — a delete also emits `node-changed`), treat it exactly like a deletion seen via `tree-changed`: keep the last-rendered content, show the subtle "removed on disk" note, and never clear the pane or move scroll. If it isn't the open node, ignore it (the accompanying `tree-changed` already refreshed titles/progress). This is what makes "reflect external edits live" cover the *body* of the file the learner is reading, not just its tree metadata. The refresh must satisfy the same interruption-free criteria (§15) as a check-off.

### 14.5 Reading pane (`ReadingPane`)
- The pane renders whatever is selected: a **leaf** body, or a **branch overview** (`overviewPath`) when a branch is selected (§14.2). Both are fetched the same way (`GET /api/node?path=…`) and rendered identically; only leaves get the completion affordance below.
- Render `markdown` via `react-markdown` + `remark-gfm`, with `rehype-sanitize` **then** `rehype-highlight` (order per §4).
- Rewrite relative non-`.md` URLs (e.g. `![](img.png)`) to `/content-assets/<dir>/<src>` using the rendered file's directory. Leave absolute URLs (`http(s):`, root-relative `/…`, `data:`) and bare anchors (`#…`) untouched.
- Intercept relative `.md` links: resolve the target against the current file's directory and select the matching node in-app instead of navigating away. A link to a leaf selects/opens that leaf; a link to a branch's `index.md`/`README.md` selects that branch and shows its overview.
- Provide a "Mark complete" toggle at the end of **leaf** content (same `toggleLeaf` path), so the learner checks off where they finish reading. Branch overviews show no completion control (only leaves are checkable, decision 3.3).

### 14.6 Keyboard
`↑/↓` move rows; `→/←` expand/collapse a branch; `Enter` opens the focused row in the reading pane (a leaf's body, or a branch's overview per §14.2/§14.5); `Space` toggles leaf completion (no-op on a branch); `/` focuses search (future-flagged, key reserved). Focus is never stolen by background SSE updates.

---

## 15. Interruption-Free Acceptance Criteria (testable)

A check-off (and any SSE-driven refresh) must satisfy **all** of the following; each maps to a Playwright assertion in Section 19:

1. No full/partial page reload (no navigation event).
2. No modal/dialog/popup (`getByRole('dialog')` count === 0).
3. No scroll change: `window.scrollY` and `#reader.scrollTop` unchanged before/after.
4. No layout shift: the `boundingClientRect` of a stable reference element is unchanged.
5. Expansion state preserved: branches expanded before remain expanded after.
6. Selection + reading-pane content preserved.
7. Full keyboard operability; focus not stolen.

---

## 16. Security
- Bind to `127.0.0.1` by default (`config.host`); never `0.0.0.0` without explicit opt-in.
- All path params validated with `resolveInside` (Section 12.1); `/content-assets` additionally refuses `.md`.
- Sanitize rendered Markdown with `rehype-sanitize` (defense even for self-authored content).

---

## 17. Performance
- Build + `annotate` the tree once; cache in memory. The reference watcher (§12.5) does a **full** invalidate-and-rebuild on the next `GET /api/tree` after any external `.md` change — simple and correct for v1 default sizes. ("Incremental invalidation" is a future optimization, not implemented in v1; do not claim it as shipped.)
- Building the tree reads every leaf's bytes (frontmatter for metadata, body for the first-`H1` title fallback per §7.3) and each branch's overview (for its title). This is bounded by total curriculum size and runs at startup and on each rebuild. The reference `walkTree` (§12.2) reads sibling leaves **and** recursive subdirectory walks in parallel (`Promise.all`), so cold start is gated by directory depth and disk throughput rather than by reading leaves one at a time in series.
- Lazy-load leaf **content** on selection in the client; never preload all bodies into the reading pane.
- On completion, the server updates the cache in place via the O(depth) `reannotateAncestors` (§11/§12.4) — no full re-walk — and the client applies `affectedAncestors` locally rather than refetching the tree.
- If a curriculum exceeds ~1–2k nodes, virtualize the sidebar list (e.g. windowing); not required for v1 default sizes.

---

## 18. Error Handling & Resilience
- **Malformed frontmatter:** node returns `parseError: true` (with `frontmatter: {}`); sidebar shows an inline non-blocking warning icon; the reading pane still renders the raw file; the tree keeps working.
- **Write failure:** revert optimistic UI; non-blocking toast **rendered out of document flow** (so it never shifts layout or scroll — criteria 3-4), with retry copy for transient errors and a distinct "fix on disk" message for a permanent `422 FRONTMATTER_UNPARSEABLE` (§14.3).
- **Lost SSE:** `EventSource` auto-reconnects; provide a manual refresh affordance as fallback.
- **File deleted mid-session:** reconcile on the next `tree-changed`; a `node-changed` refetch that 404s keeps the last content and shows the "removed on disk" note (§14.4); the SPA never crashes.
- **Duplicate author `id`:** if two leaves declare the same `frontmatter.id`, fall back to the POSIX relative path for the colliding nodes so React keys stay unique (§14.4 reconciliation relies on a unique `node.id`); optionally log a one-time console warning.
- **Empty content folder / zero-leaf branch:** `progress` is `null` (0/0 is undefined, not 0%) — display it as "—", never "0%". An empty root shows a friendly placeholder explaining how to add files.

---

## 19. Testing Strategy

Tooling: `vitest` (unit/integration), `supertest` (API), `@playwright/test` (E2E). Fixtures live in `tests/fixtures/` and are copied to a temp dir per test so writes don't mutate the repo.

### 19.1 Unit — non-destructive frontmatter (highest priority)
For each case: run `setCompletion`, then assert exact expectations.

| Case | Input | After `setCompletion(true)` | Assertion |
|---|---|---|---|
| No frontmatter | `# Title\n\nbody\n` | adds `---` block | body bytes after the block === original; block has `completed: true` + timestamp |
| Comments + custom order | `title`, `# note` comment, `tags` keys | toggled | comments retained, key order unchanged, only `completed`/`completed_at` added |
| No trailing newline at EOF | `---\nx: 1\n---\nbody` (no final `\n`) | toggled | body still has no final `\n`; no spurious bytes |
| Toggle to false with timestamp present | `completed: true\ncompleted_at: ...` | `setCompletion(false)` | `completed: false`, `completed_at` removed |
| Idempotency | already `completed: true` | `setCompletion(true)` again | output byte-identical (timestamp unchanged) |
| Empty frontmatter | `---\n---\nbody\n` | `setCompletion(true)` | does **not** prepend a duplicate block; either edits the empty block or throws `FRONTMATTER_UNPARSEABLE` — never produces two `---` blocks |
| Closing fence + trailing space | `---\nx: 1\n--- \nbody\n` | `setCompletion(true)` | same guarantee: no duplicate block; matches the read path's (`gray-matter`) interpretation |

Implement as a round-trip helper: `expect(bodyOf(after)).toBe(bodyOf(before))` and snapshot the frontmatter region.

### 19.2 Unit — tree & progress
- `walkTree` on a fixture folder → deep-equal an expected `TreeNode` JSON (ignoring volatile fields). Verifies index-file exclusion, ordering precedence, title resolution.
- `annotate` cases: empty branch excluded; all-complete → `complete`; mixed → `partial` with correct ratio; nested rollup; leaf-only counts.

### 19.3 Integration — API (supertest)
- `GET /api/tree` shape + derived fields.
- `GET /api/node` returns raw markdown; `..%2F..` path → `400`; missing → `404`.
- `POST /api/node/complete` actually writes the fixture file (assert on disk) and returns correct `affectedAncestors`.
- **Cache freshness (regression for §11):** immediately after `POST /api/node/complete` — with **no** external file edit in between — a fresh `GET /api/tree` reflects the leaf as `completed` and the ancestor `progress`/`status` updated. (Catches the failure mode where self-write suppression leaves the in-memory cache stale.)
- **Self-write does not broadcast:** subscribe to `/api/events`, perform a `POST /api/node/complete`, assert no `tree-changed`/`node-changed` arrives within the self-write window.
- `/content-assets/secret.md` → `403`; `/content-assets/.env` → `403`; outside-root → `400`.

### 19.4 E2E — interruption-free + persistence (Playwright)
```ts
test('check-off is interruption-free and persists', async ({ page }) => {
  await page.goto('/');
  let navigated = false;
  page.on('framenavigated', () => { navigated = true; });                       // criterion 1 guard
  await page.getByRole('treeitem', { name: 'Algebra' }).press('ArrowRight'); // expand
  await page.getByRole('treeitem', { name: 'Equations' }).press('ArrowRight');
  await page.getByRole('treeitem', { name: 'Linear Equations' }).click();      // open + scroll reader

  const ref = page.getByTestId('stable-ref');
  const before = await page.evaluate(() => ({
    y: window.scrollY,
    pane: document.querySelector('#reader')!.scrollTop,
    rect: document.querySelector('[data-testid=stable-ref]')!.getBoundingClientRect().top,
  }));

  await page.getByRole('checkbox', { name: 'Linear Equations' }).check();

  await expect(page.getByRole('checkbox', { name: 'Linear Equations' })).toBeChecked();
  await expect(page.getByRole('dialog')).toHaveCount(0);                        // criterion 2
  await expect(page.getByRole('treeitem', { name: 'Equations', expanded: true })).toHaveCount(1); // criterion 5
  const after = await page.evaluate(() => ({
    y: window.scrollY,
    pane: document.querySelector('#reader')!.scrollTop,
    rect: document.querySelector('[data-testid=stable-ref]')!.getBoundingClientRect().top,
  }));
  expect(after).toEqual(before);                                               // criteria 3 + 4
  expect(navigated).toBe(false);                                               // criterion 1: no reload/navigation

  await page.reload();                                                          // persistence via frontmatter
  await expect(page.getByRole('checkbox', { name: 'Linear Equations' })).toBeChecked();
});

// Criterion 7 (full keyboard operability; focus not stolen) — sibling test:
// drive the same toggle via the keyboard (focus the leaf row, press Space), assert the
// checkbox flips AND document.activeElement is unchanged after a background SSE tree-changed
// is injected. The `.check()` path above is mouse-driven and does not exercise this.
```
Also assert the branch progress badge updated, and (via Node `fs`) that the fixture file now contains `completed: true`.

### 19.5 Coverage gates
CI fails if `frontmatter.ts` and `progress.ts` are below ~95% line coverage (they are the correctness-critical modules) and if any E2E interruption-free assertion fails.

---

## 20. Build & Run

```bash
# install
npm install
npx playwright install --with-deps   # for E2E only

# develop (HMR client + API, Vite proxies /api)
npm run dev          # open http://localhost:5173

# run it (single process serving built client + API)
npm run build
npm start            # open http://localhost:4173

# tests
npm test             # unit + integration
npm run test:e2e     # Playwright
```
Recommend keeping `content/` under git so every check-off is a reviewable, revertible diff.

---

## 21. Step-by-Step Implementation Plan

Each milestone has a Definition of Done (DoD). Build in order.

**M0 — Scaffold.** Vite React-TS app under `web/`, Express under `server/`, shared types, scripts, configs, fixtures.
*DoD:* `npm run dev` serves a blank app; `/api/health` returns 200; `npm test` runs (0 tests OK).

**M1 — Read-only tree + reading pane.** Implement `config`, `paths`, `tree`, `progress`, `GET /api/tree`, `GET /api/node`, `/content-assets`; `TreeSidebar` (expand/collapse, ARIA) + `ReadingPane` (react-markdown, asset/link rewriting). No completion yet.
*DoD:* fixture folder renders as a correct tree; selecting a leaf shows rendered content with working images; unit tests for `walkTree`/`annotate` and API integration tests pass.

**M2 — Completion read + write.** Reflect `completed` in checkboxes; implement `frontmatter.setCompletion` (yaml + `write-file-atomic`) and `POST /api/node/complete` returning `affectedAncestors`; wire optimistic `toggleLeaf`.
*DoD:* checking a leaf writes the file non-destructively (frontmatter round-trip tests pass), ancestors update, reload persists state, error path reverts.

**M3 — Derived progress UI.** `ProgressBadge` for branch status/ratio; global progress; "Mark complete" affordance in the reading pane.
*DoD:* branch badges and global % are correct for all `annotate` cases; adding a leaf to a complete branch (edit a fixture) reopens it.

**M4 — Live external edits.** `chokidar` watcher → SSE with self-write suppression; client `EventSource` + reconciliation preserving expansion/selection/scroll.
*DoD:* editing a file in an external editor updates the tree/content without losing the learner's place; check-offs do **not** trigger a tree refetch.

**M5 — Interruption-free polish.** Keyboard nav, full ARIA, empty/error/parseError states, light/dark theming, non-blocking toasts.
*DoD:* the Section 19.4 E2E passes (all seven criteria); accessibility checks (roles, labels, focus order) pass; coverage gates met.

---

## 22. Out of Scope / Future
In-app editing; multi-user/auth/cloud sync; spaced repetition/quizzes; analytics; public hosting; optional read-only node-link "map" view (deferred per Section 10 rationale); manual branch "complete all" (decision 3.3); search/jump-to-next-unfinished (key reserved); sidecar progress store (only if progress should ever live outside files).

---

## 23. Glossary
- **Branch:** a folder; completion is derived from its leaf descendants.
- **Leaf:** a non-index `.md` file; the only directly checkable unit; truth in its frontmatter.
- **Overview:** a branch's `index.md`/`README.md`; readable content, not a leaf (decision 3.2).
- **Self-write:** a file write performed by the app (a check-off); suppressed from the watcher so it never triggers a refetch.
- **Interruption-free:** the seven criteria in Section 15.
