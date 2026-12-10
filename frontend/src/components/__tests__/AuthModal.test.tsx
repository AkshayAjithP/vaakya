import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AuthModal } from '../AuthModal';

describe('AuthModal', () => {
  it('toggles between sign in and register and validates empty submit', async () => {
    const user = userEvent.setup();
    render(<AuthModal isOpen={true} onClose={vi.fn()} onSuccess={vi.fn()} />);

    expect(screen.getByText('Sign in to Akshara Spudatha')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Create Account' }));
    expect(screen.getByText('Create your account')).toBeInTheDocument();

    const submitButtons = screen.getAllByRole('button', { name: 'Create Account' });
    await user.click(submitButtons[submitButtons.length - 1]);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Email and password are required.',
    );
  });
});
