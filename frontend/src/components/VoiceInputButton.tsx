import { Mic, MicOff, Square } from 'lucide-react';
import type { SpeechRecognitionStatus } from '../hooks/useSpeechRecognition';

interface VoiceInputButtonProps {
  status: SpeechRecognitionStatus;
  isSupported: boolean;
  disabled?: boolean;
  onStart: () => void;
  onStop: () => void;
  compact?: boolean;
  fieldLabel?: string;
  className?: string;
}

export function VoiceInputButton({
  status,
  isSupported,
  disabled = false,
  onStart,
  onStop,
  compact = false,
  fieldLabel,
  className = '',
}: VoiceInputButtonProps) {
  const isListening =
    status === 'requesting_permission' ||
    status === 'listening' ||
    status === 'transcribing';

  const isUnavailable = !isSupported;
  const isButtonDisabled = disabled || isUnavailable;

  const targetSuffix = fieldLabel ? ` for ${fieldLabel}` : '';
  const ariaLabel = isUnavailable
    ? `Voice input is not supported in this browser${targetSuffix}`
    : isListening
      ? `Stop voice input${targetSuffix}`
      : `Start voice input${targetSuffix}`;

  const handleClick = () => {
    if (isButtonDisabled) return;
    if (isListening) {
      onStop();
    } else {
      onStart();
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isButtonDisabled}
      aria-label={ariaLabel}
      aria-pressed={isListening}
      title={ariaLabel}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border text-xs font-medium transition-all disabled:cursor-not-allowed disabled:opacity-45 ${
        isListening
          ? 'border-rose-300 bg-rose-50 text-rose-700 shadow-2xs ring-1 ring-rose-500/20 hover:bg-rose-100 dark:border-rose-700/70 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-500/30 dark:hover:bg-rose-950/80'
          : 'btn-3d-secondary border-slate-200 bg-white text-slate-600 hover:text-slate-900 dark:border-[#263248] dark:bg-[#111827] dark:text-[#94A3B8] dark:hover:bg-[#1C263B] dark:hover:text-[#F1F5F9]'
      } ${compact ? 'px-2 py-1.5' : 'px-2.5 py-1'} ${className}`}
    >
      {isUnavailable ? (
        <MicOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : isListening ? (
        <>
          <span
            className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-rose-600 dark:bg-rose-400"
            aria-hidden="true"
          />
          <Square className="h-3 w-3 shrink-0 fill-current" aria-hidden="true" />
        </>
      ) : (
        <Mic className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
      )}

      {!compact && (
        <span>
          {isUnavailable ? 'Unavailable' : isListening ? 'Stop' : 'Speak'}
        </span>
      )}
    </button>
  );
}
