import { AlertTriangle, RefreshCw } from 'lucide-react';
import writingStudioEmptyImg from '../assets/illustrations/writing-studio-empty.png';
import type {
  CorrectionResponse,
  ExplanationResponse,
  SavedResultCreate,
  TransformationOperation,
  TransformationResponse,
  WorkspaceMode,
} from '../types/writing';
import { useCopyToClipboard } from '../hooks/useCopyToClipboard';
import { ExplanationPanel } from './ExplanationPanel';
import { ResponseTimeBadge } from './ResponseTimeBadge';
import { ResultCard } from './ResultCard';

interface ResultsSectionProps {
  mode: WorkspaceMode;
  result: CorrectionResponse | null;
  transformResult: TransformationResponse | null;
  durationMs?: number | null;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  explanationResult: ExplanationResponse | null;
  explanationDurationMs?: number | null;
  isExplaining: boolean;
  explanationError: string | null;
  isExplanationOpen: boolean;
  onExplain: () => void;
  onToggleExplanation: () => void;
  savedKeys?: Record<string, boolean>;
  onSaveResult?: (key: string, payload: SavedResultCreate) => void;
  onAnalyzeTone?: (text: string) => void;
}

const OPERATION_LABELS: Record<TransformationOperation, string> = {
  rephrase: 'Rephrase',
  shorten: 'Shorten',
  expand: 'Expand',
  improve_clarity: 'Improve Clarity',
  custom: 'Custom Instructions',
};

const OPERATION_EMPTY_COPY: Record<
  TransformationOperation,
  { heading: string; action: string }
> = {
  rephrase: { heading: 'Ready to rephrase your text', action: 'Rephrase Text' },
  shorten: { heading: 'Ready to shorten your text', action: 'Shorten Text' },
  expand: { heading: 'Ready to expand your text', action: 'Expand Text' },
  improve_clarity: {
    heading: 'Ready to improve clarity',
    action: 'Improve Clarity',
  },
  custom: {
    heading: 'Ready to apply custom instructions',
    action: 'Apply Instructions',
  },
};

export function ResultsSection({
  mode,
  result,
  transformResult,
  durationMs = null,
  isLoading,
  error,
  onRetry,
  explanationResult,
  explanationDurationMs = null,
  isExplaining,
  explanationError,
  isExplanationOpen,
  onExplain,
  onToggleExplanation,
  savedKeys = {},
  onSaveResult,
  onAnalyzeTone,
}: ResultsSectionProps) {
  const { copiedKey, copyText } = useCopyToClipboard();

  if (isLoading) {
    return (
      <section aria-label="Loading results" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-editorial text-base font-semibold text-[#002D37] dark:font-sans dark:text-sm dark:text-[#F1F5F9]">Results</h2>
          <span className="text-xs text-[#435C61] dark:text-[#94A3B8]">Generating suggestions…</span>
        </div>
        {[0, 1, 2].map((item) => (
          <div
            key={item}
            className="animate-pulse rounded-xl border border-[#D9C9B5] bg-[#FFF8EE] p-5 dark:border-[#263248] dark:bg-[#161F33]"
          >
            <div className="flex items-center justify-between">
              <div className="h-4 w-32 rounded bg-slate-200 dark:bg-slate-700" />
              <div className="h-7 w-16 rounded-lg bg-slate-100 dark:bg-slate-800" />
            </div>
            <div className="mt-4 space-y-2">
              <div className="h-3.5 w-full rounded bg-slate-100 dark:bg-slate-800" />
              <div className="h-3.5 w-4/5 rounded bg-slate-100 dark:bg-slate-800" />
            </div>
          </div>
        ))}
      </section>
    );
  }

  if (error) {
    return (
      <section
        role="alert"
        className="rounded-2xl border border-rose-200 bg-rose-50/70 p-6 dark:border-rose-800/60 dark:bg-rose-950/40"
      >
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
            <div>
              <h2 className="text-sm font-semibold text-rose-900 dark:text-rose-200">
                Could not generate results
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-rose-700 dark:text-rose-300">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3.5 py-2 text-xs font-medium text-rose-700 transition hover:bg-rose-50 dark:border-rose-700/60 dark:bg-[#161F33] dark:text-rose-300 dark:hover:bg-rose-950/60"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Try Again
          </button>
        </div>
      </section>
    );
  }

  if (mode === 'grammar') {
    if (!result) {
      return (
        <section className="surface-3d rounded-xl border border-dashed border-[#D9C9B5] px-6 py-10 text-center dark:border-[#263248] dark:bg-[#111827]">
          <img
            src={writingStudioEmptyImg}
            alt="Minimalist fountain pen nib over a clean sheet of paper"
            width={112}
            height={112}
            loading="lazy"
            className="mx-auto h-28 w-28 rounded-2xl object-contain dark:bg-slate-800/40 dark:p-2 dark:ring-1 dark:ring-slate-700/60"
          />
          <h2 className="font-editorial mt-3 text-base font-semibold text-[#002D37] dark:font-sans dark:text-sm dark:text-[#F1F5F9]">
            Your refined writing will appear here
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#435C61] dark:text-[#94A3B8]">
            Enter any sentence or paragraph above, choose any combination of tones, and click{' '}
            <span className="font-semibold text-[#002D37] dark:text-slate-200">Correct &amp; Rewrite</span>.
            Grammar Only is always included separately.
          </p>
        </section>
      );
    }

    return (
      <section aria-label="Correction results" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-editorial text-base font-semibold text-[#002D37] dark:font-sans dark:text-sm dark:text-[#F1F5F9]">Results</h2>
          <div className="flex flex-wrap items-center gap-2">
            <ResponseTimeBadge durationMs={durationMs} />
            <span className="text-xs text-[#435C61] dark:text-[#94A3B8]">
              Model: {result.model_used} {result.is_mock ? '(Mock)' : ''}
            </span>
          </div>
        </div>

        <ResultCard
          title="Grammar Only"
          subtitle="Fixes grammar, spelling, and punctuation while preserving your original meaning"
          badge="Always Included"
          text={result.grammar_only}
          variant="grammar"
          isCopied={copiedKey === 'grammar_only'}
          onCopy={() => void copyText('grammar_only', result.grammar_only)}
          isSaved={Boolean(savedKeys['grammar_only'])}
          onAnalyzeTone={
            onAnalyzeTone && result.grammar_only.trim()
              ? () => onAnalyzeTone(result.grammar_only)
              : undefined
          }
          onSave={
            onSaveResult
              ? () =>
                  onSaveResult('grammar_only', {
                    source_type: 'grammar_only',
                    title: 'Grammar Only',
                    original_text: result.original_text,
                    result_text: result.grammar_only,
                    model_used: result.model_used,
                  })
              : undefined
          }
        />

        <ExplanationPanel
          data={explanationResult}
          durationMs={explanationDurationMs}
          isLoading={isExplaining}
          error={explanationError}
          isOpen={isExplanationOpen}
          onExplain={onExplain}
          onToggleOpen={onToggleExplanation}
        />

        {result.tone_results.length > 0 && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {result.tone_results.map((item) => (
              <ResultCard
                key={item.tone}
                title={item.label}
                subtitle={item.description}
                badge="Tone Rewrite"
                text={item.corrected_text}
                isCopied={copiedKey === item.tone}
                onCopy={() => void copyText(item.tone, item.corrected_text)}
                isSaved={Boolean(savedKeys[`tone-${item.tone}`])}
                onAnalyzeTone={
                  onAnalyzeTone && item.corrected_text.trim()
                    ? () => onAnalyzeTone(item.corrected_text)
                    : undefined
                }
                onSave={
                  onSaveResult
                    ? () =>
                        onSaveResult(`tone-${item.tone}`, {
                          source_type: 'tone',
                          title: item.label,
                          original_text: result.original_text,
                          result_text: item.corrected_text,
                          tone: item.tone,
                          model_used: result.model_used,
                        })
                    : undefined
                }
              />
            ))}
          </div>
        )}
      </section>
    );
  }

  if (!transformResult || transformResult.operation !== mode) {
    const emptyCopy = OPERATION_EMPTY_COPY[mode];
    return (
      <section className="surface-3d rounded-xl border border-dashed border-[#D9C9B5] px-6 py-10 text-center dark:border-[#263248] dark:bg-[#111827]">
        <img
          src={writingStudioEmptyImg}
          alt="Minimalist fountain pen nib over a clean sheet of paper"
          width={112}
          height={112}
          loading="lazy"
          className="mx-auto h-28 w-28 rounded-2xl object-contain dark:bg-slate-800/40 dark:p-2 dark:ring-1 dark:ring-slate-700/60"
        />
        <h2 className="font-editorial mt-3 text-base font-semibold text-[#002D37] dark:font-sans dark:text-sm dark:text-[#F1F5F9]">
          {emptyCopy.heading}
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#435C61] dark:text-[#94A3B8]">
          Enter any sentence or paragraph above and click{' '}
          <span className="font-semibold text-[#002D37] dark:text-slate-200">{emptyCopy.action}</span> to
          generate meaning-preserving alternatives.
        </p>
      </section>
    );
  }

  return (
    <section aria-label="Transformation results" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-editorial text-base font-semibold text-[#002D37] dark:font-sans dark:text-sm dark:text-[#F1F5F9]">
          {OPERATION_LABELS[transformResult.operation]} Alternatives
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <ResponseTimeBadge durationMs={durationMs} />
          <span className="text-xs text-[#435C61] dark:text-[#94A3B8]">
            Model: {transformResult.model_used} {transformResult.is_mock ? '(Mock)' : ''}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {transformResult.results.map((item, idx) => {
          const copyId = `transform-${transformResult.operation}-${item.id}`;
          return (
            <ResultCard
              key={copyId}
              title={`Alternative ${idx + 1}`}
              badge={OPERATION_LABELS[transformResult.operation]}
              text={item.text}
              isCopied={copiedKey === copyId}
              onCopy={() => void copyText(copyId, item.text)}
              isSaved={Boolean(savedKeys[copyId])}
              onAnalyzeTone={
                onAnalyzeTone && item.text.trim()
                  ? () => onAnalyzeTone(item.text)
                  : undefined
              }
              onSave={
                onSaveResult
                  ? () =>
                      onSaveResult(copyId, {
                        source_type: transformResult.operation,
                        title: `${OPERATION_LABELS[transformResult.operation]} · Alternative ${idx + 1}`,
                        original_text: transformResult.original_text,
                        result_text: item.text,
                        model_used: transformResult.model_used,
                      })
                  : undefined
              }
            />
          );
        })}
      </div>
    </section>
  );
}
