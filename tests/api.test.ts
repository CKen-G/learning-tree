import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../server/app';
import { invalidateCache } from '../server/tree';
import { fixturePath, makeConfig } from './helpers/fixtures';

let app: Express;

beforeAll(() => {
  invalidateCache();
  app = createApp({ cfg: makeConfig(fixturePath('sample')) });
});
afterAll(() => invalidateCache());

describe('GET /api/health', () => {
  it('returns ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });
});

describe('GET /api/tree', () => {
  it('returns the annotated root with derived fields', async () => {
    const res = await request(app).get('/api/tree');
    expect(res.status).toBe(200);
    expect(res.body.type).toBe('branch');
    expect(res.body.totalLeaves).toBe(4);
    expect(res.body.completedLeaves).toBe(1);
    expect(res.body.status).toBe('partial');
  });
});

describe('GET /api/node', () => {
  it('returns raw markdown + parsed frontmatter for a leaf', async () => {
    const res = await request(app).get('/api/node').query({ path: 'algebra/01-variables.md' });
    expect(res.status).toBe(200);
    expect(res.body.markdown).toContain('# Variables');
    expect(res.body.markdown).not.toContain('---\ntitle:'); // frontmatter stripped from body
    expect(res.body.frontmatter.title).toBe('Variables');
    expect(res.body.title).toBe('Variables');
  });

  it('can read a branch overview (index.md)', async () => {
    const res = await request(app).get('/api/node').query({ path: 'algebra/index.md' });
    expect(res.status).toBe(200);
    expect(res.body.markdown).toContain('Algebra overview');
  });

  it('rejects a missing path query with 400', async () => {
    const res = await request(app).get('/api/node');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });

  it('rejects path traversal with 400', async () => {
    const res = await request(app).get('/api/node').query({ path: '../../etc/passwd' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('PATH_OUTSIDE_ROOT');
  });

  it('returns 404 for a non-existent file', async () => {
    const res = await request(app).get('/api/node').query({ path: 'algebra/nope.md' });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NODE_NOT_FOUND');
  });
});

describe('GET /content-assets', () => {
  it('serves a non-.md asset', async () => {
    const res = await request(app).get('/content-assets/algebra/note.txt');
    expect(res.status).toBe(200);
    expect(res.text).toContain('plain asset');
  });

  it('refuses .md files with 403', async () => {
    const res = await request(app).get('/content-assets/geometry/angles.md');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('MD_FORBIDDEN');
  });

  it('refuses a dotfile in any segment with 403', async () => {
    const res = await request(app).get('/content-assets/.env');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('DOTFILE_FORBIDDEN');
    const nested = await request(app).get('/content-assets/sub/.git/config');
    expect(nested.status).toBe(403);
  });

  it('refuses traversal/dotfile paths outside the served set (4xx)', async () => {
    // Express's %2F decoding is environment-dependent, so accept either the traversal (400)
    // or dotfile (403) rejection — both block the read. The precise 400 is locked in
    // paths.test.ts against resolveInside directly.
    const res = await request(app).get('/content-assets/..%2F..%2Fpackage.json');
    expect([400, 403]).toContain(res.status);
    expect(res.status).not.toBe(200);
  });
});
