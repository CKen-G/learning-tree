import express, { type Express } from 'express';
import path from 'node:path';
import { existsSync } from 'node:fs';
import type { Config } from './config';
import { createApiRouter } from './routes';
import { createAssetHandler, ASSET_ROUTE } from './assets';
import { errorHandler, HttpError } from './errors';

export interface AppDeps {
  cfg: Config;
}

/**
 * Build the Express app (no listening). Separated from `index.ts` so integration tests
 * (supertest) can exercise routes against a fixture content root without binding a port.
 *
 * In production it also serves the prebuilt SPA from `dist/web` (the same dir Vite writes,
 * per §5.1) with an SPA fallback. The boot-time existence check lives in `index.ts`.
 */
export function createApp({ cfg }: AppDeps): Express {
  const app = express();
  app.use(express.json());

  // IMPORTANT (§13): no compression middleware in front of /api/events — gzip buffers SSE.
  app.use('/api', createApiRouter(cfg));

  // Read-only content assets (images, etc.). Express 4 wildcard splat.
  app.get(ASSET_ROUTE, createAssetHandler(cfg));

  if (process.env.NODE_ENV === 'production') {
    const webDir = path.resolve(process.cwd(), 'dist/web');
    app.use(express.static(webDir));
    // SPA fallback: any non-API, non-asset GET serves index.html. Express 4 wildcard syntax.
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/content-assets')) {
        next(new HttpError(404, 'NOT_FOUND', `No route for ${req.path}`));
        return;
      }
      const indexHtml = path.join(webDir, 'index.html');
      if (!existsSync(indexHtml)) {
        next(new HttpError(500, 'BUILD_MISSING', 'dist/web/index.html not found — run `npm run build`'));
        return;
      }
      res.sendFile(indexHtml);
    });
  }

  app.use(errorHandler);
  return app;
}
