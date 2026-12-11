import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ResponseTimeBadge } from '../ResponseTimeBadge';

describe('ResponseTimeBadge', () => {
  it('renders formatted milliseconds and seconds with accessible label', () => {
    const { rerender } = render(<ResponseTimeBadge durationMs={840} />);
    expect(screen.getByText('Generated in 840 ms')).toBeInTheDocument();
    expect(screen.getByLabelText('Generated in 840 ms')).toBeInTheDocument();

    rerender(<ResponseTimeBadge durationMs={2350} />);
    expect(screen.getByText('Generated in 2.35 sec')).toBeInTheDocument();
    expect(screen.getByLabelText('Generated in 2.35 sec')).toBeInTheDocument();
  });

  it('renders nothing when duration is null or undefined', () => {
    const { container, rerender } = render(<ResponseTimeBadge durationMs={null} />);
    expect(container).toBeEmptyDOMElement();

    rerender(<ResponseTimeBadge durationMs={undefined} />);
    expect(container).toBeEmptyDOMElement();
  });
});
