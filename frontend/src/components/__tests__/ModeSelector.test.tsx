import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ModeSelector } from '../ModeSelector';

describe('ModeSelector', () => {
  it('renders all 6 modes and switches mode on click', async () => {
    const user = userEvent.setup();
    const onSelectMode = vi.fn();

    render(<ModeSelector activeMode="grammar" onSelectMode={onSelectMode} />);

    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(6);

    await user.click(screen.getByRole('tab', { name: /Improve Clarity/i }));
    expect(onSelectMode).toHaveBeenCalledWith('improve_clarity');

    await user.click(screen.getByRole('tab', { name: /Custom/i }));
    expect(onSelectMode).toHaveBeenCalledWith('custom');
  });
});
