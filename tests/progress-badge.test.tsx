// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ProgressBadge } from '../web/components/ProgressBadge';

describe('ProgressBadge', () => {
  it('shows "—" (never "0%") for an empty/zero-leaf branch', () => {
    render(<ProgressBadge status="empty" progress={null} completedLeaves={0} totalLeaves={0} />);
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('renders a rounded percentage for a partial branch', () => {
    render(<ProgressBadge status="partial" progress={1 / 3} completedLeaves={1} totalLeaves={3} />);
    expect(screen.getByText('33%')).toBeInTheDocument();
  });

  it('renders 100% and complete status', () => {
    const { container } = render(
      <ProgressBadge status="complete" progress={1} completedLeaves={2} totalLeaves={2} />,
    );
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(container.querySelector('[data-status="complete"]')).not.toBeNull();
  });

  it('exposes an accessible label', () => {
    render(<ProgressBadge status="none" progress={0} completedLeaves={0} totalLeaves={4} />);
    expect(screen.getByText('0%')).toBeInTheDocument();
  });
});
