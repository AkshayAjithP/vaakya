import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminPage } from '../../pages/AdminPage';
import * as api from '../../services/api';

vi.mock('../../services/api', async () => {
  const actual = await vi.importActual<typeof import('../../services/api')>(
    '../../services/api',
  );
  return {
    ...actual,
    fetchAdminSummary: vi.fn(),
    fetchAllowlist: vi.fn(),
    fetchAuditLogs: vi.fn(),
    fetchAdminAccessRequests: vi.fn(),
    approveAdminAccessRequest: vi.fn(),
    rejectAdminAccessRequest: vi.fn(),
  };
});

describe('Admin Requested Entries Tab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.fetchAdminSummary).mockResolvedValue({
      total_approved: 1,
      active_users: 1,
      disabled_users: 0,
      administrators: 1,
      recent_logins_24h: 1,
    });
    vi.mocked(api.fetchAllowlist).mockResolvedValue({
      total: 1,
      items: [],
    });
    vi.mocked(api.fetchAuditLogs).mockResolvedValue({
      total: 0,
      items: [],
    });
  });

  it('shows pending count badge, filters, searches, paginates, approves, and rejects requests', async () => {
    const user = userEvent.setup();

    const pendingItems = [
      {
        id: 'req-1',
        email: 'alice@example.com',
        status: 'pending' as const,
        requested_at: '2026-12-11T10:00:00Z',
        created_at: '2026-12-11T10:00:00Z',
        updated_at: '2026-12-11T10:00:00Z',
      },
      {
        id: 'req-2',
        email: 'bob@example.com',
        status: 'pending' as const,
        requested_at: '2026-12-11T09:00:00Z',
        created_at: '2026-12-11T09:00:00Z',
        updated_at: '2026-12-11T09:00:00Z',
      },
    ];

    vi.mocked(api.fetchAdminAccessRequests).mockResolvedValue({
      items: pendingItems,
      total: 20,
      pending_count: 2,
    });
    vi.mocked(api.approveAdminAccessRequest).mockResolvedValue({
      ...pendingItems[0],
      status: 'approved',
      reviewed_at: '2026-12-11T11:00:00Z',
      reviewed_by_email: 'admin@example.com',
    });
    vi.mocked(api.rejectAdminAccessRequest).mockResolvedValue({
      ...pendingItems[1],
      status: 'rejected',
      reviewed_at: '2026-12-11T11:05:00Z',
      reviewed_by_email: 'admin@example.com',
      rejection_reason: 'Not eligible',
    });

    render(<AdminPage currentUserEmail="admin@example.com" />);

    // Pending badge shows 2 on Requested Entries tab
    await waitFor(() => {
      expect(screen.getByTestId('pending-requests-badge')).toHaveTextContent('2');
    });

    // Open Requested Entries tab
    await user.click(screen.getByRole('button', { name: /Requested Entries/i }));
    expect(await screen.findByText('alice@example.com')).toBeInTheDocument();
    expect(screen.getByText('bob@example.com')).toBeInTheDocument();

    // Pagination Next -> offset 15
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => {
      expect(api.fetchAdminAccessRequests).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: 'pending', limit: 15, offset: 15 }),
      );
    });

    // Email search
    const searchInput = screen.getByLabelText('Search access requests by email');
    await user.type(searchInput, 'alice');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => {
      expect(api.fetchAdminAccessRequests).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: 'alice', offset: 0 }),
      );
    });

    // Approve Alice with confirmation
    const approveButtons = screen.getAllByRole('button', { name: 'Approve' });
    await user.click(approveButtons[0]);
    expect(screen.getByText(/Approve access for alice@example.com\?/i)).toBeInTheDocument();

    vi.mocked(api.fetchAdminAccessRequests).mockResolvedValue({
      items: [pendingItems[1]],
      total: 1,
      pending_count: 1,
    });
    await user.click(screen.getByRole('button', { name: 'Confirm Approve' }));

    await waitFor(() => {
      expect(api.approveAdminAccessRequest).toHaveBeenCalledWith('req-1');
    });
    await waitFor(() => {
      expect(screen.getByTestId('pending-requests-badge')).toHaveTextContent('1');
    });

    // Reject Bob with reason
    await user.click(screen.getByRole('button', { name: 'Reject' }));
    await user.type(screen.getByLabelText('Rejection reason'), 'Not eligible');

    vi.mocked(api.fetchAdminAccessRequests).mockResolvedValue({
      items: [],
      total: 0,
      pending_count: 0,
    });
    await user.click(screen.getByRole('button', { name: 'Confirm Reject' }));

    await waitFor(() => {
      expect(api.rejectAdminAccessRequest).toHaveBeenCalledWith('req-2', 'Not eligible');
    });
    expect(await screen.findByText('No access requests found')).toBeInTheDocument();

    // Switch to Approved filter -> read-only rows have no Approve/Reject actions
    vi.mocked(api.fetchAdminAccessRequests).mockResolvedValue({
      items: [
        {
          ...pendingItems[0],
          status: 'approved',
          reviewed_at: '2026-12-11T11:00:00Z',
          reviewed_by_email: 'admin@example.com',
        },
      ],
      total: 1,
      pending_count: 0,
    });
    await user.click(screen.getByRole('button', { name: 'Approved' }));
    expect(await screen.findByText('alice@example.com')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument();

    // Error state on All filter
    vi.mocked(api.fetchAdminAccessRequests).mockRejectedValueOnce(
      new api.ApiError('Server failure', 500),
    );
    await user.click(screen.getByRole('button', { name: 'All' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Unable to load access requests/i,
    );
  });
});
