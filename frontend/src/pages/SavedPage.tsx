import { Check, Copy, Loader2, Search, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import savedEmptyImg from '../assets/illustrations/saved-empty.png';
import { useCopyToClipboard } from '../hooks/useCopyToClipboard';
import {
  ApiError,
  deleteSavedResult,
  fetchSavedResults,
} from '../services/api';
import type { SavedResult } from '../types/writing';

interface SavedPageProps {
  isAuthenticated: boolean;
  onOpenAuth: () => void;
}

export function SavedPage({ isAuthenticated, onOpenAuth }: SavedPageProps) {
  const [items, setItems] = useState<SavedResult[]>([]);
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { copiedKey, copyText } = useCopyToClipboard();

  const loadSaved = useCallback(async () => {
    if (!isAuthenticated) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetchSavedResults(search.trim() || undefined);
      setItems(res.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load saved results.');
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated, search]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void loadSaved();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isAuthenticated, loadSaved]);

  const handleDelete = async (id: string) => {
    try {
      await deleteSavedResult(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete saved result.');
    }
  };

  if (!isAuthenticated) {
    return (
      <section className="surface-3d rounded-xl border border-dashed border-[#D9C9B5] p-10 text-center dark:border-[#263248] dark:bg-[#111827]">
        <img
          src={savedEmptyImg}
          alt="Minimalist document card with bookmark ribbon for saved results"
          width={112}
          height={112}
          loading="lazy"
          className="mx-auto h-28 w-28 rounded-2xl object-contain dark:bg-slate-800/40 dark:p-2 dark:ring-1 dark:ring-slate-700/60"
        />
        <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-[#F1F5F9]">
          Sign in to access Saved Results
        </h2>
        <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-[#94A3B8]">
          Bookmark your favorite grammar corrections, tone rewrites, and transformations for quick reuse.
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
      <section className="surface-3d rounded-2xl border p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400 dark:text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search saved results by title, original text, or output…"
            className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-[#263248] dark:bg-[#0D1526] dark:text-[#F1F5F9] dark:placeholder:text-slate-500"
          />
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center py-12 text-xs text-slate-500 dark:text-[#94A3B8]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading saved results…
        </div>
      ) : items.length === 0 ? (
        <div className="surface-3d rounded-xl border border-dashed border-[#D9C9B5] px-6 py-10 text-center text-xs font-medium text-[#002D37] dark:border-[#263248] dark:bg-[#111827] dark:text-[#94A3B8]">
          <img
            src={savedEmptyImg}
            alt="Minimalist document card with bookmark ribbon for saved results"
            width={112}
            height={112}
            loading="lazy"
            className="mx-auto mb-3 h-24 w-24 rounded-2xl object-contain dark:bg-slate-800/40 dark:p-2 dark:ring-1 dark:ring-slate-700/60"
          />
          No saved results yet. Click <span className="font-medium text-slate-700 dark:text-slate-200">Save</span> on any generated result in Writing Studio.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {items.map((item) => (
            <article
              key={item.id}
              className="surface-3d surface-3d-interactive animate-surface-in flex flex-col justify-between rounded-2xl border p-5"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300 dark:ring-1 dark:ring-indigo-500/30">
                    {item.title}
                  </span>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500">
                    {new Date(item.created_at).toLocaleDateString()}
                  </span>
                </div>

                <p className="mt-3 text-sm leading-relaxed text-slate-900 dark:text-[#F1F5F9]">
                  {item.result_text}
                </p>

                <p className="mt-2.5 line-clamp-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500 dark:bg-[#0D1526] dark:text-[#94A3B8]">
                  Original: {item.original_text}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-end gap-2 border-t border-slate-100 pt-3 dark:border-[#263248]">
                <button
                  type="button"
                  onClick={() => void copyText(item.id, item.result_text)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#263248] dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-[#1C263B]"
                >
                  {copiedKey === item.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(item.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:border-[#263248] dark:bg-[#111827] dark:text-rose-400 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
