import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { WritingEditor } from '../WritingEditor';

describe('WritingEditor', () => {
  it('displays character/word counts, validation error, and clear action', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onClear = vi.fn();

    render(
      <WritingEditor
        value="Hello world"
        onChange={onChange}
        onClear={onClear}
        validationError="Input required"
      />,
    );

    expect(screen.getByText('2 words')).toBeInTheDocument();
    expect(screen.getByText('11 / 5,000 characters')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Input required');

    await user.click(screen.getByRole('button', { name: /Clear Text/i }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});
