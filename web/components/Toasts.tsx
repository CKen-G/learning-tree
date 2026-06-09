import type { Toast } from '../state';

interface Props {
  toasts: Toast[];
  onDismiss: (id: number) => void;
}

/**
 * Non-blocking toasts, rendered OUT of document flow (position: fixed via CSS) so they never
 * shift layout or scroll (criteria 3-4). `aria-live=polite` announces without stealing focus.
 */
export function Toasts({ toasts, onDismiss }: Props) {
  if (toasts.length === 0) return null;
  return (
    <div className="toasts" role="region" aria-label="Notifications" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast--${t.kind}`}>
          <span>{t.message}</span>
          <button type="button" className="toast__close" aria-label="Dismiss" onClick={() => onDismiss(t.id)}>
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
