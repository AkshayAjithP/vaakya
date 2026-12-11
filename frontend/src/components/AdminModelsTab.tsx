import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  Edit3,
  Loader2,
  Plus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  ApiError,
  createAdminModel,
  deleteAdminModel,
  fetchAdminModels,
  updateAdminModel,
} from '../services/api';
import type { AIModelAdminItem } from '../types/writing';

interface AdminModelsTabProps {
  onModelsChanged?: () => void;
}

export function AdminModelsTab({ onModelsChanged }: AdminModelsTabProps) {
  const [models, setModels] = useState<AIModelAdminItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Add / Edit modal state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingModel, setEditingModel] = useState<AIModelAdminItem | null>(null);
  const [modelIdInput, setModelIdInput] = useState('');
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [providerInput, setProviderInput] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  const [isEnabledInput, setIsEnabledInput] = useState(true);
  const [isDefaultInput, setIsDefaultInput] = useState(false);
  const [sortOrderInput, setSortOrderInput] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Delete confirmation state
  const [pendingDelete, setPendingDelete] = useState<AIModelAdminItem | null>(null);

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 2500);
  };

  const reloadModels = async () => {
    try {
      const res = await fetchAdminModels();
      setModels(res.items);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load AI models.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetchAdminModels()
      .then((res) => {
        if (!active) return;
        setModels(res.items);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof ApiError ? err.message : 'Unable to load AI models.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const openAddDialog = () => {
    setEditingModel(null);
    setModelIdInput('');
    setDisplayNameInput('');
    setProviderInput('');
    setDescriptionInput('');
    setIsEnabledInput(true);
    setIsDefaultInput(false);
    setSortOrderInput(models.length);
    setError(null);
    setDialogOpen(true);
  };

  const openEditDialog = (item: AIModelAdminItem) => {
    setEditingModel(item);
    setModelIdInput(item.model_id);
    setDisplayNameInput(item.display_name);
    setProviderInput(item.provider);
    setDescriptionInput(item.description ?? '');
    setIsEnabledInput(item.is_enabled);
    setIsDefaultInput(item.is_default);
    setSortOrderInput(item.sort_order);
    setError(null);
    setDialogOpen(true);
  };

  const handleSaveModel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    try {
      if (editingModel) {
        await updateAdminModel(editingModel.id, {
          display_name: displayNameInput.trim(),
          provider: providerInput.trim(),
          description: descriptionInput.trim() || null,
          is_enabled: isEnabledInput,
          is_default: isDefaultInput,
          sort_order: Number(sortOrderInput) || 0,
        });
        showToast(`Updated ${displayNameInput.trim()}`);
      } else {
        await createAdminModel({
          model_id: modelIdInput.trim(),
          display_name: displayNameInput.trim(),
          provider: providerInput.trim(),
          description: descriptionInput.trim() || null,
          is_enabled: isEnabledInput,
          is_default: isDefaultInput,
          sort_order: Number(sortOrderInput) || 0,
        });
        showToast(`Added ${displayNameInput.trim()}`);
      }
      setDialogOpen(false);
      await reloadModels();
      onModelsChanged?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save AI model.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuickUpdate = async (
    item: AIModelAdminItem,
    payload: { is_enabled?: boolean; is_default?: boolean },
    successMsg: string,
  ) => {
    if (busyId) return;
    setBusyId(item.id);
    setError(null);
    try {
      await updateAdminModel(item.id, payload);
      await reloadModels();
      onModelsChanged?.();
      showToast(successMsg);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update model.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete || busyId) return;
    setBusyId(pendingDelete.id);
    setError(null);
    try {
      await deleteAdminModel(pendingDelete.id);
      const removedName = pendingDelete.display_name;
      setPendingDelete(null);
      await reloadModels();
      onModelsChanged?.();
      showToast(`Removed ${removedName}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete model.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {toast && (
        <div
          role="status"
          className="surface-3d animate-surface-in flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-2.5 text-xs font-medium text-emerald-800"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{toast}</span>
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

      {pendingDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-model-title"
          className="surface-3d animate-surface-in flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-5 py-4 dark:border-amber-700/60 dark:bg-amber-950/40"
        >
          <div className="text-xs text-amber-900 dark:text-amber-200">
            <p id="delete-model-title" className="font-semibold">
              Remove {pendingDelete.display_name} ({pendingDelete.model_id})?
            </p>
            <p className="mt-0.5 text-amber-800 dark:text-amber-300">
              Users who selected this model will automatically fall back to the
              system default model. Historical usage records are preserved.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPendingDelete(null)}
              className="btn-3d-secondary rounded-lg px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmDelete()}
              disabled={busyId === pendingDelete.id}
              className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-rose-700 disabled:opacity-50"
            >
              Confirm Delete
            </button>
          </div>
        </div>
      )}

      <section className="surface-3d rounded-2xl border">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5 dark:border-[#263248]">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                Registered OpenRouter AI Models
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                Control which models users can select and set the system default.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={openAddDialog}
            className="btn-3d-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Model
          </button>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-10 text-xs text-slate-500 dark:text-[#94A3B8]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-600 dark:text-indigo-400" />
            Loading AI models…
          </div>
        ) : models.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
            No AI models registered yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#263248] dark:bg-[#0D1526]/70 dark:text-[#94A3B8]">
                <tr>
                  <th className="px-5 py-3">Model</th>
                  <th className="px-4 py-3">Provider</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#263248]">
                {models.map((item) => {
                  const isBusy = busyId === item.id;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/50 dark:hover:bg-[#1C263B]/40">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-[#F1F5F9]">
                          <span>{item.display_name}</span>
                          {item.is_default && (
                            <span className="badge-3d inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-950/70 dark:text-indigo-300">
                              <Star className="h-2.5 w-2.5 fill-indigo-600 dark:fill-indigo-400" />
                              Default
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 dark:text-[#94A3B8]">
                          {item.model_id}
                        </div>
                        {item.description && (
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                            {item.description}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{item.provider}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            item.is_enabled
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-[#0D1526] dark:text-[#94A3B8]'
                          }`}
                        >
                          {item.is_enabled ? 'Enabled' : 'Disabled'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-500 dark:text-[#94A3B8]">{item.sort_order}</td>
                      <td className="px-4 py-3 text-slate-500 dark:text-[#94A3B8]">
                        {new Date(item.created_at).toLocaleDateString()}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex justify-end gap-1.5">
                          {!item.is_default && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleQuickUpdate(
                                  item,
                                  { is_default: true, is_enabled: true },
                                  `${item.display_name} is now the default model`,
                                )
                              }
                              className="btn-3d-secondary rounded-lg px-2.5 py-1 text-[11px] font-medium text-indigo-700 disabled:opacity-50 dark:text-indigo-300"
                            >
                              Set Default
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleQuickUpdate(
                                item,
                                { is_enabled: !item.is_enabled },
                                `${item.display_name} ${item.is_enabled ? 'disabled' : 'enabled'}`,
                              )
                            }
                            className="btn-3d-secondary rounded-lg px-2.5 py-1 text-[11px] font-medium text-slate-700 disabled:opacity-50 dark:text-slate-200"
                          >
                            {item.is_enabled ? 'Disable' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`Edit ${item.display_name}`}
                            onClick={() => openEditDialog(item)}
                            className="btn-3d-secondary rounded-lg p-1.5 text-slate-600 dark:text-slate-300"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`Delete ${item.display_name}`}
                            onClick={() => setPendingDelete(item)}
                            className="rounded-lg border border-rose-200 bg-rose-50/60 p-1.5 text-rose-600 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-950/70"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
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

      {dialogOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="model-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px] dark:bg-slate-950/70"
        >
          <form
            onSubmit={(e) => void handleSaveModel(e)}
            className="surface-3d animate-surface-in w-full max-w-md rounded-2xl border p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 id="model-dialog-title" className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                {editingModel ? 'Edit AI Model' : 'Add AI Model'}
              </h3>
              <button
                type="button"
                onClick={() => setDialogOpen(false)}
                aria-label="Close model dialog"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:text-slate-500 dark:hover:bg-[#1C263B] dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label htmlFor="model-id-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                OpenRouter Model ID
              </label>
              <input
                id="model-id-input"
                type="text"
                required
                disabled={Boolean(editingModel)}
                value={modelIdInput}
                onChange={(e) => setModelIdInput(e.target.value)}
                placeholder="openai/gpt-4o-mini"
                className="inset-3d mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 disabled:bg-slate-100 dark:border-[#263248] dark:text-[#F1F5F9] dark:placeholder:text-slate-500 dark:disabled:bg-[#0B1120] dark:disabled:text-slate-500"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="model-name-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Display Name
                </label>
                <input
                  id="model-name-input"
                  type="text"
                  required
                  value={displayNameInput}
                  onChange={(e) => setDisplayNameInput(e.target.value)}
                  placeholder="GPT-4o Mini"
                  className="inset-3d mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 dark:border-[#263248] dark:text-[#F1F5F9] dark:placeholder:text-slate-500"
                />
              </div>
              <div>
                <label htmlFor="model-provider-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Provider
                </label>
                <input
                  id="model-provider-input"
                  type="text"
                  required
                  value={providerInput}
                  onChange={(e) => setProviderInput(e.target.value)}
                  placeholder="OpenAI"
                  className="inset-3d mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 dark:border-[#263248] dark:text-[#F1F5F9] dark:placeholder:text-slate-500"
                />
              </div>
            </div>

            <div>
              <label htmlFor="model-desc-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Description
              </label>
              <input
                id="model-desc-input"
                type="text"
                value={descriptionInput}
                onChange={(e) => setDescriptionInput(e.target.value)}
                placeholder="Fast, high-accuracy writing model"
                className="inset-3d mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 dark:border-[#263248] dark:text-[#F1F5F9] dark:placeholder:text-slate-500"
              />
            </div>

            <div className="grid grid-cols-3 items-center gap-3">
              <div>
                <label htmlFor="model-sort-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Sort Order
                </label>
                <input
                  id="model-sort-input"
                  type="number"
                  min={0}
                  value={sortOrderInput}
                  onChange={(e) => setSortOrderInput(Number(e.target.value))}
                  className="inset-3d mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-slate-800 dark:border-[#263248] dark:text-[#F1F5F9]"
                />
              </div>
              <label className="mt-4 inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={isEnabledInput}
                  onChange={(e) => setIsEnabledInput(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 dark:border-[#263248] dark:bg-[#0D1526]"
                />
                Enabled
              </label>
              <label className="mt-4 inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={isDefaultInput}
                  onChange={(e) => {
                    setIsDefaultInput(e.target.checked);
                    if (e.target.checked) setIsEnabledInput(true);
                  }}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 dark:border-[#263248] dark:bg-[#0D1526]"
                />
                Default
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDialogOpen(false)}
                className="btn-3d-secondary rounded-xl px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="btn-3d-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
              >
                {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {editingModel ? 'Save Changes' : 'Create Model'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
