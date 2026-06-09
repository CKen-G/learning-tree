import { useEffect, useMemo, useRef, useState } from 'react';
import type { TreeNode } from '../../shared/types';
import { TreeRow } from './TreeRow';

interface Props {
  tree: TreeNode;
  expandedIds: Set<string>;
  selectedId: string | null;
  onSelect: (node: TreeNode) => void;
  onToggleExpand: (node: TreeNode) => void;
  onSetExpanded: (id: string, expanded: boolean) => void;
  onToggleComplete: (node: TreeNode, next: boolean) => void;
}

interface FlatItem {
  node: TreeNode;
  level: number;
  parentId: string | null;
}

/** Flatten the visible (expanded) nodes into an ordered list for arrow navigation. */
function flatten(tree: TreeNode, expandedIds: Set<string>): FlatItem[] {
  const out: FlatItem[] = [];
  const visit = (node: TreeNode, level: number, parentId: string | null) => {
    out.push({ node, level, parentId });
    if (node.type === 'branch' && expandedIds.has(node.id)) {
      for (const c of node.children ?? []) visit(c, level + 1, node.id);
    }
  };
  // The synthetic root ('') is not rendered as a row; its children are the top level.
  for (const c of tree.children ?? []) visit(c, 1, null);
  return out;
}

export function TreeSidebar({
  tree,
  expandedIds,
  selectedId,
  onSelect,
  onToggleExpand,
  onSetExpanded,
  onToggleComplete,
}: Props) {
  const items = useMemo(() => flatten(tree, expandedIds), [tree, expandedIds]);
  const rowRefs = useRef(new Map<string, HTMLDivElement>());
  const [focusedId, setFocusedId] = useState<string | null>(items[0]?.node.id ?? null);
  // Mirror of focusedId updated SYNCHRONOUSLY (refs aren't batched), so the keydown handler sees
  // the row Playwright/native focus just landed on — even before React re-renders.
  const focusedIdRef = useRef<string | null>(focusedId);
  const setFocused = (id: string | null) => {
    focusedIdRef.current = id;
    setFocusedId(id);
  };

  // Keep focusedId valid as the visible set changes (expansion, external edits). Never steal
  // DOM focus here — only correct the roving tab stop so one row remains tabbable (criterion 7).
  useEffect(() => {
    if (focusedId && items.some((it) => it.node.id === focusedId)) return;
    setFocused(items[0]?.node.id ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, focusedId]);

  const indexOf = (id: string | null) => items.findIndex((it) => it.node.id === id);

  const focusRow = (id: string | null) => {
    if (!id) return;
    setFocused(id);
    rowRefs.current.get(id)?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const current = focusedIdRef.current;
    if (!current) return;
    const i = indexOf(current);
    if (i === -1) return;
    const item = items[i]!;
    const node = item.node;
    const isBranch = node.type === 'branch';
    const isExpanded = isBranch && expandedIds.has(node.id);

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        focusRow(items[Math.min(i + 1, items.length - 1)]?.node.id ?? null);
        break;
      case 'ArrowUp':
        e.preventDefault();
        focusRow(items[Math.max(i - 1, 0)]?.node.id ?? null);
        break;
      case 'ArrowRight':
        e.preventDefault();
        if (isBranch && !isExpanded) onSetExpanded(node.id, true);
        else if (isExpanded) focusRow(items[i + 1]?.node.id ?? null); // into first child
        break;
      case 'ArrowLeft':
        e.preventDefault();
        if (isExpanded) onSetExpanded(node.id, false);
        else if (item.parentId) focusRow(item.parentId);
        break;
      case 'Home':
        e.preventDefault();
        focusRow(items[0]?.node.id ?? null);
        break;
      case 'End':
        e.preventDefault();
        focusRow(items[items.length - 1]?.node.id ?? null);
        break;
      case 'Enter':
        e.preventDefault();
        onSelect(node);
        break;
      case ' ':
      case 'Spacebar':
        e.preventDefault(); // never scroll the page
        if (!isBranch) onToggleComplete(node, !(node.completed ?? false));
        break;
      default:
        break;
    }
  };

  return (
    <nav className="tree-sidebar" aria-label="Curriculum">
      <div role="tree" aria-label="Curriculum tree" onKeyDown={onKeyDown}>
        {items.map((it) => (
          <TreeRow
            key={it.node.id}
            ref={(el) => {
              if (el) rowRefs.current.set(it.node.id, el);
              else rowRefs.current.delete(it.node.id);
            }}
            node={it.node}
            level={it.level}
            expanded={it.node.type === 'branch' && expandedIds.has(it.node.id)}
            selected={selectedId != null && it.node.id === selectedId}
            focused={it.node.id === focusedId}
            onSelect={onSelect}
            onToggleExpand={onToggleExpand}
            onToggleComplete={onToggleComplete}
            onFocusRow={(n) => setFocused(n.id)}
          />
        ))}
      </div>
    </nav>
  );
}
