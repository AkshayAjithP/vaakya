import {
  Check,
  Clock,
  Copy,
  Loader2,
  Search,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useCopyToClipboard } from '../hooks/useCopyToClipboard';
import {
  ApiError,
  deleteHistoryRecord,
  fetchHistory,
} from '../services/api';
import type { HistoryEntry } from '../types/writing';

interface HistoryPageProps {
  isAuthenticated: boolean;
  onOpenAuth: () => void;
}

const OPERATION_OPTIONS = [
  { value: '', label: 'All Operations' },
  { value: 'grammar_correction', label: 'Grammar Correction' },
  { value: 'rephrase', label: 'Rephrase' },
  { value: 'shorten', label: 'Shorten' },
  { value: 'expand', label: 'Expand' },
  { value: 'improve_clarity', label: 'Improve Clarity' },
  { value: 'custom', label: 'Custom Instructions' },
  { value: 'explain', label: 'Explain Corrections' },
];

export function HistoryPage({ isAuthenticated, onOpenAuth }: HistoryPageProps) {
  const [items, setItems] = useState<HistoryEntry[]>([]);
  const [selected, setSelected] = useState<HistoryEntry | null>(null);
  const [search, setSearch] = useState('');
  const [operation, setOperation] = useState('');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const { copiedKey, copyText } = useCopyToClipboard();

  const loadHistory = useCallback(async () => {
    if (!isAuthenticated) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetchHistory({
        search: search.trim() || undefined,
        operation: operation || undefined,
        sort,
      });
      setItems(res.items);
      setSelected((prev) =>
        prev ? res.items.find((i) => i.id === prev.id) ?? res.items[0] ?? null : res.items[0] ?? null,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load history.');
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated, search, operation, sort]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void loadHistory();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isAuthenticated, loadHistory]);

  const handleDelete = async (id: string) => {
    try {
      await deleteHistoryRecord(id);
      setConfirmDeleteId(null);
      setItems((prev) => prev.filter((item) => item.id !== id));
      if (selected?.id === id) {
        setSelected(null);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete record.');
    }
  };

  if (!isAuthenticated) {
    return (
      <section className="surface-3d rounded-xl border border-dashed border-[#D9C9B5] p-10 text-center dark:border-[#263248] dark:bg-[#111827]">
        <Clock className="mx-auto h-8 w-8 text-slate-400 dark:text-slate-500" />
        <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-[#F1F5F9]">
          Sign in to view your Correction History
        </h2>
        <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-[#94A3B8]">
          Every grammar correction, tone rewrite, transformation, and explanation you run while signed in is saved privately to your account.
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="mt-4 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
        >
          Sign In / Create Account
        </button>
      </section>
    );
  }

  return (
    <div className="space-y-5">
      <section className="surface-3d flex flex-wrap items-center gap-3 rounded-2xl border p-4">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400 dark:text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by original text…"
            className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-[#263248] dark:bg-[#0D1526] dark:text-[#F1F5F9] dark:placeholder:text-slate-500"
          />
        </div>

        <select
          value={operation}
          onChange={(e) => setOperation(e.target.value)}
          aria-label="Filter by operation"
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-[#263248] dark:bg-[#0D1526] dark:text-[#F1F5F9]"
        >
          {OPERATION_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as 'newest' | 'oldest')}
          aria-label="Sort order"
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-[#263248] dark:bg-[#0D1526] dark:text-[#F1F5F9]"
        >
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
        </select>
      </section>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center py-12 text-xs text-slate-500 dark:text-[#94A3B8]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading history…
        </div>
      ) : items.length === 0 ? (
        <div className="surface-3d rounded-xl border border-dashed border-[#D9C9B5] px-6 py-12 text-center text-xs font-medium text-[#002D37] dark:border-[#263248] dark:bg-[#111827] dark:text-[#94A3B8]">
          No history records match your current filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-2.5 lg:col-span-5">
            {items.map((item) => {
              const isSelected = selected?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelected(item)}
                  className={`surface-3d surface-3d-interactive w-full rounded-2xl border p-4 text-left ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50/40 ring-1 ring-indigo-500/20 dark:border-indigo-500/70 dark:bg-indigo-950/40 dark:ring-indigo-400/20'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-[#0D1526] dark:text-slate-300 dark:ring-1 dark:ring-[#263248]">
                      {item.operation.replace('_', ' ')}
                    </span>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500">
                      {new Date(item.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                    {item.original_text}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7">
            {selected && (
              <div className="surface-3d animate-surface-in rounded-2xl border p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-[#263248]">
                  <div>
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300 dark:ring-1 dark:ring-indigo-500/30">
                      {selected.operation.replace('_', ' ')}
                    </span>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      Model: {selected.model_used}
                      {selected.total_tokens ? ` · ${selected.total_tokens} tokens` : ''}
                    </p>
                  </div>

                  {confirmDeleteId === selected.id ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleDelete(selected.id)}
                        className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-700"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50 dark:border-[#263248] dark:text-[#94A3B8] dark:hover:bg-[#1C263B]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selected.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-rose-600 hover:bg-rose-50 dark:border-[#263248] dark:text-rose-400 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  )}
                </div>

                <div className="mt-4 space-y-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      Original Input
                    </p>
                    <p className="mt-1 whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-800 dark:bg-[#0D1526] dark:text-slate-200">
                      {selected.original_text}
                    </p>
                  </div>

                  {selected.instructions && (
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        Custom Instructions
                      </p>
                      <p className="mt-1 rounded-xl bg-indigo-50/50 p-3 text-xs text-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200">
                        {selected.instructions}
                      </p>
                    </div>
                  )}

                  {selected.grammar_only && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/30 p-3.5 dark:border-emerald-800/60 dark:bg-emerald-950/30">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-300">
                          Grammar Only
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(`hist-go-${selected.id}`, selected.grammar_only!)
                          }
                          className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
                        >
                          {copiedKey === `hist-go-${selected.id}` ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" /> Copy
                            </>
                          )}
                        </button>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                        {selected.grammar_only}
                      </p>
                    </div>
                  )}

                  {selected.tone_results?.map((tone) => (
                    <div
                      key={tone.tone}
                      className="rounded-xl border border-slate-200 p-3.5 dark:border-[#263248] dark:bg-[#0D1526]/60"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-900 dark:text-[#F1F5F9]">
                          {tone.label}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(
                              `hist-${selected.id}-${tone.tone}`,
                              tone.corrected_text,
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
                        >
                          {copiedKey === `hist-${selected.id}-${tone.tone}` ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" /> Copy
                            </>
                          )}
                        </button>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                        {tone.corrected_text}
                      </p>
                    </div>
                  ))}

                  {selected.results?.map((res, idx) => {
                    const text =
                      typeof res.text === 'string'
                        ? res.text
                        : typeof res.explanation === 'string'
                          ? `${res.original ?? ''} → ${res.corrected ?? ''}: ${res.explanation}`
                          : JSON.stringify(res);
                    const copyId = `hist-res-${selected.id}-${idx}`;
                    return (
                      <div
                        key={copyId}
                        className="rounded-xl border border-slate-200 p-3.5 dark:border-[#263248] dark:bg-[#0D1526]/60"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-900 dark:text-[#F1F5F9]">
                            {selected.operation === 'explain'
                              ? String(res.category ?? `Explanation ${idx + 1}`)
                              : `Alternative ${idx + 1}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => void copyText(copyId, text)}
                            className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
                          >
                            {copiedKey === copyId ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" /> Copy
                              </>
                            )}
                          </button>
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                          {text}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
