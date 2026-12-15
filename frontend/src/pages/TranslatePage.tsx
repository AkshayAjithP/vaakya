import {
  AlertCircle,
  AlertTriangle,
  Check,
  Copy,
  Eraser,
  Languages,
  Loader2,
  RefreshCw,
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
import { ApiError, translateText } from '../services/api';
import type { TargetLanguage, TranslationResponse } from '../types/writing';
import { measureAsync } from '../utils/timing';

const TARGET_LANGUAGES: {
  id: TargetLanguage;
  label: string;
  nativeLabel: string;
}[] = [
  { id: 'english', label: 'English', nativeLabel: 'English' },
  { id: 'malayalam', label: 'Malayalam', nativeLabel: 'മലയാളം' },
  { id: 'hindi', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { id: 'marathi', label: 'Marathi', nativeLabel: 'मराठी' },
  { id: 'manglish', label: 'Manglish', nativeLabel: 'Romanized Malayalam' },
];

const SPEECH_LANGUAGES: { code: string; label: string }[] = [
  { code: SPEECH_LANGUAGE_CODES.english, label: 'English (India)' },
  { code: 'en-US', label: 'English (US)' },
  { code: SPEECH_LANGUAGE_CODES.malayalam, label: 'Malayalam' },
  { code: SPEECH_LANGUAGE_CODES.hindi, label: 'Hindi' },
  { code: SPEECH_LANGUAGE_CODES.marathi, label: 'Marathi' },
];

const MAX_TRANSLATE_CHARS = 5000;

export function TranslatePage() {
  const [inputText, setInputText] = useState('');
  const [speechLang, setSpeechLang] = useState<string>(SPEECH_LANGUAGE_CODES.english);
  const [targetLanguage, setTargetLanguage] = useState<TargetLanguage>('manglish');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const [resultMeta, setResultMeta] = useState<Pick<
    TranslationResponse,
    'detected_source_language' | 'target_language' | 'model_used' | 'is_mock'
  > | null>(null);
  const [responseTimeMs, setResponseTimeMs] = useState<number | null>(null);
  const [editedTranslation, setEditedTranslation] = useState('');

  const { copiedKey, copyText } = useCopyToClipboard();

  const speech = useSpeechRecognition({
    value: inputText,
    onTextChange: (next) => {
      setInputText(next);
      if (validationError && next.trim()) {
        setValidationError(null);
      }
    },
    lang: speechLang,
    maxLength: MAX_TRANSLATE_CHARS,
  });

  useEffect(() => {
    if (isLoading && speech.isListening) {
      speech.stop();
    }
  }, [isLoading, speech]);

  const handleLoadExample = () => {
    setInputText('ഞാൻ ഇന്ന് ഓഫീസിൽ വരില്ല. എനിക്ക് സുഖമില്ല.');
    setTargetLanguage('manglish');
    setValidationError(null);
    setApiError(null);
  };

  const handleClearInput = () => {
    setInputText('');
    setValidationError(null);
    setApiError(null);
  };

  const handleClearResult = () => {
    setResultMeta(null);
    setResponseTimeMs(null);
    setEditedTranslation('');
    setApiError(null);
  };

  const handleTranslate = async (overrideLang?: TargetLanguage) => {
    if (isLoading) return;

    const trimmed = inputText.trim();
    if (!trimmed) {
      setValidationError('Please enter or paste text to translate.');
      return;
    }

    const activeTarget = overrideLang ?? targetLanguage;
    setValidationError(null);
    setApiError(null);
    setResponseTimeMs(null);
    setIsLoading(true);

    try {
      const { data: response, durationMs } = await measureAsync(() =>
        translateText({
          text: trimmed,
          target_language: activeTarget,
        }),
      );
      setResultMeta({
        detected_source_language: response.detected_source_language,
        target_language: response.target_language,
        model_used: response.model_used,
        is_mock: response.is_mock,
      });
      setResponseTimeMs(durationMs);
      setEditedTranslation(response.translated_text);
    } catch (err) {
      setApiError(
        err instanceof ApiError
          ? err.message
          : 'Unable to translate text. Please check your connection and try again.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="surface-3d rounded-2xl border">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3 dark:border-[#263248]">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-[#94A3B8]">
            <Languages className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <span>Source Text (Auto-detected)</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="translate-speech-lang" className="sr-only">
              Speech recognition language
            </label>
            <select
              id="translate-speech-lang"
              aria-label="Speech Language"
              value={speechLang}
              disabled={isLoading || speech.isListening}
              onChange={(e) => setSpeechLang(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 focus:border-indigo-500 focus:outline-none disabled:opacity-50 dark:border-[#263248] dark:bg-[#0D1526] dark:text-slate-300"
            >
              {SPEECH_LANGUAGES.map((item) => (
                <option key={item.code} value={item.code}>
                  Speech: {item.label}
                </option>
              ))}
            </select>
            <VoiceInputButton
              status={speech.status}
              isSupported={speech.isSupported}
              disabled={isLoading}
              fieldLabel="source text"
              onStart={speech.start}
              onStop={speech.stop}
            />
            {!inputText && (
              <button
                type="button"
                onClick={handleLoadExample}
                disabled={isLoading}
                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 dark:border-[#263248] dark:text-[#94A3B8] dark:hover:bg-[#1C263B] dark:hover:text-[#F1F5F9]"
              >
                Try Example
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (speech.isListening) speech.stop();
                handleClearInput();
              }}
              disabled={isLoading || inputText.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#263248] dark:text-[#94A3B8] dark:hover:bg-[#1C263B] dark:hover:text-[#F1F5F9]"
            >
              <Eraser className="h-3.5 w-3.5" />
              Clear
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <label htmlFor="translate-source-input" className="sr-only">
            Source text to translate
          </label>
          <div className="inset-3d rounded-xl border border-slate-200/80 p-3.5 transition focus-within:border-indigo-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-indigo-500/15 dark:border-[#263248] dark:focus-within:border-indigo-500 dark:focus-within:bg-[#0D1526] dark:focus-within:ring-indigo-500/20">
            <textarea
              id="translate-source-input"
              rows={6}
              value={inputText}
              maxLength={MAX_TRANSLATE_CHARS}
              disabled={isLoading}
              onChange={(e) => {
                setInputText(e.target.value);
                if (validationError && e.target.value.trim()) {
                  setValidationError(null);
                }
              }}
              placeholder="Enter or paste the text you want to translate..."
              className="w-full resize-y border-0 bg-transparent text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:opacity-60 dark:text-[#F1F5F9] dark:placeholder:text-slate-500"
            />
          </div>

          <VoiceStatusBanner
            status={speech.status}
            errorCode={speech.errorCode}
            interimTranscript={speech.interimTranscript}
            onDismiss={speech.resetStatus}
          />

          {validationError && (
            <div
              role="alert"
              className="mt-3 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 px-5 py-2.5 text-xs text-slate-500 dark:border-[#263248] dark:text-[#94A3B8]">
          <span>Source language is detected automatically</span>
          <span>
            {inputText.length.toLocaleString()} / {MAX_TRANSLATE_CHARS.toLocaleString()}{' '}
            characters
          </span>
        </div>
      </section>

      <section className="surface-3d rounded-2xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">Target Language</h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
              Choose an output language or Manglish (Malayalam written in English script).
            </p>
          </div>
        </div>

        <div
          role="group"
          aria-label="Target language"
          className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5"
        >
          {TARGET_LANGUAGES.map((lang) => {
            const isSelected = targetLanguage === lang.id;
            return (
              <button
                key={lang.id}
                type="button"
                disabled={isLoading}
                aria-pressed={isSelected}
                onClick={() => setTargetLanguage(lang.id)}
                className={`flex flex-col items-start rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                  isSelected
                    ? 'border-indigo-500/80 bg-gradient-to-b from-indigo-50 to-indigo-100/70 text-indigo-950 shadow-2xs ring-1 ring-indigo-500/20 dark:border-indigo-500/60 dark:from-indigo-950/90 dark:to-indigo-900/60 dark:text-indigo-200 dark:ring-indigo-400/20'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-[#263248] dark:bg-[#111827] dark:text-slate-300 dark:hover:border-slate-600 dark:hover:bg-[#1C263B]'
                } disabled:cursor-not-allowed disabled:opacity-60`}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className="text-xs font-semibold">{lang.label}</span>
                  {isSelected && <Check className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />}
                </div>
                <span className="mt-0.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  {lang.nativeLabel}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex justify-end border-t border-slate-100 pt-4 dark:border-[#263248]">
          <button
            type="button"
            onClick={() => void handleTranslate()}
            disabled={isLoading}
            className="btn-3d-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-slate-900/20 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Translating…
              </>
            ) : (
              <>
                <Languages className="h-4 w-4" />
                Translate
              </>
            )}
          </button>
        </div>
      </section>

      {isLoading && (
        <section
          aria-label="Translating"
          className="animate-pulse rounded-2xl border border-slate-200 bg-white p-5 space-y-3 dark:border-[#263248] dark:bg-[#161F33]"
        >
          <div className="h-4 w-40 rounded bg-slate-200 dark:bg-slate-700" />
          <div className="h-28 w-full rounded-xl bg-slate-100 dark:bg-slate-800" />
        </section>
      )}

      {!isLoading && apiError && (
        <section
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50/70 p-6 dark:border-rose-800/60 dark:bg-rose-950/40"
        >
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
              <div>
                <h2 className="text-sm font-semibold text-rose-900 dark:text-rose-200">
                  Translation failed
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-rose-700 dark:text-rose-300">{apiError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleTranslate()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3.5 py-2 text-xs font-medium text-rose-700 transition hover:bg-rose-50 dark:border-rose-700/60 dark:bg-[#161F33] dark:text-rose-300 dark:hover:bg-rose-950/60"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Try Again
            </button>
          </div>
        </section>
      )}

      {!isLoading && !apiError && !resultMeta && (
        <section className="surface-3d rounded-xl border border-dashed border-[#D9C9B5] px-6 py-10 text-center dark:border-[#263248] dark:bg-[#111827]">
          <img
            src={writingStudioEmptyImg}
            alt="Minimalist fountain pen nib over a clean sheet of paper"
            width={112}
            height={112}
            loading="lazy"
            className="mx-auto h-28 w-28 rounded-2xl object-contain dark:bg-slate-800/40 dark:p-2 dark:ring-1 dark:ring-slate-700/60"
          />
          <h2 className="mt-3 text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">
            Your translation will appear here
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-[#94A3B8]">
            Enter text in any language above, choose your target output (including{' '}
            <span className="font-medium text-slate-700 dark:text-slate-200">Manglish</span>), and click{' '}
            <span className="font-medium text-slate-700 dark:text-slate-200">Translate</span>.
          </p>
        </section>
      )}

      {!isLoading && !apiError && resultMeta && (
        <section
          aria-label="Translation result"
          className="surface-3d animate-surface-in rounded-2xl border p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-[#263248]">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">Translation</h2>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-[#0D1526] dark:text-slate-300 dark:ring-1 dark:ring-[#263248]">
                  Detected: {resultMeta.detected_source_language}
                </span>
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium capitalize text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300 dark:ring-1 dark:ring-indigo-500/30">
                  {resultMeta.target_language}
                </span>
                <ResponseTimeBadge durationMs={responseTimeMs} />
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                Editable output · Model: {resultMeta.model_used}{' '}
                {resultMeta.is_mock ? '(Mock)' : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleClearResult}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-[#263248] dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-[#1C263B]"
              >
                <Eraser className="h-3.5 w-3.5" />
                Clear
              </button>

              <button
                type="button"
                onClick={() => void handleTranslate()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-[#263248] dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-[#1C263B]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Translate Again
              </button>

              <button
                type="button"
                onClick={() => void copyText('translation-output', editedTranslation)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  copiedKey === 'translation-output'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'border-slate-900 bg-slate-900 text-white hover:bg-slate-800 dark:border-indigo-500/60 dark:bg-indigo-600 dark:hover:bg-indigo-500'
                }`}
              >
                {copiedKey === 'translation-output' ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Translation
                  </>
                )}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="translated-text-output" className="sr-only">
              Translated text
            </label>
            <textarea
              id="translated-text-output"
              rows={6}
              value={editedTranslation}
              onChange={(e) => setEditedTranslation(e.target.value)}
              className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50/40 px-3.5 py-2.5 text-[15px] leading-relaxed text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15 dark:border-[#263248] dark:bg-[#0D1526] dark:text-[#F1F5F9] dark:focus:bg-[#0D1526]"
            />
          </div>
        </section>
      )}
    </div>
  );
}
