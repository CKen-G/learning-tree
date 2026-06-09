import { useCallback, useState } from 'react';
import type { TreeNode } from '../shared/types';
import { useStore } from './state';
import { findNode as findNodeByPath, findNodeById } from './tree-utils';
import { TreeSidebar } from './components/TreeSidebar';
import { ReadingPane } from './components/ReadingPane';
import { ProgressBadge } from './components/ProgressBadge';
import { Toasts } from './components/Toasts';

export function App() {
  const store = useStore();
  const { tree } = store;

  // Visual selection is by node id (a leaf, or a branch whose overview is shown). Independent
  // client state — server refreshes never reset it (§14.2/§14.4).
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [noOverviewBranch, setNoOverviewBranch] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const handleSelect = useCallback(
    (node: TreeNode) => {
      setSelectedId(node.id);
      setDrawerOpen(false);
      if (node.type === 'leaf') {
        setNoOverviewBranch(false);
        store.selectNode(node.path);
      } else if (node.overviewPath) {
        setNoOverviewBranch(false);
        store.selectNode(node.overviewPath);
      } else {
        setNoOverviewBranch(true); // branch w/o overview: show neutral placeholder
      }
    },
    [store],
  );

  // Navigating via an in-content .md link: resolve to a node and select it (leaf or branch
  // overview). If the target path isn't a known node (e.g. an overview file), still load it.
  const handleNavigateToPath = useCallback(
    (path: string) => {
      if (!tree) return;
      const node = findNodeById(tree, path) ?? findNodeByPath(tree, path);
      if (node) {
        handleSelect(node);
      } else {
        // Likely a branch overview file (index.md/README.md) — load it directly.
        setSelectedId(path);
        setNoOverviewBranch(false);
        store.selectNode(path);
      }
    },
    [tree, handleSelect, store],
  );

  const selectedNode = tree && selectedId ? findNodeById(tree, selectedId) : null;
  const selectedLeaf = selectedNode && selectedNode.type === 'leaf' ? selectedNode : null;

  return (
    <div className="app-shell">
      <header className="app-header">
        <button
          type="button"
          className="app-header__menu"
          aria-label="Toggle navigation"
          aria-expanded={drawerOpen}
          onClick={() => setDrawerOpen((o) => !o)}
        >
          ☰
        </button>
        <h1 data-testid="stable-ref">Learning Tree</h1>
        {tree && (
          <div className="app-header__progress">
            <ProgressBadge
              large
              status={tree.status}
              progress={tree.progress}
              completedLeaves={tree.completedLeaves}
              totalLeaves={tree.totalLeaves}
            />
          </div>
        )}
      </header>

      <div className={`app-body${drawerOpen ? ' app-body--drawer-open' : ''}`}>
        <aside className="app-sidebar">
          {store.treeLoading && <div className="app-status">Loading curriculum…</div>}
          {store.treeError && <div className="app-status app-status--error">{store.treeError}</div>}
          {tree && (tree.children?.length ?? 0) === 0 && (
            <div className="app-status">
              No content yet. Add Markdown files under <code>content/</code> to get started.
            </div>
          )}
          {tree && (
            <TreeSidebar
              tree={tree}
              expandedIds={store.expandedIds}
              selectedId={selectedId}
              onSelect={handleSelect}
              onToggleExpand={(n) => store.toggleExpand(n.id)}
              onSetExpanded={store.setExpanded}
              onToggleComplete={store.toggleLeaf}
            />
          )}
        </aside>

        <ReadingPane
          content={store.content}
          contentLoading={store.contentLoading}
          contentError={store.contentError}
          contentRemoved={store.contentRemoved}
          noOverview={noOverviewBranch}
          selectedNode={selectedLeaf}
          onToggleComplete={store.toggleLeaf}
          onNavigateToPath={handleNavigateToPath}
        />
      </div>

      <Toasts toasts={store.toasts} onDismiss={store.dismissToast} />
    </div>
  );
}
