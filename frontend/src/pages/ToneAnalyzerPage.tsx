import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Eraser,
  Eye,
  HeartPulse,
  Info,
  Lightbulb,
  Loader2,
  MessageSquareQuote,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import writingStudioEmptyImg from '../assets/illustrations/writing-studio-empty.png';
import { ResponseTimeBadge } from '../components/ResponseTimeBadge';
import { VoiceInputButton } from '../components/VoiceInputButton';
import { VoiceStatusBanner } from '../components/VoiceStatusBanner';
import { useCopyToClipboard } from '../hooks/useCopyToClipboard';
import {
  SPEECH_LANGUAGE_CODES,
  useSpeechRecognition,
} from '../hooks/useSpeechRecognition';
import { analyzeTone, ApiError } from '../services/api';
import type {
  AnalysisConfidenceLevel,
  AssertivenessLevel,
  ClarityLevel,
  ConcisenessLevel,
  PolitenessLevel,
  ProfessionalismLevel,
  ToneAnalysisLabel,
  ToneAnalysisResponse,
} from '../types/writing';
import { measureAsync } from '../utils/timing';

const MAX_TEXT_CHARS = 5000;
const MAX_CONTEXT_CHARS = 300;

const CONTEXT_PRESETS = [
  'Workplace communication',
  'Message to manager',
  'Client communication',
  'Personal conversation',
  'General communication',
] as const;

const TONE_DESCRIPTIONS: Record<ToneAnalysisLabel, string> = {
  professional: 'Polished, respectful, and suited for workplace or formal settings.',
  formal: 'Structured, courteous, and observant of official conventions.',
  casual: 'Relaxed, conversational, and informal in phrasing.',
  friendly: 'Warm, approachable, and rapport-building.',
  diplomatic: 'Tactful, balanced, and mindful of sensitive viewpoints.',
  assertive: 'Clear, firm, and direct about boundaries or expectations.',
  persuasive: 'Oriented toward convincing or motivating the reader.',
  direct: 'Straightforward and concise without extra softening.',
  sarcastic: 'Uses irony or sharp contrast that may carry an edge.',
  neutral: 'Even, matter-of-fact, and primarily informational.',
};

interface ToneAnalyzerPageProps {
  initialText?: string | null;
  onInitialTextConsumed?: () => void;
  onProceedToRewrite?: (text: string) => void;
}

function formatLabel(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function confidenceBadgeClass(level: AnalysisConfidenceLevel): string {
  switch (level) {
    case 'high':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300';
    case 'medium':
      return 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800/60 dark:bg-indigo-950/40 dark:text-indigo-300';
    case 'low':
      return 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300';
  }
}

function qualityBadgeClass(
  level:
    | PolitenessLevel
    | ProfessionalismLevel
    | AssertivenessLevel
    | ClarityLevel
    | ConcisenessLevel,
): string {
  if (
    level === 'high' ||
    level === 'clear' ||
    level === 'balanced' ||
    level === 'assertive' ||
    level === 'concise'
  ) {
    return 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300';
  }
  if (level === 'moderate' || level === 'passive' || level === 'verbose') {
    return 'border-slate-200 bg-slate-100 text-slate-700 dark:border-[#263248] dark:bg-[#161F33] dark:text-slate-300';
  }
  return 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300';
}

export function ToneAnalyzerPage({
  initialText,
  onInitialTextConsumed,
  onProceedToRewrite,
}: ToneAnalyzerPageProps) {
  const [text, setText] = useState(() =>
    initialText && initialText.trim() ? initialText : '',
  );
  const [context, setContext] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<ToneAnalysisResponse | null>(null);
  const [responseTimeMs, setResponseTimeMs] = useState<number | null>(null);
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState(false);
  const [replacedNotice, setReplacedNotice] = useState(false);

  const { copiedKey, copyText } = useCopyToClipboard();

  const speech = useSpeechRecognition({
    value: text,
    onTextChange: (next) => {
      setText(next);
      setValidationError(null);
      setReplacedNotice(false);
    },
    lang: SPEECH_LANGUAGE_CODES.english,
    maxLength: MAX_TEXT_CHARS,
  });

  useEffect(() => {
    if (!initialText || !initialText.trim()) {
      return;
    }
    onInitialTextConsumed?.();
  }, [initialText, onInitialTextConsumed]);

  useEffect(() => {
    if (isLoading && speech.isListening) {
      speech.stop();
    }
  }, [isLoading, speech]);

  const handleLoadExample = () => {
    setText(
      'I have been waiting for the updated project report since Tuesday. Please send it by 4 PM today so we can finalize the client deck.',
    );
    setContext('Workplace communication');
    setValidationError(null);
    setApiError(null);
    setReplacedNotice(false);
  };

  const handleClear = () => {
    if (speech.isListening) {
      speech.stop();
    }
    setText('');
    setContext('');
    setValidationError(null);
    setApiError(null);
    setResult(null);
    setResponseTimeMs(null);
    setConfirmReplaceOpen(false);
    setReplacedNotice(false);
  };

  const handleAnalyze = async () => {
    if (speech.isListening) {
      speech.stop();
    }
    const trimmed = text.trim();
    if (!trimmed) {
      setValidationError('Please enter a message to analyze.');
      return;
    }
    if (text.length > MAX_TEXT_CHARS) {
      setValidationError(`Message cannot exceed ${MAX_TEXT_CHARS.toLocaleString()} characters.`);
      return;
    }
    if (context.length > MAX_CONTEXT_CHARS) {
      setValidationError(`Context cannot exceed ${MAX_CONTEXT_CHARS} characters.`);
      return;
    }

    setValidationError(null);
    setApiError(null);
    setResponseTimeMs(null);
    setConfirmReplaceOpen(false);
    setReplacedNotice(false);
    setIsLoading(true);

    try {
      const trimmedContext = context.trim();
      const { data, durationMs } = await measureAsync(() =>
        analyzeTone({
          text: trimmed,
          context: trimmedContext ? trimmedContext : undefined,
        }),
      );
      setResult(data);
      setResponseTimeMs(durationMs);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429) {
          setApiError(
            err.message || 'Rate limit reached. Please wait a moment before analyzing again.',
          );
        } else {
          setApiError(err.message);
        }
      } else {
        setApiError('Unable to analyze tone right now. Please try again.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirmReplace = () => {
    if (!result?.suggested_alternative) return;
    setText(result.suggested_alternative);
    setConfirmReplaceOpen(false);
    setReplacedNotice(true);
    setValidationError(null);
  };

  return (
    <div className="space-y-6">
      <div className="surface-3d rounded-xl border border-[#D9C9B5] p-5 dark:border-[#263248]">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-[#002D37] text-[#F7A724] dark:bg-indigo-950/70 dark:text-indigo-400">
              <Activity className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-editorial text-base font-semibold text-[#002D37] dark:font-sans dark:text-sm dark:text-[#F1F5F9]">
                Tone &amp; Emotion Analyzer
              </h2>
              <p className="text-xs text-[#435C61] dark:text-[#94A3B8]">
                Understand how your message sounds before you send it.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <VoiceInputButton
              status={speech.status}
              isSupported={speech.isSupported}
              disabled={isLoading}
              fieldLabel="message to analyze"
              onStart={speech.start}
              onStop={speech.stop}
            />
            <button
              type="button"
              onClick={handleLoadExample}
              disabled={isLoading}
              className="btn-3d-secondary rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-50 dark:border-[#263248] dark:text-[#94A3B8]"
            >
              Try Example
            </button>
            <button
              type="button"
              onClick={handleClear}
              disabled={isLoading || (!text && !context && !result)}
              className="btn-3d-secondary inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 disabled:opacity-50 dark:border-[#263248] dark:text-[#94A3B8]"
            >
              <Eraser className="h-3.5 w-3.5" />
              Clear
            </button>
          </div>
        </div>

        <VoiceStatusBanner
          status={speech.status}
          errorCode={speech.errorCode}
          interimTranscript={speech.interimTranscript}
          onDismiss={speech.resetStatus}
        />

        <div className="space-y-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="tone-analyzer-input"
                className="text-xs font-semibold uppercase tracking-wide text-[#435C61] dark:text-[#94A3B8]"
              >
                Message to Analyze
              </label>
              <span
                className={`text-xs ${
                  text.length > MAX_TEXT_CHARS
                    ? 'font-medium text-rose-600 dark:text-rose-400'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {text.length.toLocaleString()} / {MAX_TEXT_CHARS.toLocaleString()}
              </span>
            </div>
            <textarea
              id="tone-analyzer-input"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setValidationError(null);
                setReplacedNotice(false);
              }}
              maxLength={MAX_TEXT_CHARS}
              disabled={isLoading}
              rows={5}
              placeholder="Paste or type an email, chat message, or announcement to see how it sounds..."
              className="inset-3d w-full resize-y rounded-xl border border-[#D9C9B5] px-3.5 py-3 text-sm leading-relaxed text-[#002D37] placeholder:text-[#435C61]/60 focus:border-[#002D37] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#002D37]/10 disabled:opacity-60 dark:border-[#263248] dark:text-[#F1F5F9] dark:placeholder:text-slate-500 dark:focus:border-indigo-500 dark:focus:ring-indigo-950/60"
            />
            {replacedNotice && (
              <p className="mt-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                Editor text replaced with the suggested alternative.
              </p>
            )}
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="tone-analyzer-context"
                className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-[#94A3B8]"
              >
                Optional Audience or Channel Context
              </label>
              <span className="text-xs text-slate-400 dark:text-slate-500">
                {context.length} / {MAX_CONTEXT_CHARS}
              </span>
            </div>
            <input
              id="tone-analyzer-context"
              type="text"
              value={context}
              onChange={(e) => {
                setContext(e.target.value);
                setValidationError(null);
              }}
              maxLength={MAX_CONTEXT_CHARS}
              disabled={isLoading}
              placeholder="e.g., Message to manager, Client communication, Slack update..."
              className="inset-3d w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:opacity-60 dark:border-[#263248] dark:text-[#F1F5F9] dark:placeholder:text-slate-500 dark:focus:border-indigo-500 dark:focus:ring-indigo-950/60"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {CONTEXT_PRESETS.map((preset) => {
                const isSelected = context.trim() === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    disabled={isLoading}
                    onClick={() => setContext(isSelected ? '' : preset)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      isSelected
                        ? 'border-[#002D37] bg-[#F7A724] text-[#002D37] dark:border-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                        : 'border-[#D9C9B5] bg-[#FFF8EE] text-[#002D37] hover:border-[#002D37] hover:bg-[#FEF0DD] dark:border-[#263248] dark:bg-[#161F33] dark:text-slate-300 dark:hover:bg-[#1E293B]'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          {validationError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              Analyzes textual signals only — never modifies your original text automatically.
            </p>
            <button
              type="button"
              onClick={() => void handleAnalyze()}
              disabled={isLoading}
              className="btn-3d-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Analyzing Tone…
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4 text-[#F7A724] dark:text-white" />
                  Analyze Tone
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {apiError && (
        <div
          role="alert"
          className="surface-3d flex items-start justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50/90 p-4 text-sm text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <div>
              <p className="font-semibold">Tone analysis failed</p>
              <p className="mt-0.5 text-xs">{apiError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleAnalyze()}
            className="btn-3d-secondary inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 dark:border-rose-800/60 dark:bg-[#111827] dark:text-rose-300"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {isLoading && (
        <div
          aria-live="polite"
          className="surface-3d flex flex-col items-center justify-center rounded-2xl border border-slate-200/90 p-10 text-center dark:border-[#263248]"
        >
          <Loader2 className="h-7 w-7 animate-spin text-indigo-600 dark:text-indigo-400" />
          <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
            Analyzing tone, emotional signals, and recipient perception…
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
            Evaluating textual cues without altering your original message.
          </p>
        </div>
      )}

      {!isLoading && !result && !apiError && (
        <div className="surface-3d flex flex-col items-center justify-center rounded-2xl border border-slate-200/90 px-6 py-10 text-center dark:border-[#263248]">
          <img
            src={writingStudioEmptyImg}
            alt="Tone and Emotion Analyzer"
            className="mb-4 h-28 w-28 object-contain opacity-90"
          />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
            Ready to analyze your message
          </h3>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500 dark:text-[#94A3B8]">
            Enter any draft above to inspect its primary tone, emotional signals, politeness,
            clarity, and how a recipient might interpret it.
          </p>
        </div>
      )}

      {!isLoading && result && (
        <div className="space-y-5" aria-live="polite">
          {/* A. Overall Summary */}
          <section className="surface-3d rounded-2xl border border-slate-200/90 p-5 dark:border-[#263248]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                  Overall Summary
                </h3>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                    result.recipient_perception.context_sufficiency === 'limited'
                      ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                  }`}
                >
                  Context: {formatLabel(result.recipient_perception.context_sufficiency)}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ResponseTimeBadge durationMs={responseTimeMs} />
                <span className="badge-3d rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:border-[#263248] dark:bg-[#161F33] dark:text-[#94A3B8]">
                  {result.is_mock ? 'Mock Mode' : result.model_used}
                </span>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
              {result.summary}
            </p>

            {/* B. Tone Analysis */}
            <div className="mt-4 border-t border-slate-200/80 pt-4 dark:border-[#263248]">
              <h4 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-[#94A3B8]">
                Tone Analysis
              </h4>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="inset-3d rounded-xl border border-indigo-200/80 p-3.5 dark:border-indigo-900/60">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
                      Primary Tone
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${confidenceBadgeClass(
                        result.primary_tone.confidence,
                      )}`}
                    >
                      {formatLabel(result.primary_tone.confidence)} confidence
                    </span>
                  </div>
                  <p className="mt-1 text-base font-semibold text-slate-900 dark:text-[#F1F5F9]">
                    {formatLabel(result.primary_tone.tone)}
                  </p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-[#94A3B8]">
                    {TONE_DESCRIPTIONS[result.primary_tone.tone]}
                  </p>
                </div>

                <div className="inset-3d rounded-xl border border-slate-200/80 p-3.5 dark:border-[#263248]">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-[#94A3B8]">
                    Secondary Tones
                  </span>
                  {result.secondary_tones.length > 0 ? (
                    <div className="mt-2 space-y-2">
                      {result.secondary_tones.map((item) => (
                        <div key={item.tone} className="space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium text-slate-900 dark:text-[#F1F5F9]">
                              {formatLabel(item.tone)}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${confidenceBadgeClass(
                                item.confidence,
                              )}`}
                            >
                              {formatLabel(item.confidence)} confidence
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-[#94A3B8]">
                            {TONE_DESCRIPTIONS[item.tone]}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500 dark:text-[#94A3B8]">
                      No secondary tones strongly detected.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* C. Emotional Signals & D. Communication Quality */}
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="surface-3d rounded-2xl border border-slate-200/90 p-5 dark:border-[#263248]">
              <div className="mb-3 flex items-center gap-2">
                <HeartPulse className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                  Emotional Signals
                </h3>
              </div>
              <p className="mb-3 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                Perceived signals in the text (not a psychological assessment).
              </p>
              {result.emotional_signals.length > 0 ? (
                <div className="space-y-2.5">
                  {result.emotional_signals.map((sig, idx) => (
                    <div
                      key={`${sig.emotion}-${idx}`}
                      className="inset-3d rounded-xl border border-slate-200/80 p-3 dark:border-[#263248]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                          {formatLabel(sig.emotion)}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-[#263248] dark:bg-[#161F33] dark:text-slate-300">
                            {formatLabel(sig.intensity)} intensity
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${confidenceBadgeClass(
                              sig.confidence,
                            )}`}
                          >
                            {formatLabel(sig.confidence)} confidence
                          </span>
                        </div>
                      </div>
                      {sig.evidence && (
                        <p className="mt-1.5 text-xs text-slate-600 dark:text-[#94A3B8]">
                          Textual cue: &ldquo;{sig.evidence}&rdquo;
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  No strong emotional signals detected.
                </p>
              )}
            </section>

            <section className="surface-3d rounded-2xl border border-slate-200/90 p-5 dark:border-[#263248]">
              <div className="mb-3 flex items-center gap-2">
                <Info className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                  Communication Quality
                </h3>
              </div>
              <div className="space-y-2.5">
                {(
                  [
                    ['Politeness', result.communication_quality.politeness],
                    ['Professionalism', result.communication_quality.professionalism],
                    ['Assertiveness', result.communication_quality.assertiveness],
                    ['Clarity', result.communication_quality.clarity],
                    ['Conciseness', result.communication_quality.conciseness],
                  ] as const
                ).map(([label, metric]) => (
                  <div
                    key={label}
                    className="inset-3d rounded-xl border border-slate-200/80 p-3 dark:border-[#263248]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800 dark:text-[#F1F5F9]">
                        {label}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${qualityBadgeClass(
                          metric.level,
                        )}`}
                      >
                        {formatLabel(metric.level)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-[#94A3B8]">
                      {metric.note}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* E. Recipient Perception & F. Evidence Phrases */}
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="surface-3d rounded-2xl border border-slate-200/90 p-5 dark:border-[#263248]">
              <div className="mb-3 flex items-center gap-2">
                <Eye className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                  Recipient Perception
                </h3>
              </div>
              <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                {result.recipient_perception.likely_interpretation}
              </p>

              {result.recipient_perception.potential_risks.length > 0 && (
                <div className="mt-3.5">
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-[#94A3B8]">
                    Possible Misunderstandings
                  </p>
                  <ul className="space-y-1.5 text-xs text-slate-600 dark:text-[#94A3B8]">
                    {result.recipient_perception.potential_risks.map((risk, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                        <span>{risk}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {(result.recipient_perception.context_sufficiency === 'limited' ||
                result.recipient_perception.uncertainty_note) && (
                <div className="mt-3.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                  <p className="font-semibold">Limited Context / Uncertainty</p>
                  <p className="mt-0.5">
                    {result.recipient_perception.uncertainty_note ||
                      'Additional context about your audience or prior conversation could improve accuracy.'}
                  </p>
                </div>
              )}
            </section>

            <section className="surface-3d rounded-2xl border border-slate-200/90 p-5 dark:border-[#263248]">
              <div className="mb-3 flex items-center gap-2">
                <MessageSquareQuote className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                  Evidence Phrases
                </h3>
              </div>
              {result.evidence_phrases.length > 0 ? (
                <div className="space-y-2.5">
                  {result.evidence_phrases.map((item, idx) => (
                    <div
                      key={idx}
                      className="inset-3d rounded-xl border border-slate-200/80 p-3 dark:border-[#263248]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-[#F1F5F9]">
                          &ldquo;{item.phrase}&rdquo;
                        </span>
                        <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:border-indigo-800/60 dark:bg-indigo-950/40 dark:text-indigo-300">
                          {item.signal}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-[#94A3B8]">
                        {item.explanation}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  No specific phrases highlighted.
                </p>
              )}
            </section>
          </div>

          {/* G. Improvement Suggestions */}
          {result.improvement_suggestions.length > 0 && (
            <section className="surface-3d rounded-2xl border border-slate-200/90 p-5 dark:border-[#263248]">
              <div className="mb-3 flex items-center gap-2">
                <Lightbulb className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                  Improvement Suggestions
                </h3>
              </div>
              <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-200">
                {result.improvement_suggestions.map((tip, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Suggested Alternative */}
          {result.suggested_alternative && (
            <section className="surface-3d rounded-2xl border border-indigo-200/90 p-5 dark:border-indigo-900/60">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
                    Suggested Alternative Wording
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    Your original text remains unchanged unless you choose to replace it.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void copyText('alt', result.suggested_alternative!)}
                    className="btn-3d-secondary inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-[#263248] dark:text-[#94A3B8]"
                  >
                    {copiedKey === 'alt' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmReplaceOpen(true)}
                    className="btn-3d-secondary inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-xs font-medium text-indigo-700 dark:border-indigo-800/60 dark:bg-indigo-950/50 dark:text-indigo-300"
                  >
                    Replace Editor Text
                  </button>

                  {onProceedToRewrite && (
                    <button
                      type="button"
                      onClick={() => onProceedToRewrite(result.suggested_alternative!)}
                      className="btn-3d-secondary inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-[#263248] dark:text-[#94A3B8]"
                    >
                      Rewrite in Studio
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="inset-3d rounded-xl border border-slate-200/80 p-3.5 text-sm leading-relaxed text-slate-800 dark:border-[#263248] dark:text-slate-100">
                {result.suggested_alternative}
              </div>

              {confirmReplaceOpen && (
                <div
                  role="alertdialog"
                  aria-label="Confirm replacing editor text"
                  className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/90 p-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200"
                >
                  <span>
                    Replace your current editor text with this suggested alternative?
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmReplaceOpen(false)}
                      className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-medium text-amber-900 dark:border-amber-700 dark:bg-[#111827] dark:text-amber-200"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmReplace}
                      className="rounded-lg bg-indigo-600 px-2.5 py-1 font-semibold text-white hover:bg-indigo-700"
                    >
                      Confirm Replace
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
