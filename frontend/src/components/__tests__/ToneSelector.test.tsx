import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ToneSelector } from '../ToneSelector';

describe('ToneSelector', () => {
  it('renders all 8 tones, shows selected count, and triggers actions', async () => {
    const user = userEvent.setup();
    const onToggleTone = vi.fn();
    const onSelectAll = vi.fn();
    const onClearSelection = vi.fn();
    const onSubmit = vi.fn();

    render(
      <ToneSelector
        selectedTones={['natural', 'polite']}
        onToggleTone={onToggleTone}
        onSelectAll={onSelectAll}
        onClearSelection={onClearSelection}
        onSubmit={onSubmit}
        isLoading={false}
      />,
    );

    expect(screen.getByText('2 of 8 selected')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Grammar Only/i })).not.toBeInTheDocument();

    for (const label of [
      'Natural',
      'Simple',
      'Polite',
      'Professional',
      'Formal',
      'Casual',
      'Concise',
      'Friendly',
    ]) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }

    await user.click(screen.getByRole('button', { name: 'Casual' }));
    expect(onToggleTone).toHaveBeenCalledWith('casual');

    await user.click(screen.getByRole('button', { name: 'Select All' }));
    expect(onSelectAll).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Clear Selection' }));
    expect(onClearSelection).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /Correct & Rewrite/i }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});
