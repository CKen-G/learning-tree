import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Config } from '../../server/config';

const here = path.dirname(fileURLToPath(import.meta.url));
export const FIXTURES_DIR = path.resolve(here, '..', 'fixtures');

/** Absolute path to a read-only fixture folder under tests/fixtures. */
export function fixturePath(name: string): string {
  return path.join(FIXTURES_DIR, name);
}

/**
 * Copy a fixture folder to a fresh temp dir so tests that WRITE (setCompletion) never mutate
 * the repo. Returns the temp content root and a cleanup function.
 */
export function copyFixture(name: string): { root: string; cleanup: () => void } {
  const dir = mkdtempSync(path.join(tmpdir(), 'lt-fixture-'));
  cpSync(fixturePath(name), dir, { recursive: true });
  return { root: dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

/** A Config pointing at an arbitrary content root, with spec defaults. */
export function makeConfig(contentRoot: string, overrides: Partial<Config> = {}): Config {
  return {
    contentRoot,
    port: 0,
    host: '127.0.0.1',
    theme: 'system',
    indexFiles: ['index.md', 'README.md'],
    indexIsCheckable: false,
    ...overrides,
  };
}
