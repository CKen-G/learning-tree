import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { resolveInside } from '../server/paths';
import { HttpError } from '../server/errors';

const root = path.resolve('/srv/content');

describe('resolveInside', () => {
  it('resolves a normal relative path inside the root', () => {
    expect(resolveInside(root, 'algebra/01-linear.md')).toBe(
      path.join(root, 'algebra/01-linear.md'),
    );
  });

  it('allows the root itself', () => {
    expect(resolveInside(root, '')).toBe(root);
  });

  it('throws 400 PATH_OUTSIDE_ROOT on traversal', () => {
    expect(() => resolveInside(root, '../../etc/passwd')).toThrowError(HttpError);
    try {
      resolveInside(root, '../secrets.txt');
    } catch (e) {
      expect(e).toBeInstanceOf(HttpError);
      expect((e as HttpError).status).toBe(400);
      expect((e as HttpError).code).toBe('PATH_OUTSIDE_ROOT');
    }
  });

  it('rejects a sibling dir that shares a name prefix with the root', () => {
    expect(() => resolveInside(root, '../content-evil/x')).toThrow();
  });
});
