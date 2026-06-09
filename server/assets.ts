import type { Request, Response, NextFunction } from 'express';
import type { Config } from './config';
import { resolveInside } from './paths';
import { HttpError } from './errors';

/**
 * Serve a relative non-`.md` asset (images, etc.) read-only from the content root (§11, §13).
 * Rejections:
 *  - `.md` files                     → 403 (use /api/node)
 *  - outside the root (traversal)    → 400 (via resolveInside)
 *  - a dotfile/dot-dir in ANY segment → 403 (so `assets/.git/config`, `sub/.env` are blocked)
 */
export function createAssetHandler(cfg: Config) {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      // Express 4 wildcard splat is params[0]; everything after `/content-assets/`.
      // Express already URL-decodes req.params, so guard against double-decoding.
      const rel = String((req.params as Record<string, string>)[0] ?? '');

      // Traversal first (so a `..` segment is a 400 PATH_OUTSIDE_ROOT, not a 403). resolveInside
      // also collapses `..`, so the dotfile guard below only sees real in-root segments.
      const abs = resolveInside(cfg.contentRoot, rel); // throws 400 on traversal

      const segments = rel.split('/');
      if (segments.some((s) => s.startsWith('.') && s.length > 0)) {
        throw new HttpError(403, 'DOTFILE_FORBIDDEN', 'Dotfiles/dot-dirs are not served');
      }
      if (rel.toLowerCase().endsWith('.md')) {
        throw new HttpError(403, 'MD_FORBIDDEN', 'Markdown is served via /api/node, not /content-assets');
      }

      res.sendFile(abs, { dotfiles: 'deny' }, (err) => {
        if (err) {
          const code = (err as NodeJS.ErrnoException).code;
          if (code === 'ENOENT' || code === 'EISDIR' || (err as { status?: number }).status === 404) {
            next(new HttpError(404, 'ASSET_NOT_FOUND', `No asset at ${rel}`));
          } else {
            next(err);
          }
        }
      });
    } catch (err) {
      next(err);
    }
  };
}

/** The mount path Express 4 uses for the splat above. */
export const ASSET_ROUTE = '/content-assets/*';
