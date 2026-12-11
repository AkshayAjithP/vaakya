import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GoogleSignInGate } from '../../components/GoogleSignInGate';
import * as api from '../../services/api';
import { WritingStudio } from '../WritingStudio';

vi.mock('../../services/api', async () => {
  const actual = await vi.importActual<typeof import('../../services/api')>(
    '../../services/api',
  );
  return {
    ...actual,
    checkHealth: vi.fn(),
    getCurrentUser: vi.fn(),
    fetchPreferences: vi.fn(),
    logoutUser: vi.fn(),
  };
});

describe('Authentication Gate & GoogleSignInGate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.checkHealth).mockResolvedValue({
      status: 'ok',
      app_name: 'Akshara Spudatha',
      version: '0.1.0',
      mode: 'mock',
    });
  });

  it('shows loading state while verifying session, then renders sign-in gate when unauthenticated', async () => {
    let rejectAuth!: (err: unknown) => void;
    vi.mocked(api.getCurrentUser).mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectAuth = reject;
        }),
    );

    render(<WritingStudio />);
    expect(screen.getByText(/verifying session/i)).toBeInTheDocument();

    rejectAuth(new api.ApiError('Authentication required.', 401));

    expect(
      await screen.findByRole('button', { name: /continue with google/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/writing studio/i)).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/password/i)).not.toBeInTheDocument();
  });

  it('displays access_restricted and account_disabled error banners safely', () => {
    const { rerender } = render(
      <GoogleSignInGate externalErrorCode="access_restricted" />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      /access is restricted to approved email addresses/i,
    );

    rerender(<GoogleSignInGate externalErrorCode="account_disabled" />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      /your access has been disabled/i,
    );
  });

  it('shows Admin navigation only for admin users', async () => {
    const user = userEvent.setup();
    vi.mocked(api.fetchPreferences).mockRejectedValue(new Error('none'));

    // Regular user: no Admin nav
    vi.mocked(api.getCurrentUser).mockResolvedValue({
      id: 'u1',
      email: 'writer@example.com',
      full_name: 'Writer',
      role: 'user',
      is_active: true,
      created_at: new Date().toISOString(),
    });

    const { unmount } = render(<WritingStudio />);
    await waitFor(() => {
      expect(screen.getAllByText('Writing Studio').length).toBeGreaterThan(0);
    });
    expect(screen.queryByRole('button', { name: /^admin$/i })).not.toBeInTheDocument();
    unmount();

    // Admin user: Admin nav visible
    vi.mocked(api.getCurrentUser).mockResolvedValue({
      id: 'u2',
      email: 'admin@example.com',
      full_name: 'Admin',
      role: 'admin',
      is_active: true,
      created_at: new Date().toISOString(),
    });

    render(<WritingStudio />);
    const adminNav = await screen.findByRole('button', { name: /^admin$/i });
    expect(adminNav).toBeInTheDocument();
    await user.click(adminNav);
    expect(screen.getByText(/access administration/i)).toBeInTheDocument();
  });

  it('logs out cleanly and returns to Google Sign-In gate', async () => {
    const user = userEvent.setup();
    vi.mocked(api.fetchPreferences).mockRejectedValue(new Error('none'));
    vi.mocked(api.logoutUser).mockResolvedValue({ message: 'Signed out' });
    vi.mocked(api.getCurrentUser).mockResolvedValue({
      id: 'u3',
      email: 'logout@example.com',
      full_name: 'Logout User',
      role: 'user',
      is_active: true,
      created_at: new Date().toISOString(),
    });

    render(<WritingStudio />);
    await waitFor(() => {
      expect(screen.getAllByText('Writing Studio').length).toBeGreaterThan(0);
    });

    const signOutButtons = screen.getAllByRole('button', { name: /sign out/i });
    await user.click(signOutButtons[0]);

    expect(
      await screen.findByRole('button', { name: /continue with google/i }),
    ).toBeInTheDocument();
  });
});
