import type {
  ApiError,
  CompleteResponse,
  NodeContent,
  SseEvent,
  TreeNode,
} from '../shared/types';

/** Error thrown by the fetch wrappers, carrying the server's machine `code`. */
export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

async function parse<T>(res: Response): Promise<T> {
  if (res.ok) return (await res.json()) as T;
  let code = 'HTTP_ERROR';
  let message = `Request failed (${res.status})`;
  try {
    const body = (await res.json()) as ApiError;
    if (body?.error) {
      code = body.error.code;
      message = body.error.message;
    }
  } catch {
    /* non-JSON error body */
  }
  throw new ApiClientError(res.status, code, message);
}

export const api = {
  async getTree(): Promise<TreeNode> {
    return parse<TreeNode>(await fetch('/api/tree'));
  },

  async getNode(path: string): Promise<NodeContent> {
    return parse<NodeContent>(await fetch(`/api/node?path=${encodeURIComponent(path)}`));
  },

  async complete(path: string, completed: boolean): Promise<CompleteResponse> {
    const res = await fetch('/api/node/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, completed }),
    });
    return parse<CompleteResponse>(res);
  },
};

/** Base path for relative content assets (images) referenced from Markdown. */
export const CONTENT_ASSETS_BASE = '/content-assets';

/**
 * Subscribe to the server's SSE stream. Returns an unsubscribe function.
 * `EventSource` auto-reconnects on drop (§18).
 */
export function subscribeEvents(onEvent: (e: SseEvent) => void): () => void {
  const es = new EventSource('/api/events');
  es.onmessage = (msg) => {
    try {
      onEvent(JSON.parse(msg.data) as SseEvent);
    } catch {
      /* ignore malformed event */
    }
  };
  return () => es.close();
}
