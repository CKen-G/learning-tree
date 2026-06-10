import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';
import type { NodeContent, TreeNode } from '../shared/types';
import type { Config } from './config';
import { annotate } from './progress';
import { resolveInside } from './paths';
import { HttpError } from './errors';

const humanize = (file: string): string =>
  file
    .replace(/\.md$/i, '')
    .replace(/^\d+[-_ ]+/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();

/** Normalize a frontmatter timestamp (string or YAML-parsed Date) to an ISO string, else null. */
function isoOrNull(v: unknown): string | null {
  if (typeof v === 'string') return v;
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString();
  return null;
}

/** First `# H1` in the body, ignoring headings inside fenced code blocks (§7.3, §12.2 note). */
function firstH1(body: string): string | null {
  const noFences = body.replace(/^```[\s\S]*?^```/gm, '');
  const m = noFences.match(/^\s*#\s+(.+?)\s*$/m);
  return m ? m[1]! : null;
}

export async function readLeaf(abs: string, rel: string): Promise<TreeNode> {
  const raw = await readFile(abs, 'utf8');
  let data: Record<string, unknown> = {};
  let body = raw;
  let parseError = false;
  try {
    const p = matter(raw);
    data = (p.data ?? {}) as Record<string, unknown>;
    body = p.content;
  } catch {
    parseError = true;
  }
  const title =
    (typeof data.title === 'string' && data.title) || firstH1(body) || humanize(path.basename(rel));
  return {
    id: typeof data.id === 'string' ? data.id : rel,
    path: rel,
    type: 'leaf',
    title,
    order: typeof data.order === 'number' ? data.order : null,
    completed: data.completed === true,
    // gray-matter's YAML parser turns ISO timestamps into Date objects, so accept both.
    completedAt: isoOrNull(data.completed_at),
    parseError,
  };
}

/** Order: frontmatter.order (asc, nulls last) → numeric filename prefix → alpha by title (§3.5). */
function sortNodes(nodes: TreeNode[]): TreeNode[] {
  const prefix = (p: string): number | null => {
    const m = path.basename(p).match(/^(\d+)/);
    return m ? parseInt(m[1]!, 10) : null;
  };
  return nodes.sort((a, b) => {
    if (a.order != null || b.order != null) {
      if (a.order == null) return 1;
      if (b.order == null) return -1;
      if (a.order !== b.order) return a.order - b.order;
    }
    const pa = prefix(a.path);
    const pb = prefix(b.path);
    if (pa != null && pb != null && pa !== pb) return pa - pb;
    return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
  });
}

/** Branch title: overview frontmatter.title → overview first H1 → humanized folder name (§7.3). */
async function resolveBranchTitle(node: TreeNode, absDir: string): Promise<string> {
  if (node.overviewPath) {
    const overviewAbs = path.join(absDir, path.basename(node.overviewPath));
    try {
      const raw = await readFile(overviewAbs, 'utf8');
      const { data, content } = matter(raw);
      if (typeof data?.title === 'string' && data.title) return data.title;
      const h1 = firstH1(content);
      if (h1) return h1;
    } catch {
      /* fall through to folder name */
    }
  }
  const base = path.basename(absDir);
  return base ? humanize(base) : 'Home'; // root content dir → friendly label, not "Content"
}

export async function walkTree(absDir: string, rel: string, cfg: Config): Promise<TreeNode> {
  const entries = await readdir(absDir, { withFileTypes: true });
  const node: TreeNode = {
    id: rel || '.',
    path: rel,
    type: 'branch',
    title: '',
    order: null,
    children: [],
    overviewPath: null,
  };
  const childPromises: Promise<TreeNode>[] = [];
  let overviewRank = Infinity; // lower index in cfg.indexFiles wins — deterministic if several exist
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const childAbs = path.join(absDir, e.name);
    const childRel = rel ? path.posix.join(rel, e.name) : e.name;
    if (e.isDirectory()) {
      childPromises.push(walkTree(childAbs, childRel, cfg));
      continue;
    }
    if (!e.isFile() || !e.name.toLowerCase().endsWith('.md')) continue;
    // Case-insensitive index detection (consistent with the `.md` check), so `README.MD`
    // on a case-insensitive FS is overview, not a checkable leaf.
    const idx = cfg.indexFiles.findIndex((f) => f.toLowerCase() === e.name.toLowerCase());
    if (idx !== -1 && !cfg.indexIsCheckable) {
      if (idx < overviewRank) {
        overviewRank = idx;
        node.overviewPath = childRel;
      }
    } else {
      childPromises.push(readLeaf(childAbs, childRel)); // siblings + subtrees read in parallel
    }
  }
  node.children = sortNodes(await Promise.all(childPromises)); // parallel reads; sort restores order
  node.title = await resolveBranchTitle(node, absDir);
  return node;
}

/** Build the fully annotated tree from disk (no caching). */
export async function buildTree(cfg: Config): Promise<TreeNode> {
  const root = await walkTree(cfg.contentRoot, '', cfg);
  return annotate(root);
}

// ---- In-memory cache (§11/§17). One server process serves one content root. ----

let cached: TreeNode | null = null;
let buildInFlight: Promise<TreeNode> | null = null;

/** Return the cached annotated tree, building (once) on first access or after invalidation. */
export async function getTree(cfg: Config): Promise<TreeNode> {
  if (cached) return cached;
  if (!buildInFlight) {
    buildInFlight = buildTree(cfg).then((t) => {
      cached = t;
      buildInFlight = null;
      return t;
    });
  }
  return buildInFlight;
}

export function invalidateCache(): void {
  cached = null;
  buildInFlight = null;
}

/** Depth-first lookup by POSIX relative path ('' is the root). */
export function findNodeByPath(root: TreeNode, relPath: string): TreeNode | null {
  if (root.path === relPath) return root;
  for (const c of root.children ?? []) {
    const found = findNodeByPath(c, relPath);
    if (found) return found;
  }
  return null;
}

/**
 * Branch ancestors of a leaf, ordered DEEPEST-first → root (matches §13's affectedAncestors
 * example: equations, algebra, ''). Returns [] if the leaf is not found.
 */
export function getAncestorChain(root: TreeNode, leafPath: string): TreeNode[] {
  const chain: TreeNode[] = [];
  function dfs(node: TreeNode): boolean {
    if (node.path === leafPath) return true;
    for (const c of node.children ?? []) {
      if (dfs(c)) {
        if (node.type === 'branch') chain.push(node); // pushed deepest-first as recursion unwinds
        return true;
      }
    }
    return false;
  }
  dfs(root);
  return chain;
}

// ---- Reading a single node's content (§13: leaf OR a branch overview) ----

export async function readNodeContent(cfg: Config, relPath: string): Promise<NodeContent> {
  const abs = resolveInside(cfg.contentRoot, relPath);
  let raw: string;
  try {
    raw = await readFile(abs, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT' || (err as NodeJS.ErrnoException).code === 'EISDIR') {
      throw new HttpError(404, 'NODE_NOT_FOUND', `No readable .md node at ${relPath}`);
    }
    throw err;
  }

  try {
    const parsed = matter(raw);
    const data = (parsed.data ?? {}) as Record<string, unknown>;
    const title =
      (typeof data.title === 'string' && data.title) ||
      firstH1(parsed.content) ||
      humanize(path.basename(relPath));
    return { path: relPath, title, frontmatter: data, markdown: parsed.content };
  } catch {
    // Malformed frontmatter is NOT an error (§13): serve the raw file so the reader never breaks.
    return {
      path: relPath,
      title: humanize(path.basename(relPath)),
      frontmatter: {},
      markdown: raw,
      parseError: true,
    };
  }
}
