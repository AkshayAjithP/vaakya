import { AlertCircle, Eraser, FileText } from 'lucide-react';
import { useEffect } from 'react';
import {
  SPEECH_LANGUAGE_CODES,
  useSpeechRecognition,
} from '../hooks/useSpeechRecognition';
import { MAX_INPUT_CHARS, SAMPLE_PROMPTS } from '../utils/tones';
import { VoiceInputButton } from './VoiceInputButton';
import { VoiceStatusBanner } from './VoiceStatusBanner';

interface WritingEditorProps {
  value: string;
  onChange: (value: string) => void;
  onClear: () => void;
  validationError: string | null;
  disabled?: boolean;
}

export function WritingEditor({
  value,
  onChange,
  onClear,
  validationError,
  disabled = false,
}: WritingEditorProps) {
  const charCount = value.length;
  const wordCount = value.trim() ? value.trim().split(/\s+/).length : 0;

  const {
    isSupported,
    isListening,
    status,
    errorCode,
    interimTranscript,
    start,
    stop,
    resetStatus,
  } = useSpeechRecognition({
    value,
    onTextChange: onChange,
    lang: SPEECH_LANGUAGE_CODES.english,
    maxLength: MAX_INPUT_CHARS,
  });

  useEffect(() => {
    if (disabled && isListening) {
      stop();
    }
  }, [disabled, isListening, stop]);

  return (
    <section className="surface-3d rounded-2xl border">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3 dark:border-[#263248]">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-[#94A3B8]">
          <FileText className="h-4 w-4 text-slate-400 dark:text-slate-500" />
          <span>Original Text</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <VoiceInputButton
            status={status}
            isSupported={isSupported}
            disabled={disabled}
            fieldLabel="original text"
            onStart={start}
            onStop={stop}
          />
          {!value && (
            <button
              type="button"
              onClick={() => onChange(SAMPLE_PROMPTS[0].text)}
              disabled={disabled}
              className="btn-3d-secondary rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 disabled:opacity-50 dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
            >
              Try Example
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (isListening) stop();
              onClear();
            }}
            disabled={disabled || value.length === 0}
            className="btn-3d-secondary inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 dark:text-[#94A3B8] dark:hover:text-[#F1F5F9]"
          >
            <Eraser className="h-3.5 w-3.5" />
            Clear Text
          </button>
        </div>
      </div>

      <div className="p-4 sm:p-5">
        <label htmlFor="writing-input" className="sr-only">
          Enter text to correct and rewrite
        </label>
        <div className="inset-3d rounded-xl border border-slate-200/80 p-3.5 transition focus-within:border-indigo-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-indigo-500/15 dark:border-[#263248] dark:focus-within:border-indigo-500 dark:focus-within:bg-[#0B1120]">
          <textarea
            id="writing-input"
            rows={6}
            value={value}
            maxLength={MAX_INPUT_CHARS}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Paste or type a sentence or paragraph here. For example: I am not feeling good, can I take a leave tomorrow and Friday?"
            className="w-full resize-y border-0 bg-transparent text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:opacity-60 dark:text-[#F1F5F9] dark:placeholder:text-slate-500"
          />
        </div>

        <VoiceStatusBanner
          status={status}
          errorCode={errorCode}
          interimTranscript={interimTranscript}
          onDismiss={resetStatus}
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
        <span>{wordCount} {wordCount === 1 ? 'word' : 'words'}</span>
        <span className={charCount >= MAX_INPUT_CHARS ? 'font-medium text-amber-600 dark:text-amber-400' : ''}>
          {charCount.toLocaleString()} / {MAX_INPUT_CHARS.toLocaleString()} characters
        </span>
      </div>
    </section>
  );
}
