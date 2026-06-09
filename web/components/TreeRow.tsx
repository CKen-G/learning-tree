import { forwardRef } from 'react';
import type { TreeNode } from '../../shared/types';
import { ProgressBadge } from './ProgressBadge';

interface Props {
  node: TreeNode;
  level: number; // 1-based aria-level
  expanded: boolean;
  selected: boolean;
  focused: boolean; // owns the single roving tab stop
  onSelect: (node: TreeNode) => void;
  onToggleExpand: (node: TreeNode) => void;
  onToggleComplete: (node: TreeNode, next: boolean) => void;
  onFocusRow: (node: TreeNode) => void;
}

/**
 * One ARIA `treeitem`. Branches show a chevron + title + ProgressBadge; leaves show a
 * checkbox (role=checkbox, tabindex=-1 so it is not a second tab stop — §14.2) + title.
 * Keyboard is handled at the tree container (roving tabindex); this row only reports focus
 * and handles pointer clicks.
 */
export const TreeRow = forwardRef<HTMLDivElement, Props>(function TreeRow(
  { node, level, expanded, selected, focused, onSelect, onToggleExpand, onToggleComplete, onFocusRow },
  ref,
) {
  const isBranch = node.type === 'branch';

  return (
    <div
      ref={ref}
      role="treeitem"
      aria-level={level}
      aria-selected={selected}
      {...(isBranch ? { 'aria-expanded': expanded } : {})}
      tabIndex={focused ? 0 : -1}
      className={`tree-row${selected ? ' tree-row--selected' : ''}`}
      style={{ paddingLeft: `${(level - 1) * 16 + 8}px` }}
      data-path={node.path}
      onFocus={() => onFocusRow(node)}
      onClick={() => {
        if (isBranch) onToggleExpand(node);
        onSelect(node);
      }}
    >
      {isBranch ? (
        <button
          type="button"
          className="tree-row__chevron"
          tabIndex={-1}
          aria-hidden="true"
          onClick={(e) => {
            e.stopPropagation();
            onToggleExpand(node);
          }}
        >
          {expanded ? '▾' : '▸'}
        </button>
      ) : (
        <span
          role="checkbox"
          aria-checked={node.completed ?? false}
          aria-label={node.title}
          tabIndex={-1}
          className="tree-row__checkbox"
          onClick={(e) => {
            e.stopPropagation();
            onToggleComplete(node, !(node.completed ?? false));
          }}
        >
          {node.completed ? '☑' : '☐'}
        </span>
      )}

      <span className="tree-row__title">
        {node.title}
        {node.parseError && (
          <span className="tree-row__warn" title="Frontmatter could not be parsed" aria-label="Frontmatter parse warning">
            ⚠
          </span>
        )}
      </span>

      {isBranch && (
        <ProgressBadge
          status={node.status}
          progress={node.progress}
          completedLeaves={node.completedLeaves}
          totalLeaves={node.totalLeaves}
        />
      )}
    </div>
  );
});
