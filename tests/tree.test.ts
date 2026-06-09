import { describe, expect, it } from 'vitest';
import { buildTree } from '../server/tree';
import { fixturePath, makeConfig } from './helpers/fixtures';
import type { TreeNode } from '../shared/types';

const cfg = makeConfig(fixturePath('sample'));

const childByPath = (n: TreeNode, p: string) => n.children!.find((c) => c.path === p)!;

describe('walkTree / buildTree on the sample fixture', () => {
  it('maps the folder to an annotated tree with derived counts', async () => {
    const root = await buildTree(cfg);
    expect(root.type).toBe('branch');
    expect(root.path).toBe('');
    expect(root.overviewPath).toBe('index.md');
    expect(root.title).toBe('Sample Curriculum'); // from overview frontmatter.title
    expect(root.totalLeaves).toBe(4);
    expect(root.completedLeaves).toBe(1); // geometry/angles.md
    expect(root.status).toBe('partial');
  });

  it('orders top-level branches alphabetically by resolved title', async () => {
    const root = await buildTree(cfg);
    expect(root.children!.map((c) => c.title)).toEqual(['Algebra', 'Empty', 'Geometry']);
  });

  it('excludes index.md from leaf counts but exposes it as overviewPath', async () => {
    const root = await buildTree(cfg);
    const algebra = childByPath(root, 'algebra');
    expect(algebra.overviewPath).toBe('algebra/index.md');
    // No child should be the index file.
    expect(algebra.children!.some((c) => c.path === 'algebra/index.md')).toBe(false);
  });

  it('applies ordering precedence: frontmatter.order then numeric prefix', async () => {
    const root = await buildTree(cfg);
    const algebra = childByPath(root, 'algebra');
    // Variables (order 1, a leaf) sorts before Equations (order null, a branch).
    expect(algebra.children!.map((c) => c.path)).toEqual(['algebra/01-variables.md', 'algebra/equations']);
    const equations = childByPath(algebra, 'algebra/equations');
    expect(equations.children!.map((c) => c.path)).toEqual([
      'algebra/equations/01-linear.md',
      'algebra/equations/02-quadratic.md',
    ]);
  });

  it('reflects leaf completion from frontmatter and defaults id to relative path', async () => {
    const root = await buildTree(cfg);
    const geometry = childByPath(root, 'geometry');
    const angles = childByPath(geometry, 'geometry/angles.md');
    expect(angles.type).toBe('leaf');
    expect(angles.completed).toBe(true);
    expect(angles.completedAt).toBe('2026-06-01T10:00:00.000Z');
    expect(angles.id).toBe('geometry/angles.md');
  });

  it('treats a folder with no leaves as an empty branch', async () => {
    const root = await buildTree(cfg);
    const empty = childByPath(root, 'empty');
    expect(empty.status).toBe('empty');
    expect(empty.totalLeaves).toBe(0);
    expect(empty.progress).toBeNull();
  });
});
