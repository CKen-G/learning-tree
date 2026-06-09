import { describe, expect, it } from 'vitest';
import { annotate, reannotateAncestors } from '../server/progress';
import type { TreeNode } from '../shared/types';

const leaf = (path: string, completed = false): TreeNode => ({
  id: path,
  path,
  title: path,
  type: 'leaf',
  order: null,
  completed,
});

const branch = (path: string, children: TreeNode[]): TreeNode => ({
  id: path || '.',
  path,
  title: path || 'root',
  type: 'branch',
  order: null,
  children,
});

describe('annotate', () => {
  it('counts a leaf as one', () => {
    const n = annotate(leaf('a.md', true));
    expect(n.totalLeaves).toBe(1);
    expect(n.completedLeaves).toBe(1);
  });

  it('marks an empty branch as empty with null progress', () => {
    const b = annotate(branch('empty', []));
    expect(b.status).toBe('empty');
    expect(b.progress).toBeNull();
    expect(b.totalLeaves).toBe(0);
  });

  it('all leaves complete → complete', () => {
    const b = annotate(branch('b', [leaf('b/1.md', true), leaf('b/2.md', true)]));
    expect(b.status).toBe('complete');
    expect(b.progress).toBe(1);
  });

  it('no leaves complete → none', () => {
    const b = annotate(branch('b', [leaf('b/1.md'), leaf('b/2.md')]));
    expect(b.status).toBe('none');
    expect(b.progress).toBe(0);
  });

  it('mixed → partial with correct ratio', () => {
    const b = annotate(branch('b', [leaf('b/1.md', true), leaf('b/2.md'), leaf('b/3.md', true)]));
    expect(b.status).toBe('partial');
    expect(b.completedLeaves).toBe(2);
    expect(b.totalLeaves).toBe(3);
    expect(b.progress).toBeCloseTo(2 / 3);
  });

  it('reopens a complete branch when an uncompleted leaf is added (re-derived)', () => {
    const before = annotate(branch('b', [leaf('b/1.md', true), leaf('b/2.md', true)]));
    expect(before.status).toBe('complete');
    // Same branch, now with a new uncompleted leaf — re-deriving flips it back to partial.
    const after = annotate(branch('b', [leaf('b/1.md', true), leaf('b/2.md', true), leaf('b/3.md')]));
    expect(after.status).toBe('partial');
    expect(after.completedLeaves).toBe(2);
    expect(after.totalLeaves).toBe(3);
  });

  it('rolls up nested branches; empty sub-branch contributes nothing', () => {
    const root = annotate(
      branch('', [
        branch('algebra', [
          leaf('algebra/v.md', true),
          branch('algebra/eq', [leaf('algebra/eq/l.md'), leaf('algebra/eq/q.md')]),
        ]),
        branch('empty', []),
        branch('geometry', [leaf('geometry/a.md', true)]),
      ]),
    );
    expect(root.totalLeaves).toBe(4);
    expect(root.completedLeaves).toBe(2);
    expect(root.status).toBe('partial');
    const empty = root.children!.find((c) => c.path === 'empty')!;
    expect(empty.status).toBe('empty');
  });
});

describe('reannotateAncestors', () => {
  it('applies a +1 delta down the chain (deepest-first) and recomputes status', () => {
    // equations: 1/2, algebra: 1/3, root: 1/4 → after +1 on a quadratic leaf
    const eq = annotate(branch('algebra/eq', [leaf('algebra/eq/l.md', true), leaf('algebra/eq/q.md')]));
    const al = branch('algebra', [leaf('algebra/v.md'), eq]);
    annotate(al);
    const root = branch('', [al, leaf('geometry/a.md')]);
    annotate(root);

    expect(eq.completedLeaves).toBe(1);
    reannotateAncestors([eq, al, root], +1);
    expect(eq.completedLeaves).toBe(2);
    expect(eq.status).toBe('complete');
    expect(al.completedLeaves).toBe(2);
    expect(root.completedLeaves).toBe(2);
    expect(root.totalLeaves).toBe(4);
    expect(root.progress).toBeCloseTo(0.5);
  });

  it('delta 0 is a no-op', () => {
    const b = annotate(branch('b', [leaf('b/1.md', true), leaf('b/2.md')]));
    const before = { ...b };
    reannotateAncestors([b], 0);
    expect(b.completedLeaves).toBe(before.completedLeaves);
    expect(b.status).toBe(before.status);
  });
});
