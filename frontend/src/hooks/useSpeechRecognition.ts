import { useCallback, useEffect, useRef, useState } from 'react';

export type SpeechRecognitionStatus =
  | 'idle'
  | 'requesting_permission'
  | 'listening'
  | 'transcribing'
  | 'stopped'
  | 'permission_denied'
  | 'unsupported'
  | 'error';

export type SpeechErrorCode =
  | 'permission_denied'
  | 'mic_unavailable'
  | 'no_speech'
  | 'network'
  | 'unsupported'
  | 'unknown';

export const SPEECH_LANGUAGE_CODES = {
  english: 'en-IN',
  malayalam: 'ml-IN',
  hindi: 'hi-IN',
  marathi: 'mr-IN',
} as const;

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence?: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

export interface SpeechRecognitionInstanceLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives?: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export type SpeechRecognitionConstructorLike = new () => SpeechRecognitionInstanceLike;

interface WindowWithSpeech extends Window {
  SpeechRecognition?: SpeechRecognitionConstructorLike;
  webkitSpeechRecognition?: SpeechRecognitionConstructorLike;
}

export function getSpeechRecognitionConstructor(): SpeechRecognitionConstructorLike | null {
  if (typeof window === 'undefined') return null;
  const win = window as WindowWithSpeech;
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function appendSpeechTranscript(
  existing: string,
  addition: string,
  maxLength?: number,
): string {
  const cleaned = addition.trim();
  if (!cleaned) return existing;

  const needsSpace = existing.length > 0 && !/\s$/.test(existing);
  const combined = needsSpace ? `${existing} ${cleaned}` : `${existing}${cleaned}`;

  if (typeof maxLength === 'number' && maxLength >= 0 && combined.length > maxLength) {
    return combined.slice(0, maxLength);
  }
  return combined;
}

// Track active global instance so only one browser speech session runs at a time.
let activeGlobalRecognition: SpeechRecognitionInstanceLike | null = null;
let activeGlobalDeactivate: (() => void) | null = null;

export interface UseSpeechRecognitionOptions {
  value: string;
  onTextChange: (nextValue: string) => void;
  lang?: string;
  continuous?: boolean;
  interimResults?: boolean;
  maxLength?: number;
}

export interface UseSpeechRecognitionResult {
  isSupported: boolean;
  isListening: boolean;
  status: SpeechRecognitionStatus;
  errorCode: SpeechErrorCode | null;
  interimTranscript: string;
  start: () => void;
  stop: () => void;
  resetStatus: () => void;
}

export function useSpeechRecognition({
  value,
  onTextChange,
  lang = SPEECH_LANGUAGE_CODES.english,
  continuous = true,
  interimResults = true,
  maxLength,
}: UseSpeechRecognitionOptions): UseSpeechRecognitionResult {
  const constructor = getSpeechRecognitionConstructor();
  const isSupported = constructor !== null;

  const [status, setStatus] = useState<SpeechRecognitionStatus>(() =>
    isSupported ? 'idle' : 'unsupported',
  );
  const [errorCode, setErrorCode] = useState<SpeechErrorCode | null>(() =>
    isSupported ? null : 'unsupported',
  );
  const [interimTranscript, setInterimTranscript] = useState('');

  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const latestValueRef = useRef(value);
  const onTextChangeRef = useRef(onTextChange);
  const lastFinalIndexRef = useRef<number>(-1);
  const manualStopRef = useRef(false);
  const hadErrorRef = useRef(false);

  useEffect(() => {
    latestValueRef.current = value;
  }, [value]);

  useEffect(() => {
    onTextChangeRef.current = onTextChange;
  }, [onTextChange]);

  const cleanupInstance = useCallback((instance: SpeechRecognitionInstanceLike | null, abort: boolean) => {
    if (!instance) return;
    instance.onstart = null;
    instance.onresult = null;
    instance.onerror = null;
    instance.onend = null;
    try {
      if (abort) {
        instance.abort();
      } else {
        instance.stop();
      }
    } catch {
      // Ignore browser errors when recognition is already stopped
    }
    if (activeGlobalRecognition === instance) {
      activeGlobalRecognition = null;
      activeGlobalDeactivate = null;
    }
    if (recognitionRef.current === instance) {
      recognitionRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cleanupInstance(recognitionRef.current, true);
    };
  }, [cleanupInstance]);

  const stop = useCallback(() => {
    manualStopRef.current = true;
    setInterimTranscript('');
    const instance = recognitionRef.current;
    if (!instance) {
      setStatus((prev) =>
        prev === 'listening' || prev === 'transcribing' || prev === 'requesting_permission'
          ? 'stopped'
          : prev,
      );
      return;
    }
    try {
      instance.stop();
    } catch {
      cleanupInstance(instance, true);
      setStatus('stopped');
    }
  }, [cleanupInstance]);

  const start = useCallback(() => {
    const Ctor = getSpeechRecognitionConstructor();
    if (!Ctor) {
      setStatus('unsupported');
      setErrorCode('unsupported');
      return;
    }

    if (activeGlobalRecognition && activeGlobalRecognition !== recognitionRef.current) {
      const prevDeactivate = activeGlobalDeactivate;
      cleanupInstance(activeGlobalRecognition, true);
      prevDeactivate?.();
    }
    if (recognitionRef.current) {
      cleanupInstance(recognitionRef.current, true);
    }

    manualStopRef.current = false;
    hadErrorRef.current = false;
    lastFinalIndexRef.current = -1;
    setErrorCode(null);
    setInterimTranscript('');
    setStatus('requesting_permission');

    const recognition = new Ctor();
    recognition.lang = lang;
    recognition.continuous = continuous;
    recognition.interimResults = interimResults;

    recognition.onstart = () => {
      setStatus('listening');
      setErrorCode(null);
    };

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      let interim = '';
      const startIndex = Math.max(0, event.resultIndex ?? 0);

      for (let i = startIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result?.[0]?.transcript ?? '';
        if (!transcript) continue;

        if (result.isFinal) {
          if (i <= lastFinalIndexRef.current) {
            continue;
          }
          lastFinalIndexRef.current = i;
          const next = appendSpeechTranscript(
            latestValueRef.current,
            transcript,
            maxLength,
          );
          if (next !== latestValueRef.current) {
            latestValueRef.current = next;
            onTextChangeRef.current(next);
          }
        } else {
          interim = interim ? `${interim} ${transcript.trim()}` : transcript.trim();
        }
      }

      setInterimTranscript(interim);
      setStatus(interim ? 'transcribing' : 'listening');
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      hadErrorRef.current = true;
      setInterimTranscript('');

      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setStatus('permission_denied');
        setErrorCode('permission_denied');
      } else if (event.error === 'audio-capture') {
        setStatus('error');
        setErrorCode('mic_unavailable');
      } else if (event.error === 'no-speech') {
        setStatus('error');
        setErrorCode('no_speech');
      } else if (event.error === 'network') {
        setStatus('error');
        setErrorCode('network');
      } else if (event.error === 'aborted' && manualStopRef.current) {
        setStatus('stopped');
        setErrorCode(null);
      } else {
        setStatus('error');
        setErrorCode('unknown');
      }
      cleanupInstance(recognition, true);
    };

    recognition.onend = () => {
      setInterimTranscript('');
      recognition.onstart = null;
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      if (activeGlobalRecognition === recognition) {
        activeGlobalRecognition = null;
        activeGlobalDeactivate = null;
      }
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
      }
      if (!hadErrorRef.current) {
        setStatus('stopped');
      }
    };

    recognitionRef.current = recognition;
    activeGlobalRecognition = recognition;
    activeGlobalDeactivate = () => {
      setInterimTranscript('');
      setStatus('stopped');
    };

    try {
      recognition.start();
    } catch {
      cleanupInstance(recognition, true);
      setStatus('error');
      setErrorCode('unknown');
    }
  }, [cleanupInstance, continuous, interimResults, lang, maxLength]);

  const resetStatus = useCallback(() => {
    setErrorCode(isSupported ? null : 'unsupported');
    setInterimTranscript('');
    setStatus(isSupported ? 'idle' : 'unsupported');
  }, [isSupported]);

  const isListening =
    status === 'requesting_permission' ||
    status === 'listening' ||
    status === 'transcribing';

  return {
    isSupported,
    isListening,
    status,
    errorCode,
    interimTranscript,
    start,
    stop,
    resetStatus,
  };
}
