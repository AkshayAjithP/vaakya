import { Check, Loader2, Sparkles } from 'lucide-react';
import type { ToneId } from '../types/writing';
import { AVAILABLE_TONES } from '../utils/tones';

interface ToneSelectorProps {
  selectedTones: ToneId[];
  onToggleTone: (tone: ToneId) => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onSubmit: () => void;
  isLoading: boolean;
}

export function ToneSelector({
  selectedTones,
  onToggleTone,
  onSelectAll,
  onClearSelection,
  onSubmit,
  isLoading,
}: ToneSelectorProps) {
  const allSelected = selectedTones.length === AVAILABLE_TONES.length;
  const noneSelected = selectedTones.length === 0;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5 shadow-xs sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold text-slate-900">Writing Tones</h2>
          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
            {selectedTones.length} of {AVAILABLE_TONES.length} selected
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onSelectAll}
            disabled={isLoading || allSelected}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Select All
          </button>
          <button
            type="button"
            onClick={onClearSelection}
            disabled={isLoading || noneSelected}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Clear Selection
          </button>
        </div>
      </div>

      <div
        role="group"
        aria-label="Writing tones"
        className="mt-3 flex flex-wrap items-center gap-2 lg:flex-nowrap lg:justify-between"
      >
        {AVAILABLE_TONES.map((tone) => {
          const isSelected = selectedTones.includes(tone.id);
          return (
            <button
              key={tone.id}
              type="button"
              onClick={() => onToggleTone(tone.id)}
              disabled={isLoading}
              aria-pressed={isSelected}
              title={tone.description}
              className={`group inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-all duration-150 lg:flex-1 ${
                isSelected
                  ? 'border-indigo-500/80 bg-gradient-to-b from-indigo-50 to-indigo-100/70 text-indigo-900 shadow-[0_1px_3px_rgba(79,70,229,0.18),inset_0_1px_0_rgba(255,255,255,0.75)] ring-1 ring-indigo-500/20'
                  : 'border-slate-200/90 bg-gradient-to-b from-white to-slate-50/90 text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.06),inset_0_1px_0_rgba(255,255,255,0.9)] hover:-translate-y-[0.5px] hover:border-slate-300 hover:text-slate-900 hover:shadow-[0_2px_4px_rgba(15,23,42,0.08)]'
              } active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60`}
            >
              <span
                className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[4px] border transition-colors ${
                  isSelected
                    ? 'border-indigo-600 bg-indigo-600 text-white shadow-2xs'
                    : 'border-slate-300 bg-white group-hover:border-slate-400'
                }`}
              >
                {isSelected && <Check className="h-2.5 w-2.5 stroke-[3]" />}
              </span>
              <span>{tone.label}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-3">
        <p className="text-xs text-slate-500">
          {noneSelected
            ? 'Grammar Only is always generated separately.'
            : `Grammar Only + ${selectedTones.length} ${
                selectedTones.length === 1 ? 'tone' : 'tones'
              } will be generated.`}
        </p>

        <button
          type="button"
          onClick={onSubmit}
          disabled={isLoading}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/20 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Refining Writing…
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              Correct &amp; Rewrite
            </>
          )}
        </button>
      </div>
    </section>
  );
}
