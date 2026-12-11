import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../services/api';
import { GoogleSignInGate } from '../GoogleSignInGate';

vi.mock('../../services/api', async () => {
  const actual = await vi.importActual<typeof import('../../services/api')>(
    '../../services/api',
  );
  return {
    ...actual,
    submitAccessRequest: vi.fn(),
  };
});

describe('GoogleSignInGate Request Access', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('expands/collapses Request Access, validates email, shows loading, and displays confirmation', async () => {
    const user = userEvent.setup();
    let resolveSubmit!: (val: { message: string }) => void;
    vi.mocked(api.submitAccessRequest).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSubmit = resolve;
        }),
    );

    render(<GoogleSignInGate />);

    const toggle = screen.getByRole('button', { name: /Request Access/i });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByPlaceholderText('name@example.com')).not.toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const input = screen.getByPlaceholderText('name@example.com');

    // Invalid email validation
    await user.type(input, 'not-an-email');
    await user.click(screen.getByRole('button', { name: 'Submit Request' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/valid email address/i);
    expect(api.submitAccessRequest).not.toHaveBeenCalled();

    // Valid email normalized and submitted with loading state
    await user.clear(input);
    await user.type(input, '  New.Writer@Example.COM ');
    await user.click(screen.getByRole('button', { name: 'Submit Request' }));

    expect(screen.getByRole('button', { name: /Submitting/i })).toBeDisabled();
    expect(api.submitAccessRequest).toHaveBeenCalledWith('new.writer@example.com');

    resolveSubmit({
      message: 'Your access request has been received. If approved, you will be notified.',
    });

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Your access request has been received. If approved, you will be notified.',
    );

    // Collapse works
    await user.click(toggle);
    expect(screen.queryByPlaceholderText('name@example.com')).not.toBeInTheDocument();
  });

  it('auto-expands for access_restricted and handles 429 rate-limit and 500 server errors', async () => {
    const user = userEvent.setup();
    render(<GoogleSignInGate externalErrorCode="access_restricted" />);

    expect(
      screen.getByRole('button', { name: /Request Access/i }),
    ).toHaveAttribute('aria-expanded', 'true');
    const input = screen.getByPlaceholderText('name@example.com');

    // Rate-limit 429
    vi.mocked(api.submitAccessRequest).mockRejectedValueOnce(
      new api.ApiError('Rate limit exceeded.', 429),
    );
    await user.type(input, 'blocked@example.com');
    await user.click(screen.getByRole('button', { name: 'Submit Request' }));

    await waitFor(() => {
      const alerts = screen.getAllByRole('alert');
      expect(alerts[alerts.length - 1]).toHaveTextContent(/too many access requests/i);
    });

    // Server error 500
    vi.mocked(api.submitAccessRequest).mockRejectedValueOnce(
      new api.ApiError('Internal details', 500),
    );
    await user.click(screen.getByRole('button', { name: 'Submit Request' }));

    await waitFor(() => {
      const alerts = screen.getAllByRole('alert');
      expect(alerts[alerts.length - 1]).toHaveTextContent(
        /unable to submit your access request/i,
      );
    });
  });
});
