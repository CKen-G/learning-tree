import { Router } from 'express';
import type { Config } from './config';
import type { CompleteResponse, SseEvent } from '../shared/types';
import { addClient } from './watch';
import {
  findNodeByPath,
  getAncestorChain,
  getTree,
  invalidateCache,
  readNodeContent,
} from './tree';
import { reannotateAncestors } from './progress';
import { setCompletion } from './frontmatter';
import { resolveInside } from './paths';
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

  // Toggle a leaf's completion: write the file, then update the cache IN PLACE (§11) so a
  // subsequent GET /api/tree (reload, second tab, reconnect) reflects it without an external edit.
  router.post('/node/complete', async (req, res, next) => {
    try {
      const body = req.body as Partial<CompleteRequestBody>;
      const relPath = body?.path;
      const completed = body?.completed;
      if (typeof relPath !== 'string' || typeof completed !== 'boolean') {
        throw new HttpError(400, 'BAD_REQUEST', 'Body must be { path: string, completed: boolean }');
      }

      // The path must resolve to a known LEAF. Rebuild the cache once if it's missing (a brand
      // new file may not be cached yet). Never write to a non-leaf (overview/branch/missing).
      let tree = await getTree(cfg);
      let leaf = findNodeByPath(tree, relPath);
      if (!leaf) {
        invalidateCache();
        tree = await getTree(cfg);
        leaf = findNodeByPath(tree, relPath);
      }
      if (!leaf || leaf.type !== 'leaf') {
        throw new HttpError(404, 'NODE_NOT_FOUND', `No checkable leaf at ${relPath}`);
      }

      const absFile = resolveInside(cfg.contentRoot, relPath); // 400 on traversal
      const result = await setCompletion(absFile, completed); // 422 if unsafe frontmatter

      // In-place cache update: only if the cached value actually differs (idempotent otherwise).
      const prevCompleted = leaf.completed === true;
      const delta = result.completed === prevCompleted ? 0 : result.completed ? 1 : -1;
      leaf.completed = result.completed;
      leaf.completedAt = result.completedAt;
      const chain = getAncestorChain(tree, relPath); // deepest-first → root
      reannotateAncestors(chain, delta);

      const response: CompleteResponse = {
        node: { path: relPath, completed: result.completed, completedAt: result.completedAt },
        affectedAncestors: chain.map((b) => ({
          path: b.path,
          status: b.status,
          progress: b.progress,
          completedLeaves: b.completedLeaves,
          totalLeaves: b.totalLeaves,
        })),
      };
      res.json(response);
    } catch (err) {
      next(err);
    }
  });

  // SSE stream of external-edit events (§13). MUST NOT sit behind compression (gzip buffers
  // and defeats per-event flush). `X-Accel-Buffering: no` + a periodic comment ping keep the
  // stream alive through proxies/idle timeouts; the client's EventSource auto-reconnects.
  router.get('/events', (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('\n');
    const send = (e: SseEvent) => res.write(`data: ${JSON.stringify(e)}\n\n`);
    const remove = addClient(send);
    const ping = setInterval(() => res.write(': keep-alive\n\n'), 25_000);
    req.on('close', () => {
      clearInterval(ping);
      remove();
    });
  });

  return router;
}

interface CompleteRequestBody {
  path: string;
  completed: boolean;
}
