import type { BranchStatus, CompleteResponse, TreeNode } from '../shared/types';

function branchStatus(completed: number, total: number): BranchStatus {
  return total === 0
    ? 'empty'
    : completed === 0
      ? 'none'
      : completed === total
        ? 'complete'
        : 'partial';
}

/**
 * Immutably set a leaf's `completed`, rebuilding only the nodes on the path to it (so React
 * reuses sibling DOM — preserving expansion/scroll, criteria 3-5). Each ancestor's counts shift
 * by `delta`. Returns the same tree reference (and `delta: 0`) when nothing changed.
 */
export function setLeafCompleted(
  tree: TreeNode,
  targetPath: string,
  completed: boolean,
): { tree: TreeNode; delta: number } {
  const res = update(tree, targetPath, completed);
  if (!res || res.delta === 0) return { tree, delta: 0 };
  return { tree: res.node, delta: res.delta };
}

function update(
  node: TreeNode,
  targetPath: string,
  completed: boolean,
): { node: TreeNode; delta: number } | null {
  if (node.type === 'leaf') {
    if (node.path !== targetPath) return null;
    if (node.completed === completed) return { node, delta: 0 };
    const delta = completed ? 1 : -1;
    return {
      node: {
        ...node,
        completed,
        completedAt: completed ? (node.completedAt ?? new Date().toISOString()) : null,
      },
      delta,
    };
  }
  const children = node.children ?? [];
  for (let i = 0; i < children.length; i++) {
    const res = update(children[i]!, targetPath, completed);
    if (!res) continue;
    if (res.delta === 0) return { node, delta: 0 };
    const newChildren = children.slice();
    newChildren[i] = res.node;
    const total = node.totalLeaves ?? 0;
    const completedLeaves = (node.completedLeaves ?? 0) + res.delta;
    return {
      node: {
        ...node,
        children: newChildren,
        completedLeaves,
        progress: total > 0 ? completedLeaves / total : null,
        status: branchStatus(completedLeaves, total),
      },
      delta: res.delta,
    };
  }
  return null;
}

/**
 * Reconcile branch nodes with the server's authoritative `affectedAncestors` (§14.3 step 3).
 * Matches by path; rebuilds only changed nodes.
 */
export function applyAncestors(
  tree: TreeNode,
  affected: CompleteResponse['affectedAncestors'],
): TreeNode {
  if (affected.length === 0) return tree;
  const byPath = new Map(affected.map((a) => [a.path, a]));
  function walk(node: TreeNode): TreeNode {
    const children = node.children?.map(walk);
    const childrenChanged =
      children && node.children && children.some((c, i) => c !== node.children![i]);
    const upd = byPath.get(node.path);
    if (!upd && !childrenChanged) return node;
    return {
      ...node,
      ...(childrenChanged ? { children } : {}),
      ...(upd
        ? {
            status: upd.status,
            progress: upd.progress,
            completedLeaves: upd.completedLeaves,
            totalLeaves: upd.totalLeaves,
          }
        : {}),
    };
  }
  return walk(tree);
}

/** Depth-first find by path. */
export function findNode(tree: TreeNode, path: string): TreeNode | null {
  if (tree.path === path) return tree;
  for (const c of tree.children ?? []) {
    const f = findNode(c, path);
    if (f) return f;
  }
  return null;
}

/** Depth-first find by stable id. */
export function findNodeById(tree: TreeNode, id: string): TreeNode | null {
  if (tree.id === id) return tree;
  for (const c of tree.children ?? []) {
    const f = findNodeById(c, id);
    if (f) return f;
  }
  return null;
}

/** Collect all branch ids (for default-expanded-root or expand-all helpers). */
export function rootChildBranchIds(tree: TreeNode): string[] {
  return (tree.children ?? []).filter((c) => c.type === 'branch').map((c) => c.id);
}
