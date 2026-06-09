import { Router } from 'express';
import type { Config } from './config';

/**
 * Builds the `/api` router. Dependencies are injected so the app is testable with
 * a fixture content root (supertest) without touching global state.
 *
 * NOTE: This will grow in M1 (tree/node), M2 (complete) and M4 (events). For M0 it
 * carries only the liveness probe used by the M0 DoD and the E2E webServer readiness check.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function createApiRouter(_cfg: Config): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  return router;
}
