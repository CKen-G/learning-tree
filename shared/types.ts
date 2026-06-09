// shared/types.ts — imported (type-only) by both server and web.
// These are the load-bearing contracts referenced throughout the spec (§9).

export type NodeType = 'branch' | 'leaf';
export type BranchStatus = 'empty' | 'none' | 'partial' | 'complete';

export interface TreeNode {
  id: string; // stable id (frontmatter id or POSIX relative path)
  path: string; // POSIX relative path from content root ('' for root)
  title: string;
  type: NodeType;
  order: number | null;

  // leaf-only
  completed?: boolean;
  completedAt?: string | null;
  parseError?: boolean; // frontmatter failed to parse; node still usable

  // branch-only (DERIVED — never persisted)
  children?: TreeNode[];
  overviewPath?: string | null;
  totalLeaves?: number;
  completedLeaves?: number;
  progress?: number | null; // completedLeaves/totalLeaves, null when totalLeaves === 0
  status?: BranchStatus;
}

export interface NodeContent {
  path: string;
  title: string;
  frontmatter: Record<string, unknown>; // {} when parseError is true
  markdown: string; // raw body (no frontmatter); the full raw file when frontmatter is unparseable
  parseError?: boolean; // frontmatter failed to parse; content still served so the pane never breaks
}

export interface CompleteRequest {
  path: string;
  completed: boolean;
}

export interface CompleteResponse {
  node: Pick<TreeNode, 'path' | 'completed' | 'completedAt'>;
  affectedAncestors: Array<
    Pick<TreeNode, 'path' | 'status' | 'progress' | 'completedLeaves' | 'totalLeaves'>
  >;
}

export interface ApiError {
  error: { code: string; message: string; detail?: unknown };
}

export type SseEvent = { type: 'tree-changed' } | { type: 'node-changed'; path: string };
