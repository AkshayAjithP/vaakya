import {
  AlertTriangle,
  ArrowRight,
  BookOpenCheck,
  ChevronDown,
  ChevronUp,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import type { ExplanationResponse } from '../types/writing';
import { ResponseTimeBadge } from './ResponseTimeBadge';

interface ExplanationPanelProps {
  data: ExplanationResponse | null;
  durationMs?: number | null;
  isLoading: boolean;
  error: string | null;
  isOpen: boolean;
  onExplain: () => void;
  onToggleOpen: () => void;
}

export function ExplanationPanel({
  data,
  durationMs = null,
  isLoading,
  error,
  isOpen,
  onExplain,
  onToggleOpen,
}: ExplanationPanelProps) {
  const hasLoaded = data !== null;

  return (
    <div className="surface-3d animate-surface-in rounded-2xl border">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="badge-3d flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-400">
            <BookOpenCheck className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-900 dark:text-[#F1F5F9]">
              Grammar Explanations
            </p>
            <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
              Understand what changed in Grammar Only and why
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasLoaded && !isLoading && !error && (
            <ResponseTimeBadge durationMs={durationMs} />
          )}
          {!hasLoaded && !isLoading && (
            <button
              type="button"
              onClick={onExplain}
              className="btn-3d-secondary inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100/80 dark:border-indigo-500/40 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
            >
              Explain Corrections
            </button>
          )}

          {(hasLoaded || isLoading || error) && (
            <button
              type="button"
              onClick={onToggleOpen}
              className="btn-3d-secondary inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-[#F1F5F9]"
            >
              {isOpen ? (
                <>
                  Hide
                  <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  Show
                  <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {isOpen && (
        <div className="border-t border-slate-100 px-5 py-4 dark:border-[#263248]">
          {isLoading && (
            <div className="flex items-center gap-2.5 py-3 text-xs text-slate-600 dark:text-[#94A3B8]">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600 dark:text-indigo-400" />
              <span>Analyzing corrections and grammar rules…</span>
            </div>
          )}

          {!isLoading && error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/70 p-4 dark:border-rose-800/60 dark:bg-rose-950/40"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <p className="text-xs text-rose-700 dark:text-rose-300">{error}</p>
              </div>
              <button
                type="button"
                onClick={onExplain}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-50 dark:border-rose-700/60 dark:bg-[#111827] dark:text-rose-300"
              >
                <RefreshCw className="h-3 w-3" />
                Retry
              </button>
            </div>
          )}

          {!isLoading && !error && data && data.explanations.length === 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-4 text-xs text-slate-600 dark:border-[#263248] dark:bg-[#0D1526] dark:text-[#94A3B8]">
              No meaningful grammar corrections were needed — your original text was already well-formed.
            </div>
          )}

          {!isLoading && !error && data && data.explanations.length > 0 && (
            <div className="space-y-3">
              {data.explanations.map((item, idx) => (
                <div
                  key={`${item.original}-${item.corrected}-${idx}`}
                  className="surface-3d surface-3d-interactive rounded-xl border p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                      {item.category}
                    </span>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-md border border-rose-200 bg-rose-50 px-2 py-1 font-medium text-rose-800 line-through dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-300">
                      {item.original}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                    <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 font-medium text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300">
                      {item.corrected}
                    </span>
                  </div>

                  <p className="mt-2.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                    {item.explanation}
                  </p>

                  {item.rule && (
                    <p className="mt-1.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      <span className="font-medium text-slate-600 dark:text-slate-300">Rule:</span> {item.rule}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
