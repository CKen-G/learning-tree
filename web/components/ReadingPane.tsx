import { useMemo } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';
import rehypeHighlight from 'rehype-highlight';
import type { NodeContent, TreeNode } from '../../shared/types';
import { CONTENT_ASSETS_BASE } from '../api';
import { isAbsoluteOrAnchor, posixDirname, posixResolve } from '../path-utils';

interface Props {
  content: NodeContent | null;
  contentLoading: boolean;
  contentError: string | null;
  contentRemoved: boolean;
  /** A branch with no overview file is selected — show a neutral placeholder (§14.2). */
  noOverview: boolean;
  /** The tree node for the current selection, if it's a real node (leaf). Overviews → null. */
  selectedNode: TreeNode | null;
  onToggleComplete: (node: TreeNode, next: boolean) => void;
  onNavigateToPath: (path: string) => void;
}

// rehype-sanitize BEFORE rehype-highlight (order is load-bearing, §4): sanitize cleans
// untrusted author HTML; the highlighter then injects trusted, already-safe hljs markup.
const REHYPE_PLUGINS = [rehypeSanitize, rehypeHighlight];
const REMARK_PLUGINS = [remarkGfm];

export function ReadingPane({
  content,
  contentLoading,
  contentError,
  contentRemoved,
  noOverview,
  selectedNode,
  onToggleComplete,
  onNavigateToPath,
}: Props) {
  const dir = content ? posixDirname(content.path) : '';

  const components: Components = useMemo(
    () => ({
      img({ node: _node, src, alt, ...rest }) {
        const rewritten =
          typeof src === 'string' && !isAbsoluteOrAnchor(src)
            ? `${CONTENT_ASSETS_BASE}/${posixResolve(dir, src)}`
            : src;
        return <img src={rewritten} alt={alt ?? ''} {...rest} />;
      },
      a({ node: _node, href, children, ...rest }) {
        // Intercept relative .md links → select in-app instead of navigating away (§14.5).
        if (typeof href === 'string' && !isAbsoluteOrAnchor(href) && /\.md(?:[?#]|$)/i.test(href)) {
          const target = posixResolve(dir, href.replace(/[?#].*$/, ''));
          return (
            <a
              href={href}
              onClick={(e) => {
                e.preventDefault();
                onNavigateToPath(target);
              }}
              {...rest}
            >
              {children}
            </a>
          );
        }
        const external = typeof href === 'string' && /^https?:/i.test(href);
        return (
          <a href={href} {...(external ? { target: '_blank', rel: 'noreferrer noopener' } : {})} {...rest}>
            {children}
          </a>
        );
      },
    }),
    [dir, onNavigateToPath],
  );

  return (
    <section className="reading-pane">
      <div id="reader" className="reading-pane__scroll">
        {contentError && <div className="reading-pane__error">Couldn’t load this file: {contentError}</div>}

        {noOverview && (
          <div className="reading-pane__placeholder">
            <p>No overview for this section.</p>
          </div>
        )}

        {!noOverview && !content && !contentLoading && !contentError && (
          <div className="reading-pane__placeholder">
            <p>Select something in the tree to start reading.</p>
          </div>
        )}

        {!noOverview && content && (
          <article className="reading-pane__content">
            {contentRemoved && (
              <div className="reading-pane__note" role="status">
                This file was removed on disk — showing the last loaded version.
              </div>
            )}
            {content.parseError && (
              <div className="reading-pane__note" role="status">
                This file’s frontmatter couldn’t be parsed; showing the raw file.
              </div>
            )}
            <ReactMarkdown
              remarkPlugins={REMARK_PLUGINS}
              rehypePlugins={REHYPE_PLUGINS}
              components={components}
            >
              {content.markdown}
            </ReactMarkdown>

            {selectedNode && selectedNode.type === 'leaf' && (
              <div className="reading-pane__complete">
                <label className="mark-complete">
                  <input
                    type="checkbox"
                    checked={selectedNode.completed ?? false}
                    onChange={(e) => onToggleComplete(selectedNode, e.target.checked)}
                  />
                  <span>Mark complete</span>
                </label>
              </div>
            )}
          </article>
        )}
      </div>
    </section>
  );
}
