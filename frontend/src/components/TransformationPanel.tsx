import { AlertCircle, Loader2, Sparkles } from 'lucide-react';
import type { TransformationOperation } from '../types/writing';

export const MAX_INSTRUCTIONS_CHARS = 1000;

interface TransformationPanelProps {
  operation: TransformationOperation;
  instructions: string;
  onInstructionsChange: (value: string) => void;
  instructionsError: string | null;
  onSubmit: () => void;
  isLoading: boolean;
}

const OPERATION_DETAILS: Record<
  TransformationOperation,
  { title: string; description: string; buttonLabel: string }
> = {
  rephrase: {
    title: 'Rephrase Writing',
    description:
      'Generate 3 distinct alternatives that improve flow while preserving your original meaning and facts.',
    buttonLabel: 'Rephrase Text',
  },
  shorten: {
    title: 'Shorten Writing',
    description:
      'Generate 3 concise alternatives that remove redundant words while keeping key dates, names, numbers, and conditions.',
    buttonLabel: 'Shorten Text',
  },
  expand: {
    title: 'Expand Writing',
    description:
      'Generate 2 elaborated alternatives that improve completeness and readability without inventing new facts.',
    buttonLabel: 'Expand Text',
  },
  improve_clarity: {
    title: 'Improve Clarity',
    description:
      'Generate 3 clearer, smoother alternatives that remove confusing phrasing while keeping your original meaning and facts.',
    buttonLabel: 'Improve Clarity',
  },
  custom: {
    title: 'Custom Instructions',
    description:
      'Describe how you want your text rewritten. Your original meaning and factual details will be preserved.',
    buttonLabel: 'Apply Instructions',
  },
};

export function TransformationPanel({
  operation,
  instructions,
  onInstructionsChange,
  instructionsError,
  onSubmit,
  isLoading,
}: TransformationPanelProps) {
  const details = OPERATION_DETAILS[operation];
  const isCustom = operation === 'custom';

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="text-sm font-semibold text-slate-900">{details.title}</h2>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
            {details.description}
          </p>
        </div>

        {!isCustom && (
          <button
            type="button"
            onClick={onSubmit}
            disabled={isLoading}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/20 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Transforming…
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                {details.buttonLabel}
              </>
            )}
          </button>
        )}
      </div>

      {isCustom && (
        <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
          <div>
            <label
              htmlFor="custom-instructions-input"
              className="block text-xs font-medium text-slate-700"
            >
              Rewrite Instructions
            </label>
            <textarea
              id="custom-instructions-input"
              rows={3}
              value={instructions}
              maxLength={MAX_INSTRUCTIONS_CHARS}
              disabled={isLoading}
              onChange={(e) => onInstructionsChange(e.target.value)}
              placeholder="Examples: Make this polite but not overly formal · Rewrite as a concise message to my manager · Use simple English for a business email"
              className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15 disabled:opacity-60"
            />
          </div>

          {instructionsError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{instructionsError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              {instructions.length.toLocaleString()} /{' '}
              {MAX_INSTRUCTIONS_CHARS.toLocaleString()} characters
            </span>

            <button
              type="button"
              onClick={onSubmit}
              disabled={isLoading}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/20 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Transforming…
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  {details.buttonLabel}
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
