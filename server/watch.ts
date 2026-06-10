import chokidar, { type FSWatcher } from 'chokidar';
import path from 'node:path';
import type { SseEvent } from '../shared/types';

const clients = new Set<(e: SseEvent) => void>();
const recentSelfWrites = new Map<string, number>(); // abs → expiry ms

export function addClient(send: (e: SseEvent) => void): () => void {
  clients.add(send);
  return () => clients.delete(send);
}

export function broadcast(e: SseEvent): void {
  for (const s of clients) s(e);
}

/** Mark a path as self-written so the watcher ignores the echo (decision 3.8, §11). */
export function markSelfWrite(abs: string): void {
  recentSelfWrites.set(path.resolve(abs), Date.now() + 750);
}

function isSelfWrite(abs: string): boolean {
  const exp = recentSelfWrites.get(abs);
  if (exp && exp > Date.now()) return true;
  if (exp) recentSelfWrites.delete(abs);
  return false;
}

/**
 * Watch the content root and, on EXTERNAL `.md` changes only, invalidate the cache and
 * broadcast `tree-changed` (+ `node-changed` so an open reader can refetch its body, §12.5).
 * Self-writes (check-offs) and atomic temp files are suppressed so they never cause a refetch.
 */
export function startWatcher(contentRoot: string, invalidateCache: () => void): FSWatcher {
  const root = path.resolve(contentRoot);
  // Ignore dotfiles AND write-file-atomic temp files (e.g. `01-linear.md.4f3a2b1c`), which would
  // otherwise fire add/unlink events that are NOT in recentSelfWrites and leak a spurious
  // tree-changed, defeating the friction-free guarantee. The dotfile check is scoped to segments
  // BELOW the content root: a matcher against the absolute path would treat the whole tree as
  // hidden whenever the content root (or any ancestor) is itself a dot-directory — e.g. an E2E
  // run dir like `.e2e-run`, or a content folder under `~/.config` — silently killing the watcher.
  const ignored = (p: string): boolean => {
    const abs = path.resolve(p);
    if (abs === root) return false; // never ignore the watch root itself
    const rel = path.relative(root, abs);
    const hidden = rel.split(path.sep).some((seg) => seg.startsWith('.'));
    return hidden || /\.md\.[0-9a-z]+$/i.test(path.basename(abs));
  };
  return chokidar
    .watch(root, {
      ignoreInitial: true,
      ignored,
      awaitWriteFinish: { stabilityThreshold: 200, pollInterval: 50 },
    })
    .on('all', (_event, p) => {
      const abs = path.resolve(p);
      if (isSelfWrite(abs)) return; // our own completion writes do not refetch
      if (!p.toLowerCase().endsWith('.md')) return; // only .md affects the tree
      invalidateCache();
      broadcast({ type: 'tree-changed' });
      const rel = path.relative(contentRoot, abs).split(path.sep).join('/');
      broadcast({ type: 'node-changed', path: rel });
    });
}
