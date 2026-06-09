import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setCompletion } from '../server/frontmatter';
import { HttpError } from '../server/errors';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** Write exact bytes to a temp .md file and return its absolute path. */
function tmpFile(bytes: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'lt-fm-'));
  dirs.push(dir);
  const file = path.join(dir, 'leaf.md');
  writeFileSync(file, bytes, 'utf8');
  return file;
}

const FM_RE = /^---\r?\n([\s\S]*?)\r?\n---((?:\r?\n[\s\S]*)|)$/;
/** Body bytes after the frontmatter block (one leading EOL stripped), or the whole file if none. */
function bodyOf(s: string): string {
  const m = s.match(FM_RE);
  return m ? m[2]!.replace(/^\r?\n/, '') : s;
}
const read = (f: string) => readFileSync(f, 'utf8');

describe('setCompletion — non-destructive write (§19.1)', () => {
  it('no frontmatter: prepends a block and keeps the body byte-for-byte', async () => {
    const before = '# Title\n\nbody\n';
    const f = tmpFile(before);
    await setCompletion(f, true);
    const after = read(f);
    expect(bodyOf(after)).toBe(before);
    expect(after).toMatch(/^---\ncompleted: true\ncompleted_at: .+\n---\n/);
  });

  it('comments + custom keys: preserves comment and key order, only adds completed/at', async () => {
    const before = ['---', 'title: Note', '# author comment', 'tags:', '  - a', '  - b', 'order: 5', '---', 'Body here.', ''].join('\n');
    const f = tmpFile(before);
    await setCompletion(f, true);
    const after = read(f);
    expect(after).toContain('# author comment');
    expect(bodyOf(after)).toBe('Body here.\n');
    // Original keys keep their order; new keys appended after.
    const iTitle = after.indexOf('title:');
    const iTags = after.indexOf('tags:');
    const iOrder = after.indexOf('order:');
    const iCompleted = after.indexOf('completed:');
    expect(iTitle).toBeLessThan(iTags);
    expect(iTags).toBeLessThan(iOrder);
    expect(iOrder).toBeLessThan(iCompleted);
    expect(after).toMatch(/completed: true/);
    expect(after).toMatch(/completed_at: .+/);
  });

  it('no trailing newline at EOF: stays without a final newline', async () => {
    const before = '---\nx: 1\n---\nbody';
    const f = tmpFile(before);
    await setCompletion(f, true);
    const after = read(f);
    expect(after.endsWith('\n')).toBe(false);
    expect(bodyOf(after)).toBe('body');
    expect(after).toContain('x: 1');
  });

  it('toggle to false removes completed_at', async () => {
    const before = '---\ncompleted: true\ncompleted_at: 2026-06-01T10:00:00.000Z\n---\nbody\n';
    const f = tmpFile(before);
    const res = await setCompletion(f, false);
    const after = read(f);
    expect(res.completed).toBe(false);
    expect(res.completedAt).toBeNull();
    expect(after).toContain('completed: false');
    expect(after).not.toContain('completed_at');
  });

  it('idempotent re-completion is byte-identical (timestamp unchanged)', async () => {
    const f = tmpFile('# t\n\nbody\n');
    await setCompletion(f, true);
    const first = read(f);
    await setCompletion(f, true);
    const second = read(f);
    expect(second).toBe(first);
  });

  it('empty frontmatter (---\\n---): refuses rather than prepend a duplicate block', async () => {
    const f = tmpFile('---\n---\nbody\n');
    await expect(setCompletion(f, true)).rejects.toMatchObject({
      code: 'FRONTMATTER_UNPARSEABLE',
    });
    // File untouched — still exactly one frontmatter block.
    expect((read(f).match(/^---$/gm) ?? []).length).toBe(2);
  });

  it('closing fence with trailing space: refuses (no duplicate block)', async () => {
    const before = '---\nx: 1\n--- \nbody\n';
    const f = tmpFile(before);
    await expect(setCompletion(f, true)).rejects.toBeInstanceOf(HttpError);
    expect(read(f)).toBe(before); // unchanged
  });

  it('returns the written completed_at on false→true', async () => {
    const f = tmpFile('---\ntitle: X\n---\nbody\n');
    const res = await setCompletion(f, true);
    expect(res.completed).toBe(true);
    expect(typeof res.completedAt).toBe('string');
    expect(read(f)).toContain(`completed_at: ${res.completedAt}`);
  });
});
