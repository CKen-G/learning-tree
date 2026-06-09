import { useCallback, useEffect, useRef, useState } from 'react';
import type { NodeContent, SseEvent, TreeNode } from '../shared/types';
import { api, ApiClientError, subscribeEvents } from './api';
import { applyAncestors, setLeafCompleted } from './tree-utils';

export interface Toast {
  id: number;
  message: string;
  kind: 'error' | 'info';
}

export interface Store {
  tree: TreeNode | null;
  treeLoading: boolean;
  treeError: string | null;

  expandedIds: Set<string>;
  toggleExpand: (id: string) => void;
  setExpanded: (id: string, expanded: boolean) => void;

  selectedPath: string | null;
  content: NodeContent | null;
  contentLoading: boolean;
  contentError: string | null;
  contentRemoved: boolean; // selected file deleted on disk; keep last content visible (§14.4)
  selectNode: (path: string) => void;

  toggleLeaf: (node: TreeNode, next: boolean) => Promise<void>;

  toasts: Toast[];
  dismissToast: (id: number) => void;
}

let toastSeq = 1;

export function useStore(): Store {
  const [tree, setTree] = useState<TreeNode | null>(null);
  const [treeLoading, setTreeLoading] = useState(true);
  const [treeError, setTreeError] = useState<string | null>(null);

  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [content, setContent] = useState<NodeContent | null>(null);
  const [contentLoading, setContentLoading] = useState(false);
  const [contentError, setContentError] = useState<string | null>(null);
  const [contentRemoved, setContentRemoved] = useState(false);

  const [toasts, setToasts] = useState<Toast[]>([]);

  // Refs for use inside async callbacks / event handlers without stale closures.
  const selectedPathRef = useRef<string | null>(null);
  selectedPathRef.current = selectedPath;
  const contentReqId = useRef(0);

  const pushToast = useCallback((message: string, kind: Toast['kind'] = 'error') => {
    const id = toastSeq++;
    setToasts((t) => [...t, { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 6000);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((t) => t.filter((x) => x.id !== id));
  }, []);

  const refreshTree = useCallback(async () => {
    try {
      const t = await api.getTree();
      setTree(t); // expandedIds/selectedPath are independent state → preserved (§14.4)
      setTreeError(null);
    } catch (e) {
      setTreeError(e instanceof Error ? e.message : 'Failed to load tree');
    } finally {
      setTreeLoading(false);
    }
  }, []);

  const loadContent = useCallback(async (path: string) => {
    const reqId = ++contentReqId.current;
    setContentLoading(true);
    setContentError(null);
    setContentRemoved(false);
    try {
      const c = await api.getNode(path);
      if (reqId !== contentReqId.current) return; // a newer selection won
      setContent(c);
    } catch (e) {
      if (reqId !== contentReqId.current) return;
      if (e instanceof ApiClientError && e.status === 404) {
        // Deleted on disk — keep last content, show a subtle note, never clear/scroll (§14.4).
        setContentRemoved(true);
      } else {
        setContentError(e instanceof Error ? e.message : 'Failed to load content');
      }
    } finally {
      if (reqId === contentReqId.current) setContentLoading(false);
    }
  }, []);

  const selectNode = useCallback(
    (path: string) => {
      setSelectedPath(path);
      void loadContent(path);
    },
    [loadContent],
  );

  const toggleExpand = useCallback((id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const setExpanded = useCallback((id: string, expanded: boolean) => {
    setExpandedIds((prev) => {
      if (expanded === prev.has(id)) return prev;
      const next = new Set(prev);
      if (expanded) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  // The critical path (§14.3): optimistic update → persist → reconcile → revert on error.
  const toggleLeaf = useCallback(
    async (node: TreeNode, next: boolean) => {
      const prev = node.completed ?? false;
      // 1. instant UI update + local ancestor recompute
      setTree((t) => (t ? setLeafCompleted(t, node.path, next).tree : t));
      try {
        const res = await api.complete(node.path, next); // 2. persist
        setTree((t) => (t ? applyAncestors(t, res.affectedAncestors) : t)); // 3. reconcile
      } catch (e) {
        setTree((t) => (t ? setLeafCompleted(t, node.path, prev).tree : t)); // 4. revert
        const permanent = e instanceof ApiClientError && e.code === 'FRONTMATTER_UNPARSEABLE';
        pushToast(
          permanent
            ? "This file's frontmatter can't be edited safely — fix it on disk"
            : 'Could not save — retry',
        );
      }
    },
    [pushToast],
  );

  // Initial load.
  useEffect(() => {
    void refreshTree();
  }, [refreshTree]);

  // Live external edits (§14.4). Self-writes are never broadcast, so any event here is external.
  useEffect(() => {
    return subscribeEvents((e: SseEvent) => {
      if (e.type === 'tree-changed') {
        void refreshTree();
      } else if (e.type === 'node-changed') {
        if (e.path === selectedPathRef.current) void loadContent(e.path);
      }
    });
  }, [refreshTree, loadContent]);

  return {
    tree,
    treeLoading,
    treeError,
    expandedIds,
    toggleExpand,
    setExpanded,
    selectedPath,
    content,
    contentLoading,
    contentError,
    contentRemoved,
    selectNode,
    toggleLeaf,
    toasts,
    dismissToast,
  };
}
