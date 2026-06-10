import { afterEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { FSWatcher } from 'chokidar';
import { addClient, markSelfWrite, startWatcher } from '../server/watch';
import type { SseEvent } from '../shared/types';

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

let watcher: FSWatcher | undefined;
let dir: string | undefined;
let removeClient: (() => void) | undefined;

afterEach(async () => {
  removeClient?.();
  await watcher?.close();
  watcher = undefined;
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

describe('startWatcher (self-write suppression)', () => {
  it(
    'suppresses self-writes but broadcasts external .md edits',
    async () => {
      dir = mkdtempSync(path.join(tmpdir(), 'lt-watch-'));
      const fileA = path.join(dir, 'a.md');
      writeFileSync(fileA, 'x\n');

      const events: SseEvent[] = [];
      let invalidated = 0;
      removeClient = addClient((e) => events.push(e));
      watcher = startWatcher(dir, () => {
        invalidated++;
      });
      await new Promise<void>((res) => watcher!.on('ready', () => res()));

      // Self-write: marked before writing → must NOT broadcast.
      markSelfWrite(fileA);
      writeFileSync(fileA, 'y\n');
      await delay(800);
      expect(events.length).toBe(0);
      expect(invalidated).toBe(0);

      // External edit (a brand new file, not self-marked) → broadcasts tree-changed + node-changed.
      const fileB = path.join(dir, 'b.md');
      writeFileSync(fileB, 'z\n');
      await delay(800);
      expect(events.some((e) => e.type === 'tree-changed')).toBe(true);
      expect(events.some((e) => e.type === 'node-changed' && e.path === 'b.md')).toBe(true);
      expect(invalidated).toBeGreaterThan(0);
    },
    10_000,
  );

  it(
    'still fires when the content root is itself a dot-directory (e.g. .e2e-run, ~/.config/...)',
    async () => {
      // Regression: the dotfile ignore matcher must be scoped to segments BELOW the root, not the
      // absolute path — otherwise a hidden content root makes chokidar ignore the whole tree.
      const base = mkdtempSync(path.join(tmpdir(), 'lt-watch-'));
      dir = base; // afterEach cleans the whole base
      const root = path.join(base, '.hidden-root');
      mkdirSync(path.join(root, 'sub'), { recursive: true });

      const events: SseEvent[] = [];
      removeClient = addClient((e) => events.push(e));
      watcher = startWatcher(root, () => {});
      await new Promise<void>((res) => watcher!.on('ready', () => res()));

      writeFileSync(path.join(root, 'sub', 'new.md'), 'hi\n'); // nested under a dot-root
      await delay(800);
      expect(events.some((e) => e.type === 'tree-changed')).toBe(true);
      expect(events.some((e) => e.type === 'node-changed' && e.path === 'sub/new.md')).toBe(true);
    },
    10_000,
  );
});
