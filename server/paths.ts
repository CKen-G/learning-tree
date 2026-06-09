import path from 'node:path';
import { HttpError } from './errors';

/**
 * Resolve `rel` inside `root` and guarantee the result does not escape it (§12.1, §16).
 * Throws `400 PATH_OUTSIDE_ROOT` on traversal (e.g. `../../etc/passwd`, `..%2F..`).
 */
export function resolveInside(root: string, rel: string): string {
  const abs = path.resolve(root, rel);
  const rootSep = root.endsWith(path.sep) ? root : root + path.sep;
  if (abs !== root && !abs.startsWith(rootSep)) {
    throw new HttpError(400, 'PATH_OUTSIDE_ROOT', 'Resolved path escapes the content root');
  }
  return abs;
}
