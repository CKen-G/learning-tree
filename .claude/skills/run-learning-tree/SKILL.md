---
name: run-learning-tree
description: >-
  Build, launch, and drive the Learning Tree app (Vite+React SPA over an Express
  API) on a clean machine. Use when asked to run, start, build, serve, smoke-test,
  screenshot, or verify Learning Tree - or to exercise its API (tree, leaf
  completion, derived progress, SSE) end-to-end. Works headless in a sandbox.
---

# Run Learning Tree

Learning Tree turns a folder of Markdown into a check-off-as-you-learn tree. It's
a **Vite + React SPA** served by an **Express API**. Every meaningful behaviour -
the tree, leaf completion, *derived* branch progress, on-disk persistence, the
path-traversal guard - is observable over HTTP, so you drive it with **`curl`**;
no browser is needed.

**Agent path = the driver script** at
`.claude/skills/run-learning-tree/smoke.sh`. It installs deps and builds the
client if missing, bundles the server, launches it against a throwaway content
copy, and asserts a full user flow. All paths below are relative to the project
root.

## Prerequisites

Node >= 20 and `curl` + `jq`. Nothing else - no browser, no xvfb. Verified on
Node 26.1. The driver runs `npm install` and `npm run build` for you when
`node_modules`/`dist` are missing, so it works straight from a fresh clone.

## Run (agent path) - one command

```bash
bash .claude/skills/run-learning-tree/smoke.sh
```

Expected tail:

```
ok   health: {"ok":true}
ok   before: {"c":0,"t":4}
ok   complete.node: true
ok   derive.algebra: 1
ok   after: {"c":1,"t":4}
ok   spa: <div id="root">
ok   guard.4xx: 400
ok   persisted: 1
----
8 passed, 0 failed. ...
ALL GREEN
```

It exits non-zero on the first failed assertion and dumps the server log. Set
`PORT=NNNN` if 4173 is busy. The script runs against a **copy** of `content/` in
`$TMPDIR`, so completion writes never dirty the repo, and cleans up on exit.

What it proves: POSTing a leaf complete flips it on disk *and* the derived branch
progress recomputes (`algebra` -> 1/3, root -> 1/4) without storing branch state -
the app's core contract.

## Build (what the driver does, to do by hand)

```bash
npm install        # only needed on a fresh clone
npm run build      # vite build -> dist/web (the prod server serves THIS dir)
```

The prod server normally starts with `npm start`, but that runs via `tsx`, which
**fails in a restricted sandbox** with `EPERM ... .pipe` (tsx opens an IPC pipe
the sandbox forbids). Bundle to plain CJS and run with bare `node` instead:

```bash
npx esbuild server/index.ts --bundle --platform=node --format=cjs \
  --target=node20 --outfile=/tmp/lt-server.cjs
cp -r content /tmp/lt-content
CONTENT_DIR=/tmp/lt-content PORT=4173 HOST=127.0.0.1 NODE_ENV=production \
  node /tmp/lt-server.cjs
# -> Learning Tree server on http://127.0.0.1:4173
```

Then `curl http://127.0.0.1:4173/api/health` etc.

API surface: `GET /api/health`, `GET /api/tree`, `GET /api/node?path=<rel>`,
`POST /api/node/complete {path,completed}`, `GET /api/events` (SSE),
`GET /content-assets/<rel>`, and `/` (SPA).

## Run (human path)

`npm run dev` (Vite 5173 proxying API 5174) or `npm start` (prod, 4173) open the
real app in a browser - **but both use `tsx`/Vite dev servers and hit the same
IPC-pipe `EPERM` under this sandbox.** They're for a normal dev machine, not
headless here. Use the driver instead.

## Test suite

```bash
npx vitest run                 # 50 unit/integration tests (no IPC pipe - these run fine)
npm run test:e2e               # Playwright E2E; needs a browser + working tsx, so it
                               # does NOT run in this sandbox. Run on a normal machine.
```

## Gotchas

- **`tsx` is the headless killer.** Anything launched via `tsx` (`npm start`,
  `npm run dev`, Playwright's webServer) dies with `Error: listen EPERM ...
  /tmp/.../*.pipe`. Always bundle the server with esbuild and run the bundle with
  `node`. Vitest is fine - it doesn't spawn tsx.
- **Bundle self-contained - do NOT pass `--packages=external`.** With `external`,
  Node resolves `express`/`chokidar` from a `node_modules` *next to the bundle*;
  if you put the bundle in `$TMPDIR` it has none and the server crashes at
  `require`. Either bundle fully (the driver does this, ~1.7 MB) or keep the
  bundle inside the project tree.
- **Each shell invocation is its own network namespace.** A server launched in
  one Bash call is unreachable from a *later* one - you'll get
  `curl: (7) Could not connect`. Launch the server and curl it **in the same
  invocation** (the driver does).
- **Completion mutates files.** `POST /api/node/complete` writes `completed:`/
  `completed_at:` into the target `.md`. Always point `CONTENT_DIR` at a copy, or
  you'll dirty the repo.
- **Branch progress is derived, never stored.** Don't look for branch state on
  disk - only leaves carry `completed`. The driver asserts the derivation.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Error: listen EPERM ... .pipe` | You launched via `tsx`. Bundle with esbuild, run with `node`. |
| `Cannot find module 'express'` from the bundle | You passed `--packages=external` and ran the bundle outside the project. Drop `--packages=external`. |
| `curl: (7) Could not connect` | Server is in a different Bash invocation's namespace. Launch + curl in one call. |
| `dist/web not found - run npm run build first` | Prod server needs the built client. `npm run build`. |
| Port 4173 in use | `PORT=4180 bash .claude/skills/run-learning-tree/smoke.sh`. |

## Related

Once it runs, add lessons to the tree with the **`new-concept`** skill
(`/new-concept`) - it creates correctly-formed leaves/branches under `content/`.
