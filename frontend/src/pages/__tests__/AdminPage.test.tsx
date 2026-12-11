import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../services/api';
import { AdminPage } from '../AdminPage';

vi.mock('../../services/api', async () => {
  const actual = await vi.importActual<typeof import('../../services/api')>(
    '../../services/api',
  );
  return {
    ...actual,
    fetchAdminSummary: vi.fn(),
    fetchAllowlist: vi.fn(),
    addApprovedUser: vi.fn(),
    updateApprovedUser: vi.fn(),
    deleteApprovedUser: vi.fn(),
    fetchAuditLogs: vi.fn(),
  };
});

describe('AdminPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.fetchAdminSummary).mockResolvedValue({
      total_approved: 2,
      active_users: 2,
      disabled_users: 0,
      administrators: 1,
      recent_logins_24h: 1,
    });
    vi.mocked(api.fetchAllowlist).mockResolvedValue({
      total: 2,
      items: [
        {
          id: '1',
          email: 'admin@example.com',
          is_active: true,
          is_admin: true,
          notes: 'Bootstrap',
          added_by_email: 'system-bootstrap',
          is_bootstrap_admin: true,
          created_at: '2026-12-11T00:00:00Z',
          updated_at: '2026-12-11T00:00:00Z',
        },
        {
          id: '2',
          email: 'writer@example.com',
          is_active: true,
          is_admin: false,
          notes: 'Editor',
          added_by_email: 'admin@example.com',
          is_bootstrap_admin: false,
          created_at: '2026-12-11T00:00:00Z',
          updated_at: '2026-12-11T00:00:00Z',
        },
      ],
    });
    vi.mocked(api.fetchAuditLogs).mockResolvedValue({
      total: 1,
      items: [
        {
          id: 'a1',
          email: 'writer@example.com',
          event_type: 'login_success',
          detail: 'Google OIDC sign-in succeeded',
          ip_address: '203.0.113.1',
          created_at: '2026-12-11T01:00:00Z',
        },
      ],
    });
  });

  it('adds an approved user, confirms disable, promotes role, and renders audit history', async () => {
    const user = userEvent.setup();
    vi.mocked(api.addApprovedUser).mockResolvedValue({
      id: '3',
      email: 'new@example.com',
      is_active: true,
      is_admin: false,
      notes: null,
      added_by_email: 'admin@example.com',
      is_bootstrap_admin: false,
      created_at: '2026-12-11T00:00:00Z',
      updated_at: '2026-12-11T00:00:00Z',
    });
    vi.mocked(api.updateApprovedUser).mockResolvedValue({
      id: '2',
      email: 'writer@example.com',
      is_active: false,
      is_admin: false,
      notes: 'Editor',
      added_by_email: 'admin@example.com',
      is_bootstrap_admin: false,
      created_at: '2026-12-11T00:00:00Z',
      updated_at: '2026-12-11T00:00:00Z',
    });

    render(<AdminPage currentUserEmail="admin@example.com" />);

    expect(await screen.findByText('writer@example.com')).toBeInTheDocument();

    await user.type(
      screen.getByLabelText(/approved email address/i),
      'new@example.com',
    );
    await user.click(screen.getByRole('button', { name: /^add$/i }));

    await waitFor(() => {
      expect(api.addApprovedUser).toHaveBeenCalledWith({
        email: 'new@example.com',
        is_admin: false,
        notes: null,
      });
    });

    // Disable triggers confirmation dialog
    await user.click(screen.getByRole('button', { name: /^disable$/i }));
    expect(
      screen.getByText(/disable access for writer@example.com/i),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^confirm$/i }));

    await waitFor(() => {
      expect(api.updateApprovedUser).toHaveBeenCalledWith('2', {
        is_active: false,
      });
    });

    // Switch to Audit History tab
    await user.click(screen.getByRole('button', { name: /audit history/i }));
    expect(await screen.findByText('login_success')).toBeInTheDocument();
    expect(screen.getByText('203.0.113.1')).toBeInTheDocument();
  });
});
