import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Express } from 'express';
import { createApp } from '../server/app';
import { invalidateCache } from '../server/tree';
import { copyFixture, makeConfig } from './helpers/fixtures';

const LINEAR = 'algebra/equations/01-linear.md';

let app: Express;
let root: string;
let cleanup: () => void;

beforeEach(() => {
  ({ root, cleanup } = copyFixture('sample'));
  invalidateCache();
  app = createApp({ cfg: makeConfig(root) });
});
afterEach(() => {
  invalidateCache();
  cleanup();
});

const diskOf = (rel: string) => readFileSync(path.join(root, rel), 'utf8');

describe('POST /api/node/complete', () => {
  it('writes the file non-destructively and returns correct affectedAncestors', async () => {
    const res = await request(app).post('/api/node/complete').send({ path: LINEAR, completed: true });
    expect(res.status).toBe(200);
    expect(res.body.node).toMatchObject({ path: LINEAR, completed: true });
    expect(typeof res.body.node.completedAt).toBe('string');

    // ancestors deepest-first → root
    const byPath = Object.fromEntries(
      res.body.affectedAncestors.map((a: { path: string }) => [a.path, a]),
    );
    expect(byPath['algebra/equations']).toMatchObject({ status: 'partial', completedLeaves: 1, totalLeaves: 2 });
    expect(byPath['algebra']).toMatchObject({ status: 'partial', completedLeaves: 1, totalLeaves: 3 });
    expect(byPath['']).toMatchObject({ status: 'partial', completedLeaves: 2, totalLeaves: 4 });
    expect(byPath[''].progress).toBeCloseTo(0.5);

    // persisted on disk, body intact
    const disk = diskOf(LINEAR);
    expect(disk).toContain('completed: true');
    expect(disk).toContain('# Linear Equations');
  });

  it('keeps the cache fresh: GET /api/tree reflects the change with no external edit (§19.3)', async () => {
    await request(app).post('/api/node/complete').send({ path: LINEAR, completed: true });
    const tree = await request(app).get('/api/tree');
    expect(tree.body.completedLeaves).toBe(2); // angles + linear

    const find = (n: any, p: string): any =>
      n.path === p ? n : (n.children ?? []).map((c: any) => find(c, p)).find(Boolean);
    const linear = find(tree.body, LINEAR);
    expect(linear.completed).toBe(true);
    const equations = find(tree.body, 'algebra/equations');
    expect(equations.status).toBe('partial');
  });

  it('is idempotent: re-completing yields delta 0 (counts unchanged)', async () => {
    await request(app).post('/api/node/complete').send({ path: LINEAR, completed: true });
    const again = await request(app).post('/api/node/complete').send({ path: LINEAR, completed: true });
    const root_ = again.body.affectedAncestors.find((a: { path: string }) => a.path === '');
    expect(root_.completedLeaves).toBe(2); // not 3
  });

  it('toggles back to false and reverts counts', async () => {
    await request(app).post('/api/node/complete').send({ path: LINEAR, completed: true });
    const res = await request(app).post('/api/node/complete').send({ path: LINEAR, completed: false });
    expect(res.body.node.completed).toBe(false);
    expect(res.body.node.completedAt).toBeNull();
    const root_ = res.body.affectedAncestors.find((a: { path: string }) => a.path === '');
    expect(root_.completedLeaves).toBe(1);
    expect(diskOf(LINEAR)).toContain('completed: false');
  });

  it('rejects a non-leaf (overview) path with 404', async () => {
    const res = await request(app).post('/api/node/complete').send({ path: 'algebra/index.md', completed: true });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NODE_NOT_FOUND');
  });

  it('rejects a malformed body with 400', async () => {
    const res = await request(app).post('/api/node/complete').send({ path: LINEAR });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });

  it('returns 422 for frontmatter the write path cannot safely edit', async () => {
    // Replace a leaf with empty frontmatter (gray-matter parses it; FM_RE does not).
    writeFileSync(path.join(root, LINEAR), '---\n---\n# Linear\n', 'utf8');
    invalidateCache();
    const res = await request(app).post('/api/node/complete').send({ path: LINEAR, completed: true });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('FRONTMATTER_UNPARSEABLE');
  });
});
