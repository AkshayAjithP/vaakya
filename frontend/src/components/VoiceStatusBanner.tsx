import { AlertCircle, Mic, X } from 'lucide-react';
import type {
  SpeechErrorCode,
  SpeechRecognitionStatus,
} from '../hooks/useSpeechRecognition';

interface VoiceStatusBannerProps {
  status: SpeechRecognitionStatus;
  errorCode: SpeechErrorCode | null;
  interimTranscript?: string;
  onDismiss?: () => void;
}

function getStatusMessage(
  status: SpeechRecognitionStatus,
  errorCode: SpeechErrorCode | null,
): { text: string; isAlert: boolean } | null {
  if (status === 'unsupported' || errorCode === 'unsupported') {
    return {
      text: 'Voice input is not supported in this browser. Try Chrome, Edge, or Safari.',
      isAlert: true,
    };
  }
  if (status === 'permission_denied' || errorCode === 'permission_denied') {
    return {
      text: 'Microphone access was denied. Allow microphone permission in your browser settings and try again.',
      isAlert: true,
    };
  }
  if (status === 'error') {
    if (errorCode === 'mic_unavailable') {
      return {
        text: 'No microphone was detected. Connect a microphone and try again.',
        isAlert: true,
      };
    }
    if (errorCode === 'no_speech') {
      return {
        text: 'No speech detected. Speak clearly into your microphone and try again.',
        isAlert: true,
      };
    }
    if (errorCode === 'network') {
      return {
        text: 'Speech recognition encountered a network or browser service error. Check your connection and try again.',
        isAlert: true,
      };
    }
    return {
      text: 'Voice input could not be completed. You can continue typing or try again.',
      isAlert: true,
    };
  }
  if (status === 'requesting_permission') {
    return {
      text: 'Requesting microphone permission… Please allow access in your browser.',
      isAlert: false,
    };
  }
  if (status === 'listening' || status === 'transcribing') {
    return {
      text: 'Listening… Browser speech recognition may process audio via your browser provider. Click Stop when finished.',
      isAlert: false,
    };
  }
  if (status === 'stopped') {
    return {
      text: 'Voice input stopped. Review or edit your text before submitting.',
      isAlert: false,
    };
  }
  return null;
}

export function VoiceStatusBanner({
  status,
  errorCode,
  interimTranscript = '',
  onDismiss,
}: VoiceStatusBannerProps) {
  if (status === 'idle') return null;

  const message = getStatusMessage(status, errorCode);
  if (!message) return null;

  const isListening =
    status === 'requesting_permission' ||
    status === 'listening' ||
    status === 'transcribing';

  return (
    <div
      role={message.isAlert ? 'alert' : 'status'}
      aria-live="polite"
      className={`mt-2.5 flex items-start justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
        message.isAlert
          ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300'
          : isListening
            ? 'border-indigo-200 bg-indigo-50/80 text-indigo-800 dark:border-indigo-500/40 dark:bg-indigo-950/50 dark:text-indigo-200'
            : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-[#263248] dark:bg-[#0D1526] dark:text-[#94A3B8]'
      }`}
    >
      <div className="flex min-w-0 items-start gap-2">
        {message.isAlert ? (
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <Mic
            className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
              isListening ? 'animate-pulse text-rose-600 dark:text-rose-400' : ''
            }`}
            aria-hidden="true"
          />
        )}
        <div className="min-w-0 space-y-0.5">
          <p className="leading-relaxed">{message.text}</p>
          {interimTranscript && isListening && (
            <p className="truncate italic text-indigo-700/90 dark:text-indigo-300/90">
              “{interimTranscript}”
            </p>
          )}
        </div>
      </div>

      {!isListening && onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss voice status"
          className="shrink-0 rounded p-0.5 opacity-70 transition hover:opacity-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
