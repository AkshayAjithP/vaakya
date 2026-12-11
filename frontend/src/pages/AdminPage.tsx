import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  History,
  Loader2,
  MailPlus,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AdminAccessRequestsTab } from '../components/AdminAccessRequestsTab';
import { AdminModelsTab } from '../components/AdminModelsTab';
import {
  addApprovedUser,
  ApiError,
  deleteApprovedUser,
  fetchAdminAccessRequests,
  fetchAdminSummary,
  fetchAllowlist,
  fetchAuditLogs,
  updateApprovedUser,
} from '../services/api';
import type {
  AdminSummary,
  ApprovedUserItem,
  AuthAuditLogItem,
} from '../types/writing';

type AdminTab = 'allowlist' | 'requests' | 'models' | 'audit';

interface PendingConfirm {
  action: 'disable' | 'demote' | 'remove';
  entry: ApprovedUserItem;
}

const PAGE_SIZE = 15;

export function AdminPage({
  currentUserEmail,
  onModelsChanged,
}: {
  currentUserEmail: string;
  onModelsChanged?: () => void;
}) {
  const [activeTab, setActiveTab] = useState<AdminTab>(() => {
    const param = new URLSearchParams(window.location.search).get('admin_tab');
    return param === 'requests' ? 'requests' : 'allowlist';
  });
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [allowlist, setAllowlist] = useState<ApprovedUserItem[]>([]);
  const [allowlistTotal, setAllowlistTotal] = useState(0);
  const [pendingRequestsCount, setPendingRequestsCount] = useState(0);
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add user form
  const [newEmail, setNewEmail] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [newIsAdmin, setNewIsAdmin] = useState(false);
  const [isAdding, setIsAdding] = useState(false);

  // Confirmation modal/banner
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Audit logs
  const [auditLogs, setAuditLogs] = useState<AuthAuditLogItem[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditEmailFilter, setAuditEmailFilter] = useState('');
  const [auditEventFilter, setAuditEventFilter] = useState('');
  const [auditOffset, setAuditOffset] = useState(0);
  const [auditLoading, setAuditLoading] = useState(false);

  const loadAllowlistAndSummary = useCallback(async () => {
    setError(null);
    try {
      const [sumRes, listRes, reqRes] = await Promise.all([
        fetchAdminSummary(),
        fetchAllowlist({ search: search.trim() || undefined, limit: 50, offset: 0 }),
        fetchAdminAccessRequests({ status: 'pending', limit: 1, offset: 0 }).catch(
          () => null,
        ),
      ]);
      setSummary(sumRes);
      setAllowlist(listRes.items);
      setAllowlistTotal(listRes.total);
      if (reqRes) {
        setPendingRequestsCount(reqRes.pending_count);
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to load admin data.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [search]);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchAdminSummary(),
      fetchAllowlist({ search: search.trim() || undefined, limit: 50, offset: 0 }),
      fetchAdminAccessRequests({ status: 'pending', limit: 1, offset: 0 }).catch(
        () => null,
      ),
    ])
      .then(([sumRes, listRes, reqRes]) => {
        if (!active) return;
        setSummary(sumRes);
        setAllowlist(listRes.items);
        setAllowlistTotal(listRes.total);
        if (reqRes) {
          setPendingRequestsCount(reqRes.pending_count);
        }
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError ? err.message : 'Unable to load admin data.',
        );
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [search]);

  useEffect(() => {
    if (activeTab !== 'audit') return;
    let active = true;
    fetchAuditLogs({
      email: auditEmailFilter.trim() || undefined,
      event_type: auditEventFilter || undefined,
      limit: PAGE_SIZE,
      offset: auditOffset,
    })
      .then((res) => {
        if (!active) return;
        setAuditLogs(res.items);
        setAuditTotal(res.total);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError ? err.message : 'Unable to load audit logs.',
        );
      })
      .finally(() => {
        if (active) setAuditLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeTab, auditEmailFilter, auditEventFilter, auditOffset]);

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newEmail.trim().toLowerCase();
    if (!cleaned || isAdding) return;

    setIsAdding(true);
    setError(null);
    try {
      await addApprovedUser({
        email: cleaned,
        is_admin: newIsAdmin,
        notes: newNotes.trim() || null,
      });
      setNewEmail('');
      setNewNotes('');
      setNewIsAdmin(false);
      await loadAllowlistAndSummary();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to add approved user.',
      );
    } finally {
      setIsAdding(false);
    }
  };

  const executeUpdate = async (
    entry: ApprovedUserItem,
    payload: { is_active?: boolean; is_admin?: boolean },
  ) => {
    setBusyId(entry.id);
    setError(null);
    try {
      await updateApprovedUser(entry.id, payload);
      setPendingConfirm(null);
      await loadAllowlistAndSummary();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to update user access.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const executeDelete = async (entry: ApprovedUserItem) => {
    setBusyId(entry.id);
    setError(null);
    try {
      await deleteApprovedUser(entry.id);
      setPendingConfirm(null);
      await loadAllowlistAndSummary();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to remove user.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmAction = async () => {
    if (!pendingConfirm) return;
    if (pendingConfirm.action === 'disable') {
      await executeUpdate(pendingConfirm.entry, { is_active: false });
    } else if (pendingConfirm.action === 'demote') {
      await executeUpdate(pendingConfirm.entry, { is_admin: false });
    } else {
      await executeDelete(pendingConfirm.entry);
    }
  };

  return (
    <div className="space-y-6">
      {summary && (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="surface-3d rounded-2xl border p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
              <Users className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              Total Approved
            </div>
            <p className="mt-1.5 text-2xl font-semibold text-slate-900 dark:text-[#F1F5F9]">
              {summary.total_approved}
            </p>
          </div>
          <div className="surface-3d rounded-2xl border p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
              <UserCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Active Users
            </div>
            <p className="mt-1.5 text-2xl font-semibold text-slate-900 dark:text-[#F1F5F9]">
              {summary.active_users}
            </p>
          </div>
          <div className="surface-3d rounded-2xl border p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
              <UserX className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
              Disabled Users
            </div>
            <p className="mt-1.5 text-2xl font-semibold text-slate-900 dark:text-[#F1F5F9]">
              {summary.disabled_users}
            </p>
          </div>
          <div className="surface-3d rounded-2xl border p-4">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
              <ShieldCheck className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              Administrators
            </div>
            <p className="mt-1.5 text-2xl font-semibold text-slate-900 dark:text-[#F1F5F9]">
              {summary.administrators}
            </p>
          </div>
        </section>
      )}

      <div className="inset-3d inline-flex flex-wrap rounded-xl border border-slate-200/80 p-1 dark:border-[#263248]">
        <button
          type="button"
          onClick={() => setActiveTab('allowlist')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            activeTab === 'allowlist'
              ? 'btn-3d-primary text-white'
              : 'text-slate-600 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]'
          }`}
        >
          <Shield className="h-3.5 w-3.5" />
          Approved Users ({allowlistTotal})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('requests')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            activeTab === 'requests'
              ? 'btn-3d-primary text-white'
              : 'text-slate-600 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]'
          }`}
        >
          <MailPlus className="h-3.5 w-3.5" />
          <span>Requested Entries</span>
          <span
            data-testid="pending-requests-badge"
            className={`rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
              activeTab === 'requests'
                ? 'bg-white/20 text-white'
                : pendingRequestsCount > 0
                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                  : 'bg-slate-100 text-slate-600 dark:bg-[#111827] dark:text-[#94A3B8]'
            }`}
          >
            {pendingRequestsCount}
            <span className="sr-only"> pending requests</span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('models')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            activeTab === 'models'
              ? 'btn-3d-primary text-white'
              : 'text-slate-600 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]'
          }`}
        >
          <Cpu className="h-3.5 w-3.5" />
          AI Models
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('audit')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            activeTab === 'audit'
              ? 'btn-3d-primary text-white'
              : 'text-slate-600 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]'
          }`}
        >
          <History className="h-3.5 w-3.5" />
          Audit History
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {pendingConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-action-title"
          className="surface-3d animate-surface-in flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-5 py-4 dark:border-amber-700/60 dark:bg-amber-950/40"
        >
          <div className="text-xs text-amber-900 dark:text-amber-200">
            <p id="confirm-action-title" className="font-semibold">
              {pendingConfirm.action === 'disable' &&
                `Disable access for ${pendingConfirm.entry.email}?`}
              {pendingConfirm.action === 'demote' &&
                `Remove administrator role from ${pendingConfirm.entry.email}?`}
              {pendingConfirm.action === 'remove' &&
                `Remove ${pendingConfirm.entry.email} from the allowlist?`}
            </p>
            <p className="mt-0.5 text-amber-800 dark:text-amber-300">
              {pendingConfirm.action === 'demote'
                ? 'This user will lose access to the Admin dashboard.'
                : 'All active sessions for this user will be revoked immediately.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPendingConfirm(null)}
              className="btn-3d-secondary rounded-lg px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmAction()}
              disabled={busyId === pendingConfirm.entry.id}
              className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-rose-700 disabled:opacity-50"
            >
              Confirm
            </button>
          </div>
        </div>
      )}

      {activeTab === 'models' ? (
        <AdminModelsTab onModelsChanged={onModelsChanged} />
      ) : activeTab === 'requests' ? (
        <AdminAccessRequestsTab
          onRequestsChanged={(count, refreshAllowlist) => {
            setPendingRequestsCount(count);
            if (refreshAllowlist) {
              void loadAllowlistAndSummary();
            }
          }}
        />
      ) : activeTab === 'allowlist' ? (
        <div className="space-y-5">
          <form
            onSubmit={(e) => void handleAddUser(e)}
            className="surface-3d rounded-2xl border p-5"
          >
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
              Add Approved Email
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
              Approved users can sign in with their matching Google account.
            </p>

            <div className="mt-4 grid gap-3 sm:grid-cols-12">
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="colleague@company.com"
                aria-label="Approved email address"
                className="inset-3d rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none sm:col-span-5 dark:border-[#263248] dark:text-[#F1F5F9] dark:placeholder:text-slate-500 dark:focus:border-indigo-500"
              />
              <input
                type="text"
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="Optional notes"
                aria-label="Notes"
                maxLength={255}
                className="inset-3d rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none sm:col-span-4 dark:border-[#263248] dark:text-[#F1F5F9] dark:placeholder:text-slate-500 dark:focus:border-indigo-500"
              />
              <div className="flex items-center justify-between gap-2 sm:col-span-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={newIsAdmin}
                    onChange={(e) => setNewIsAdmin(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 dark:border-[#263248] dark:bg-[#0D1526]"
                  />
                  Admin
                </label>
                <button
                  type="submit"
                  disabled={isAdding || !newEmail.trim()}
                  className="btn-3d-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {isAdding ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  Add
                </button>
              </div>
            </div>
          </form>

          <section className="surface-3d rounded-2xl border">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5 dark:border-[#263248]">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                Allowlist Entries
              </h2>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter by email..."
                  aria-label="Filter approved users"
                  className="inset-3d w-full rounded-xl border border-slate-200 py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none dark:border-[#263248] dark:text-[#F1F5F9] dark:placeholder:text-slate-500 dark:focus:border-indigo-500"
                />
              </div>
            </div>

            {isLoading ? (
              <div className="flex items-center justify-center py-10 text-xs text-slate-500 dark:text-[#94A3B8]">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-600 dark:text-indigo-400" />
                Loading allowlist…
              </div>
            ) : allowlist.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
                No approved users match your filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#263248] dark:bg-[#0D1526]/70 dark:text-[#94A3B8]">
                    <tr>
                      <th className="px-5 py-3">Email</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Added</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#263248]">
                    {allowlist.map((entry) => {
                      const isProtected =
                        entry.is_bootstrap_admin ||
                        entry.email === currentUserEmail.toLowerCase();
                      const isBusy = busyId === entry.id;
                      return (
                        <tr key={entry.id} className="hover:bg-slate-50/50 dark:hover:bg-[#1C263B]/40">
                          <td className="px-5 py-3">
                            <div className="font-medium text-slate-900 dark:text-[#F1F5F9]">
                              {entry.email}
                            </div>
                            {entry.notes && (
                              <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                                {entry.notes}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`badge-3d inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                                entry.is_admin
                                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-950/70 dark:text-indigo-300'
                                  : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-[#263248] dark:bg-[#0D1526] dark:text-[#94A3B8]'
                              }`}
                            >
                              {entry.is_bootstrap_admin
                                ? 'Bootstrap Admin'
                                : entry.is_admin
                                  ? 'Admin'
                                  : 'User'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                entry.is_active
                                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                  : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                              }`}
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              {entry.is_active ? 'Active' : 'Disabled'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-slate-500 dark:text-[#94A3B8]">
                            {new Date(entry.created_at).toLocaleDateString()}
                          </td>
                          <td className="px-5 py-3">
                            <div className="flex justify-end gap-1.5">
                              {!isProtected && (
                                <>
                                  {entry.is_active ? (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() =>
                                        setPendingConfirm({
                                          action: 'disable',
                                          entry,
                                        })
                                      }
                                      className="btn-3d-secondary rounded-lg px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                                    >
                                      Disable
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() =>
                                        void executeUpdate(entry, {
                                          is_active: true,
                                        })
                                      }
                                      className="btn-3d-secondary rounded-lg px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300"
                                    >
                                      Enable
                                    </button>
                                  )}

                                  {entry.is_admin ? (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() =>
                                        setPendingConfirm({
                                          action: 'demote',
                                          entry,
                                        })
                                      }
                                      className="btn-3d-secondary rounded-lg px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                                    >
                                      Demote
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() =>
                                        void executeUpdate(entry, {
                                          is_admin: true,
                                        })
                                      }
                                      className="btn-3d-secondary rounded-lg px-2.5 py-1 text-[11px] font-medium text-indigo-700 dark:text-indigo-300"
                                    >
                                      Make Admin
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    aria-label={`Remove ${entry.email}`}
                                    onClick={() =>
                                      setPendingConfirm({
                                        action: 'remove',
                                        entry,
                                      })
                                    }
                                    className="rounded-lg border border-rose-200 bg-rose-50/60 p-1 text-rose-600 hover:bg-rose-100 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-950/70"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : (
        <section className="surface-3d rounded-2xl border">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5 dark:border-[#263248]">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
              Authentication Audit History
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={auditEmailFilter}
                onChange={(e) => {
                  setAuditEmailFilter(e.target.value);
                  setAuditOffset(0);
                }}
                placeholder="Filter by email..."
                aria-label="Filter audit logs by email"
                className="inset-3d rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none dark:border-[#263248] dark:text-[#F1F5F9] dark:placeholder:text-slate-500 dark:focus:border-indigo-500"
              />
              <select
                value={auditEventFilter}
                onChange={(e) => {
                  setAuditEventFilter(e.target.value);
                  setAuditOffset(0);
                }}
                aria-label="Filter audit logs by event"
                className="inset-3d rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 focus:border-indigo-400 focus:outline-none dark:border-[#263248] dark:bg-[#0D1526] dark:text-[#F1F5F9]"
              >
                <option value="">All events</option>
                <option value="login_success">Login success</option>
                <option value="login_denied_not_allowlisted">
                  Denied (not allowlisted)
                </option>
                <option value="login_denied_disabled">Denied (disabled)</option>
                <option value="session_revoked">Session revoked</option>
                <option value="admin_allowlist_add">Allowlist added</option>
                <option value="admin_allowlist_disable">
                  Allowlist disabled
                </option>
                <option value="admin_allowlist_remove">Allowlist removed</option>
              </select>
            </div>
          </div>

          {auditLoading ? (
            <div className="flex items-center justify-center py-10 text-xs text-slate-500 dark:text-[#94A3B8]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-600 dark:text-indigo-400" />
              Loading audit history…
            </div>
          ) : auditLogs.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
              No audit events recorded yet.
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#263248] dark:bg-[#0D1526]/70 dark:text-[#94A3B8]">
                    <tr>
                      <th className="px-5 py-3">Time</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Event</th>
                      <th className="px-4 py-3">Detail</th>
                      <th className="px-5 py-3">IP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#263248]">
                    {auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/50 dark:hover:bg-[#1C263B]/40">
                        <td className="whitespace-nowrap px-5 py-3 text-slate-500 dark:text-[#94A3B8]">
                          {new Date(log.created_at).toLocaleString()}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900 dark:text-[#F1F5F9]">
                          {log.email}
                        </td>
                        <td className="px-4 py-3">
                          <span className="badge-3d rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-[#263248] dark:bg-[#0D1526] dark:text-slate-300">
                            {log.event_type}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-[#94A3B8]">
                          {log.detail || '—'}
                        </td>
                        <td className="px-5 py-3 text-slate-500 dark:text-[#94A3B8]">
                          {log.ip_address || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-500 dark:border-[#263248] dark:text-[#94A3B8]">
                <span>
                  Showing {auditOffset + 1}–
                  {Math.min(auditOffset + PAGE_SIZE, auditTotal)} of {auditTotal}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={auditOffset === 0}
                    onClick={() =>
                      setAuditOffset((prev) => Math.max(0, prev - PAGE_SIZE))
                    }
                    className="btn-3d-secondary rounded-lg px-3 py-1 font-medium text-slate-700 disabled:opacity-40 dark:text-slate-200"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={auditOffset + PAGE_SIZE >= auditTotal}
                    onClick={() => setAuditOffset((prev) => prev + PAGE_SIZE)}
                    className="btn-3d-secondary rounded-lg px-3 py-1 font-medium text-slate-700 disabled:opacity-40 dark:text-slate-200"
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
