#\!/usr/bin/env bash
# Learning Tree driver / smoke test.
#
# This app is a Vite+React SPA over an Express API. Its whole behaviour — the
# tree, leaf completion, DERIVED branch progress, on-disk persistence, the
# path-traversal guard, and the served SPA — is observable over HTTP, so the
# harness is curl, no browser required.
#
# Two sandbox-specific moves are baked in:
#   1. `npm start` runs the server via `tsx`, which creates an IPC pipe and dies
#      with `EPERM ... .pipe` under a restricted sandbox. We bundle the server to
#      plain CJS with esbuild and run it with bare `node` instead.
#   2. Completion WRITES to the content files. We run against a throwaway copy
#      (CONTENT_DIR) so the repo is never dirtied.
#
# Exits non-zero on the first failed assertion. Override PORT=... if 4173 is busy.
set -euo pipefail

# Find project root (nearest ancestor with package.json) — works no matter how
# deep this script is nested under .claude/skills/.
DIR="$(cd "$(dirname "$0")" && pwd)"
while [ "$DIR" \!= "/" ] && [ \! -f "$DIR/package.json" ]; do DIR="$(dirname "$DIR")"; done
[ -f "$DIR/package.json" ] || { echo "FATAL: project root not found"; exit 1; }
cd "$DIR"

PORT="${PORT:-4173}"
B="http://127.0.0.1:${PORT}"
WORK="${TMPDIR:-/tmp}/lt-smoke.$$"
LEAF="algebra/01-variables.md"
mkdir -p "$WORK"
cp -r content "$WORK/content"

pass=0; fail=0
check() { # check "label" actual expected
  if [ "$2" = "$3" ]; then echo "ok   $1: $2"; pass=$((pass+1));
  else echo "FAIL $1: got [$2] want [$3]"; fail=$((fail+1)); fi
}

# 1. Fresh-clone friendly: install deps + build client only if missing.
[ -d node_modules ] || npm install
[ -f dist/web/index.html ] || npm run build

# 2. Bundle server to CJS (bypasses tsx IPC pipe).
npx esbuild server/index.ts --bundle --platform=node --format=cjs \
  --target=node20 --outfile="$WORK/server.cjs" >/dev/null 2>&1

# 3. Launch against the throwaway content copy.
CONTENT_DIR="$WORK/content" PORT="$PORT" HOST=127.0.0.1 NODE_ENV=production \
  node "$WORK/server.cjs" > "$WORK/server.log" 2>&1 &
PID=$\!
trap 'kill $PID 2>/dev/null || true; rm -rf "$WORK"' EXIT

# 4. Wait for health.
for _ in $(seq 1 40); do curl -sf "$B/api/health" >/dev/null 2>&1 && break; sleep 0.25; done

# 5. Drive a real user flow and assert.
check "health"       "$(curl -sS "$B/api/health" | jq -c .)" '{"ok":true}'
check "before"       "$(curl -sS "$B/api/tree" | jq -c '{c:.completedLeaves,t:.totalLeaves}')" '{"c":0,"t":4}'
curl -sS -X POST "$B/api/node/complete" -H 'content-type: application/json' \
  -d "{\"path\":\"$LEAF\",\"completed\":true}" > "$WORK/complete.json"
check "complete.node" "$(jq -c '.node.completed' "$WORK/complete.json")" 'true'
check "derive.algebra" "$(jq -c '.affectedAncestors[]|select(.path=="algebra")|.completedLeaves' "$WORK/complete.json")" '1'
check "after"        "$(curl -sS "$B/api/tree" | jq -c '{c:.completedLeaves,t:.totalLeaves}')" '{"c":1,"t":4}'
check "spa"          "$(curl -sS "$B/" | grep -o '<div id="root">')" '<div id="root">'
check "guard.4xx"    "$(curl -sS -o /dev/null -w '%{http_code}' "$B/api/node?path=../package.json")" '400'
check "persisted"    "$(grep -c 'completed: true' "$WORK/content/$LEAF")" '1'

echo "----"
echo "$pass passed, $fail failed.  server.log: $WORK/server.log"
[ "$fail" -eq 0 ] || { echo "=== server.log ==="; cat "$WORK/server.log"; exit 1; }
echo "ALL GREEN"
