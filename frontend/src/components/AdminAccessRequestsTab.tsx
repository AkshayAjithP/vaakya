import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  MailCheck,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  ApiError,
  approveAdminAccessRequest,
  fetchAdminAccessRequests,
  rejectAdminAccessRequest,
} from '../services/api';
import type { AccessRequestItem, AccessRequestStatus } from '../types/writing';

type StatusFilter = AccessRequestStatus | 'all';

const PAGE_SIZE = 15;

interface AdminAccessRequestsTabProps {
  onRequestsChanged?: (pendingCount: number, refreshAllowlist?: boolean) => void;
}

function formatTimestamp(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString();
}

function mapAdminError(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return 'Your session has expired. Please sign in again.';
    if (err.status === 403) return 'Administrator access is required for this action.';
    if (err.status === 409) return 'This request has already been reviewed.';
    if (err.status === 429) return 'Too many requests. Please wait a moment and try again.';
    if (err.status >= 500) return fallback;
    return err.message;
  }
  return 'Network error. Please check your connection and try again.';
}

export function AdminAccessRequestsTab({
  onRequestsChanged,
}: AdminAccessRequestsTabProps) {
  const [items, setItems] = useState<AccessRequestItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [pendingApprove, setPendingApprove] = useState<AccessRequestItem | null>(null);
  const [pendingReject, setPendingReject] = useState<AccessRequestItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadRequests = useCallback(
    async (refreshAllowlist = false) => {
      try {
        const res = await fetchAdminAccessRequests({
          status: statusFilter === 'all' ? undefined : statusFilter,
          search: appliedSearch || undefined,
          limit: PAGE_SIZE,
          offset,
        });
        setItems(res.items);
        setTotal(res.total);
        setPendingCount(res.pending_count);
        setError(null);
        onRequestsChanged?.(res.pending_count, refreshAllowlist);
      } catch (err) {
        setError(mapAdminError(err, 'Unable to load access requests.'));
      } finally {
        setIsLoading(false);
      }
    },
    [appliedSearch, offset, onRequestsChanged, statusFilter],
  );

  useEffect(() => {
    let active = true;
    fetchAdminAccessRequests({
      status: statusFilter === 'all' ? undefined : statusFilter,
      search: appliedSearch || undefined,
      limit: PAGE_SIZE,
      offset,
    })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setTotal(res.total);
        setPendingCount(res.pending_count);
        setError(null);
        onRequestsChanged?.(res.pending_count, false);
      })
      .catch((err) => {
        if (!active) return;
        setError(mapAdminError(err, 'Unable to load access requests.'));
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [appliedSearch, offset, onRequestsChanged, statusFilter]);

  const handleConfirmApprove = async () => {
    if (!pendingApprove || busyId) return;
    setBusyId(pendingApprove.id);
    setError(null);
    try {
      await approveAdminAccessRequest(pendingApprove.id);
      const email = pendingApprove.email;
      setPendingApprove(null);
      setToast(`Approved access for ${email}.`);
      await loadRequests(true);
    } catch (err) {
      setError(mapAdminError(err, 'Unable to approve access request.'));
      setPendingApprove(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!pendingReject || busyId) return;
    setBusyId(pendingReject.id);
    setError(null);
    try {
      await rejectAdminAccessRequest(pendingReject.id, rejectReason);
      const email = pendingReject.email;
      setPendingReject(null);
      setRejectReason('');
      setToast(`Rejected access request for ${email}.`);
      await loadRequests(false);
    } catch (err) {
      setError(mapAdminError(err, 'Unable to reject access request.'));
      setPendingReject(null);
    } finally {
      setBusyId(null);
    }
  };

  const statusBadge = (status: AccessRequestStatus) => {
    if (status === 'approved') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300">
          <CheckCircle2 className="h-3 w-3" />
          Approved
        </span>
      );
    }
    if (status === 'rejected') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-300">
          <XCircle className="h-3 w-3" />
          Rejected
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-300">
        <Clock className="h-3 w-3" />
        Pending
      </span>
    );
  };

  const filterOptions: { id: StatusFilter; label: string }[] = [
    { id: 'pending', label: `Pending (${pendingCount})` },
    { id: 'approved', label: 'Approved' },
    { id: 'rejected', label: 'Rejected' },
    { id: 'all', label: 'All' },
  ];

  return (
    <div className="space-y-4">
      {toast && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            {toast}
          </span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="rounded p-0.5 text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {pendingApprove && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="approve-request-title"
          className="surface-3d flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/80 px-5 py-4 dark:border-indigo-500/40 dark:bg-indigo-950/40"
        >
          <div className="text-xs text-indigo-950 dark:text-indigo-200">
            <p id="approve-request-title" className="font-semibold">
              Approve access for {pendingApprove.email}?
            </p>
            <p className="mt-0.5 text-indigo-800 dark:text-indigo-300">
              This will add the email to the approved users allowlist so they can sign in with Google.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPendingApprove(null)}
              disabled={busyId !== null}
              className="btn-3d-secondary rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-[#263248] dark:bg-[#111827] dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmApprove()}
              disabled={busyId !== null}
              className="btn-3d-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
            >
              {busyId === pendingApprove.id && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              )}
              Confirm Approve
            </button>
          </div>
        </div>
      )}

      {pendingReject && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reject-request-title"
          className="surface-3d space-y-3 rounded-2xl border border-rose-200 bg-rose-50/80 px-5 py-4 dark:border-rose-800/60 dark:bg-rose-950/40"
        >
          <div className="text-xs text-rose-950 dark:text-rose-200">
            <p id="reject-request-title" className="font-semibold">
              Reject access request for {pendingReject.email}?
            </p>
            <p className="mt-0.5 text-rose-800 dark:text-rose-300">
              Optionally provide a reason (max 500 characters) for internal audit tracking.
            </p>
          </div>
          <textarea
            rows={2}
            maxLength={500}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Optional rejection reason…"
            aria-label="Rejection reason"
            className="w-full rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-rose-400 focus:outline-none dark:border-rose-800/60 dark:bg-[#0D1526] dark:text-[#F1F5F9] dark:placeholder:text-slate-500"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setPendingReject(null);
                setRejectReason('');
              }}
              disabled={busyId !== null}
              className="btn-3d-secondary rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-[#263248] dark:bg-[#111827] dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmReject()}
              disabled={busyId !== null}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {busyId === pendingReject.id && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              )}
              Confirm Reject
            </button>
          </div>
        </div>
      )}

      <section className="surface-3d rounded-2xl border p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {filterOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setStatusFilter(opt.id);
                  setOffset(0);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  statusFilter === opt.id
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-[#263248] dark:bg-[#111827] dark:text-slate-300 dark:hover:bg-[#1C263B]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setOffset(0);
              setAppliedSearch(searchInput.trim());
            }}
            className="flex items-center gap-2"
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search email…"
                aria-label="Search access requests by email"
                className="rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-[#263248] dark:bg-[#0D1526] dark:text-[#F1F5F9] dark:placeholder:text-slate-500"
              />
            </div>
            <button
              type="submit"
              className="btn-3d-secondary rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-[#263248] dark:text-slate-200"
            >
              Search
            </button>
          </form>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-10 text-xs text-slate-500 dark:text-[#94A3B8]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-600 dark:text-indigo-400" />
            Loading access requests…
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center dark:border-[#263248]">
            <MailCheck className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-600" />
            <p className="mt-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              No access requests found
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
              {appliedSearch
                ? 'Try clearing your email search or switching status filters.'
                : 'Requests submitted from the sign-in screen will appear here.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#263248]">
            {items.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-xs font-semibold text-slate-900 dark:text-[#F1F5F9]">
                      {item.email}
                    </span>
                    {statusBadge(item.status)}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                    Requested: {formatTimestamp(item.requested_at)}
                    {item.reviewed_at && (
                      <>
                        {' · '}Reviewed: {formatTimestamp(item.reviewed_at)}
                        {item.reviewed_by_email ? ` by ${item.reviewed_by_email}` : ''}
                      </>
                    )}
                  </p>
                  {item.rejection_reason && (
                    <p className="text-[11px] text-rose-700 dark:text-rose-400">
                      Reason: {item.rejection_reason}
                    </p>
                  )}
                </div>

                {item.status === 'pending' && (
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => {
                        setPendingReject(null);
                        setPendingApprove(item);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-950/80"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => {
                        setPendingApprove(null);
                        setRejectReason('');
                        setPendingReject(item);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-950/80"
                    >
                      <X className="h-3.5 w-3.5" />
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {total > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-600 dark:border-[#263248] dark:text-[#94A3B8]">
            <span>
              Showing {offset + 1}–{Math.min(offset + items.length, total)} of {total}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={offset === 0 || isLoading}
                onClick={() => setOffset((prev) => Math.max(0, prev - PAGE_SIZE))}
                className="btn-3d-secondary rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium disabled:opacity-40 dark:border-[#263248] dark:text-slate-200"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={offset + PAGE_SIZE >= total || isLoading}
                onClick={() => setOffset((prev) => prev + PAGE_SIZE)}
                className="btn-3d-secondary rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium disabled:opacity-40 dark:border-[#263248] dark:text-slate-200"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
