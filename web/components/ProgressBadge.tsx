import type { BranchStatus } from '../../shared/types';

interface Props {
  status: BranchStatus | undefined;
  progress: number | null | undefined;
  completedLeaves?: number;
  totalLeaves?: number;
  /** Larger variant for the global header badge. */
  large?: boolean;
}

/**
 * Branch status + ratio. `progress === null` (empty/zero-leaf branch) renders "—", never "0%"
 * (§18). Rendered AFTER the title so width changes never shift the title (criterion 4).
 */
export function ProgressBadge({ status, progress, completedLeaves, totalLeaves, large }: Props) {
  const isEmpty = status === 'empty' || progress == null;
  const pct = isEmpty ? null : Math.round((progress ?? 0) * 100);
  const label = isEmpty ? '—' : `${pct}%`;
  const title = isEmpty
    ? 'No leaves yet'
    : `${completedLeaves ?? 0} of ${totalLeaves ?? 0} complete`;

  return (
    <span
      className={`progress-badge${large ? ' progress-badge--large' : ''}`}
      data-status={status ?? 'empty'}
      title={title}
      aria-label={isEmpty ? 'No progress yet' : `${pct}% complete, ${title}`}
    >
      <span className="progress-badge__bar" aria-hidden="true">
        <span
          className="progress-badge__fill"
          style={{ width: isEmpty ? '0%' : `${pct}%` }}
          data-status={status ?? 'empty'}
        />
      </span>
      <span className="progress-badge__text">{label}</span>
    </span>
  );
}
