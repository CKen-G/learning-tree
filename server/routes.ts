import { Router } from 'express';
import type { Config } from './config';
import { getTree, readNodeContent } from './tree';
import { HttpError } from './errors';

/**
 * Builds the `/api` router. Dependencies are injected so the app is testable with
 * a fixture content root (supertest) without touching global state.
 *
 * Grows by milestone: M1 tree/node (here), M2 complete, M4 events.
 */
export function createApiRouter(cfg: Config): Router {
  const router = Router();

  // Liveness (M0 DoD + E2E webServer readiness).
  router.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Full annotated tree (cached). §13.
  router.get('/tree', async (_req, res, next) => {
    try {
      res.json(await getTree(cfg));
    } catch (err) {
      next(err);
    }
  });

  // Single node content: a leaf body OR a branch overview (§13/§14.5).
  router.get('/node', async (req, res, next) => {
    try {
      const p = req.query.path;
      if (typeof p !== 'string' || p.length === 0) {
        throw new HttpError(400, 'BAD_REQUEST', 'Query param `path` is required');
      }
      res.json(await readNodeContent(cfg, p));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
