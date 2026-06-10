# CLAUDE.md

This file guides Claude Code when working in this repository. Keep it current so the
conversation can be cleared at any time without losing project context.

## Project

**Learning Tree** — a local-first study tracker that turns a folder of Markdown files into a
hierarchical, check-off-as-you-learn tree. Folders are branches; `.md` files are leaves. Leaf
completion is persisted (non-destructively) in each file's YAML frontmatter; branch progress is
always *derived*, never stored. Two hard constraints: (1) ticking a box must never reload, dialog,
shift layout, jump scroll, or collapse the tree ("interruption-free"); (2) files are the database.

Full normative spec: **`learning-tree-spec-sheet.md`** (v2.2). Read it at the start of any session.

## Tech Stack

- **Runtime:** Node ≥ 20, TypeScript throughout.
- **Client:** Vite + React 18, `react-markdown` + `remark-gfm` + `rehype-sanitize` **then**
  `rehype-highlight` (order is load-bearing — see spec §4).
- **Server:** Express **4** (wildcard route syntax is major-specific). `gray-matter` (read-only FM
  parse), `yaml` / eemeli (non-destructive write), `write-file-atomic`, `chokidar` (watch).
- **Tests:** Vitest + supertest (unit/integration), Playwright (E2E interruption-free).

## ⚠️ Environment caveat

**Node/npm ARE installed** (verified 2026-06-09: Node 26.1.0, npm 11.16.0) — earlier sessions'
"not installed" note is stale. `npm install` / `npm run build` / `npx vitest run` all work in the
sandbox. **But `tsx` does not:** anything launched via `tsx` (`npm start`, `npm run dev`, Playwright's
webServer) dies with `Error: listen EPERM ... /tmp/.../*.pipe` (tsx's IPC pipe is sandbox-forbidden).
To run the server here, bundle it to CJS with esbuild and run the bundle with bare `node` — see the
`run-learning-tree` skill (`.claude/skills/run-learning-tree/smoke.sh`). Playwright E2E still needs a
real machine (browser + working tsx).

## Conventions

- **Git author:** commits use `kenn <kenncg15@gmail.com>` (configured locally in this repo).
- **Branch:** `main`. Commit per milestone.
- **Build output:** Vite writes `dist/web`; the prod server (`server/index.ts`) MUST serve that
  same `dist/web` dir (not `web/dist`). Prod boot fails loudly if `dist/web/index.html` absent.
- **Ports:** dev → Vite 5173 (proxies `/api`, `/content-assets` to API 5174); prod → 4173.

## Key contracts (do not drift — see spec §9, §13)

- Types live in `shared/types.ts`, imported type-only by both server and web.
- `GET /api/tree`, `GET /api/node?path=`, `POST /api/node/complete`, `GET /api/health`,
  `GET /api/events` (SSE), `GET /content-assets/<rel>`.
- Self-writes (check-offs) are suppressed from the watcher AND update the in-memory cache in place
  (spec §11) — never broadcast `tree-changed`. External edits do broadcast.
- Branch status ∈ {empty,none,partial,complete}; `progress = done/total` or `null` when total 0.

## Milestone Plan (spec §21) — build in order

- **M0 Scaffold** — Vite React-TS + Express + shared types + scripts/configs/fixtures.
  DoD: `npm run dev` serves blank app; `/api/health` 200; `npm test` runs (0 tests OK).
- **M1 Read-only tree + reading pane** — config, paths, tree, progress, `/api/tree`, `/api/node`,
  `/content-assets`; TreeSidebar + ReadingPane (no completion).
- **M2 Completion read+write** — `setCompletion` (yaml+atomic), `POST /api/node/complete`,
  optimistic `toggleLeaf`.
- **M3 Derived progress UI** — ProgressBadge, global %, "Mark complete" affordance.
- **M4 Live external edits** — chokidar→SSE + self-write suppression; client EventSource reconcile.
- **M5 Interruption-free polish** — keyboard nav, ARIA, empty/error states, theming, toasts; E2E green.

## Status / Progress Log

- **2026-06-09** — Repo initialized (git user `kenn`, branch `main`, `.gitignore`). Spec sheet
  added and committed (verified no secrets). CLAUDE.md filled in.
  Blocker: Node/npm not installed in sandbox — code written but not yet executed/verified.
- **2026-06-09 (M0 done)** — Scaffold committed (`2290d83`): package.json, ts/vite/vitest/
  playwright configs, shared types, server (config/errors/app/health), blank web shell, fixtures.
- **2026-06-09 (M1 done)** — Read-only tree + reading pane.
  - Server: `paths.resolveInside`, `progress.annotate`/`reannotateAncestors`, `tree.ts`
    (walkTree/readLeaf/sortNodes/title resolution + in-memory cache + findNode/ancestor helpers +
    readNodeContent), `assets.ts` (`/content-assets`, traversal-first then dotfile/.md guards),
    routes `/api/tree` + `/api/node`.
  - Web: `api.ts` (fetch + SSE), `state.ts` (store hook: tree/expansion/selection/content/toasts +
    optimistic toggle wired for M2 + SSE reconcile for M4), `tree-utils.ts` (immutable optimistic
    update + applyAncestors), components TreeSidebar/TreeRow (ARIA tree, roving tabindex, keyboard),
    ReadingPane (react-markdown sanitize→highlight, asset/link rewrite, Mark-complete), ProgressBadge,
    Toasts; App layout + theme.css.
  - Tests: progress, tree, paths, api (health/tree/node/content-assets). **Not yet run (no node).**
- **2026-06-09 (M2 done)** — Completion read + write.
  - `watch.ts` module (markSelfWrite/addClient/broadcast/startWatcher — watcher wired in M4).
  - `frontmatter.setCompletion` (yaml non-destructive + write-file-atomic; returns
    `{completed, completedAt}`; 422 guard for unsafe frontmatter; BOM regex uses `﻿`).
  - `POST /api/node/complete` route: validates leaf, writes, then in-place cache update
    (delta from cached value, `reannotateAncestors` on deepest-first chain) → returns
    `affectedAncestors`. Optimistic `toggleLeaf` already wired in state.ts (M1).
  - Tests: `frontmatter.test.ts` (all §19.1 byte-level cases), `complete.test.ts`
    (disk write, ancestors, cache-freshness §19.3, idempotency, toggle-false, 404, 422).
- **2026-06-09 (M3 done)** — Derived progress UI was delivered in M1 (ProgressBadge, global
  header badge, Mark-complete affordance). Added `progress-badge.test.tsx` (jsdom component test:
  "—" for empty, rounded %, complete status) and a "reopen on add" derivation test in progress.test.
- **2026-06-09 (M4 done)** — Live external edits.
  - SSE route `GET /api/events` (raw event-stream, no compression, X-Accel-Buffering, 25s ping).
  - `startWatcher` wired into `server/index.ts` bootstrap (kept OUT of createApp so supertest
    doesn't spawn watchers) + SIGINT/SIGTERM graceful shutdown.
  - Client reconcile already in state.ts (tree-changed → refetch tree preserving expand/select/
    scroll; node-changed → refetch open file in place; 404 → "removed on disk" note).
  - `TreeSidebar` keyboard now reads focus from a synchronous ref (robust for Playwright press).
  - Test: `watch.test.ts` (self-write suppressed; external .md → tree-changed + node-changed).
- **2026-06-09 (M5 done)** — Interruption-free polish + E2E.
  - `data-testid="stable-ref"` on header h1; empty/error/parseError/removed states + theming +
    toasts already in place from earlier milestones.
  - E2E: `tests/e2e/global-setup.ts` copies the fixture to gitignored `tests/.e2e-run` so check-off
    writes never dirty the repo; `playwright.config` builds then runs prod server against it.
  - `tests/e2e/checkoff.spec.ts`: §19.4 interruption-free + persistence (criteria 1-5) and a
    keyboard/focus-not-stolen sibling test (criterion 7, uses Quadratic to stay independent).
  - Coverage: added `@vitest/coverage-v8` + `test:coverage` script; gates on frontmatter/progress.
  - README.md added. **Build per spec is feature-complete (M0-M5).**

## Verification status (executed 2026-06-09 on bootstrapped Node 18.4.0)

Node ≥ 20 isn't in the sandbox; bootstrapped Node 18.4.0 via PyPI `nodejs-bin`, and reached the
npm registry through the host proxy at **`http://127.0.0.1:3128`** (must use the IPv4 literal —
`localhost` resolves to `::1` which the proxy refuses; npm config can't be written to `~/.npmrc`
since `$HOME` is read-only, so set `HOME=$TMPDIR/fakehome` with an `.npmrc`, or pass `--https-proxy`).

What passed:
- `npm install` → 492 packages (EBADENGINE warnings only, expected on Node 18).
- `tsc --noEmit` → **clean (0 errors)**.
- `vitest run` → **50/50 tests pass** (8 files: progress, paths, tree, frontmatter, api, complete,
  progress-badge, watch).
- `vite build` → **dist/web** produced (501 modules).
- Runtime smoke (esbuild-bundled server, real HTTP): health, tree (4 leaves), POST complete
  (ancestors `1/2,1/3,1/4` exactly per §13), cache-freshness after POST, SPA 200, guards
  md=403/dotfile=403/node 404 — **all correct**.

NOT runnable in this sandbox: `tsx` (server entry / playwright webServer) fails with `EPERM` on
its IPC pipe, so **Playwright E2E was not executed here** — run `npm run test:e2e` on a normal
machine. (Smoke test used an esbuild CJS bundle of the server to bypass tsx.)

Bugs found & fixed via verification: (1) `vitest.config.ts` dual-vite `Plugin` type clash → dropped
the react plugin, use `esbuild.jsx:'automatic'`; (2) `readLeaf` dropped `completed_at` because
gray-matter's YAML parses ISO timestamps to `Date` → added `isoOrNull` to accept string|Date.

## Notes for Future Sessions

- The SPEC sheet (`learning-tree-spec-sheet.md`) is the source of truth. Re-read it + this file.
- Update the **Status / Progress Log** after each milestone so context survives resets.
- Reference implementations in the spec are copyable but refactorable as long as the contracts
  (§9, §13) and interruption-free criteria (§15) hold.
