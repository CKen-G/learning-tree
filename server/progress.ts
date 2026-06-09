import type { TreeNode } from '../shared/types';

/**
 * Recursively derive branch totals/status from leaves (pure, §10/§12.4).
 * Mutates and returns the node. Empty branches (total 0) are `empty` with `progress: null`
 * and contribute 0 to ancestor counts, so they never falsely complete a parent.
 */
export function annotate(node: TreeNode): TreeNode {
  if (node.type === 'leaf') {
    node.totalLeaves = 1;
    node.completedLeaves = node.completed ? 1 : 0;
    return node;
  }
  let total = 0;
  let done = 0;
  for (const c of node.children ?? []) {
    annotate(c);
    total += c.totalLeaves ?? 0;
    done += c.completedLeaves ?? 0;
  }
  node.totalLeaves = total;
  node.completedLeaves = done;
  node.progress = total > 0 ? done / total : null;
  node.status = total === 0 ? 'empty' : done === 0 ? 'none' : done === total ? 'complete' : 'partial';
  return node;
}

/**
 * Incremental ancestor update for the check-off path (§11/§12.4). Only one leaf's
 * `completed` changed, so totals are unchanged and each ancestor's `completedLeaves`
 * shifts by `delta`. O(depth) — avoids re-walking whole subtrees via `annotate` per
 * ancestor. Pass `delta = 0` for a no-op toggle to recompute nothing.
 */
export function reannotateAncestors(ancestors: TreeNode[], delta: number): TreeNode[] {
  if (delta === 0) return ancestors;
  for (const b of ancestors) {
    const total = b.totalLeaves ?? 0;
    b.completedLeaves = (b.completedLeaves ?? 0) + delta;
    b.progress = total > 0 ? b.completedLeaves / total : null;
    b.status =
      total === 0
        ? 'empty'
        : b.completedLeaves === 0
          ? 'none'
          : b.completedLeaves === total
            ? 'complete'
            : 'partial';
  }
  return ancestors;
}
