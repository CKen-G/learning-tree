// Minimal POSIX path helpers for the browser (resolving relative asset/link URLs against
// the currently-open file's directory). No Node `path` in the client bundle.

export function posixDirname(p: string): string {
  const i = p.lastIndexOf('/');
  return i === -1 ? '' : p.slice(0, i);
}

/** Resolve `rel` against directory `base`, collapsing `.`/`..`. Returns a clean relative path. */
export function posixResolve(base: string, rel: string): string {
  const parts = (base ? base.split('/') : []).concat(rel.split('/'));
  const stack: string[] = [];
  for (const part of parts) {
    if (part === '' || part === '.') continue;
    if (part === '..') stack.pop();
    else stack.push(part);
  }
  return stack.join('/');
}

const ABSOLUTE_RE = /^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|#|data:)/i;

/** True for URLs that should NOT be rewritten (http(s):, mailto:, //, root-relative, #anchor, data:). */
export function isAbsoluteOrAnchor(url: string): boolean {
  return ABSOLUTE_RE.test(url);
}
