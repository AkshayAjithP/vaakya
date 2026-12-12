import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SPEECH_LANGUAGE_CODES,
  useSpeechRecognition,
  type SpeechRecognitionInstanceLike,
} from '../useSpeechRecognition';

class MockSpeechRecognition implements SpeechRecognitionInstanceLike {
  static instances: MockSpeechRecognition[] = [];

  lang = '';
  continuous = false;
  interimResults = false;
  onstart: (() => void) | null = null;
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; length: number; [i: number]: { transcript: string } }> }) => void) | null = null;
  onerror: ((event: { error: string; message?: string }) => void) | null = null;
  onend: (() => void) | null = null;

  start = vi.fn(() => {
    this.onstart?.();
  });
  stop = vi.fn(() => {
    this.onend?.();
  });
  abort = vi.fn();

  constructor() {
    MockSpeechRecognition.instances.push(this);
  }
}

describe('useSpeechRecognition', () => {
  const originalSpeech = (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  const originalWebkit = (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;

  beforeEach(() => {
    MockSpeechRecognition.instances = [];
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition = MockSpeechRecognition;
    (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition = undefined;
  });

  afterEach(() => {
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition = originalSpeech;
    (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition = originalWebkit;
    vi.restoreAllMocks();
  });

  it('reports unsupported when browser has no SpeechRecognition API', () => {
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition = undefined;
    (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition = undefined;

    const onTextChange = vi.fn();
    const { result } = renderHook(() =>
      useSpeechRecognition({ value: 'Existing', onTextChange }),
    );

    expect(result.current.isSupported).toBe(false);
    expect(result.current.status).toBe('unsupported');
    expect(result.current.errorCode).toBe('unsupported');

    act(() => {
      result.current.start();
    });
    expect(onTextChange).not.toHaveBeenCalled();
  });

  it('initializes with language, starts, handles interim and final transcripts, appends to existing text, and stops', () => {
    const onTextChange = vi.fn();
    const { result } = renderHook(() =>
      useSpeechRecognition({
        value: 'Hello',
        onTextChange,
        lang: SPEECH_LANGUAGE_CODES.malayalam,
      }),
    );

    expect(result.current.isSupported).toBe(true);
    expect(result.current.status).toBe('idle');

    act(() => {
      result.current.start();
    });

    const instance = MockSpeechRecognition.instances[0];
    expect(instance.lang).toBe('ml-IN');
    expect(instance.continuous).toBe(true);
    expect(instance.interimResults).toBe(true);
    expect(result.current.status).toBe('listening');
    expect(result.current.isListening).toBe(true);

    // Interim transcript does not overwrite or commit permanently
    act(() => {
      instance.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: false, length: 1, 0: { transcript: 'world' } },
        },
      });
    });

    expect(result.current.status).toBe('transcribing');
    expect(result.current.interimTranscript).toBe('world');
    expect(onTextChange).not.toHaveBeenCalled();

    // Final transcript appends cleanly with spacing
    act(() => {
      instance.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: true, length: 1, 0: { transcript: 'world!' } },
        },
      });
    });

    expect(onTextChange).toHaveBeenCalledWith('Hello world!');
    expect(result.current.interimTranscript).toBe('');
    expect(result.current.status).toBe('listening');

    // Duplicate resultIndex emission is ignored
    act(() => {
      instance.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: true, length: 1, 0: { transcript: 'world!' } },
        },
      });
    });
    expect(onTextChange).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.stop();
    });
    expect(instance.stop).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('stopped');
    expect(result.current.isListening).toBe(false);
  });

  it('enforces maxLength when appending transcribed text', () => {
    const onTextChange = vi.fn();
    const { result } = renderHook(() =>
      useSpeechRecognition({
        value: 'Hello',
        onTextChange,
        maxLength: 9,
      }),
    );

    act(() => {
      result.current.start();
    });
    const instance = MockSpeechRecognition.instances[0];

    act(() => {
      instance.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: true, length: 1, 0: { transcript: 'everyone' } },
        },
      });
    });

    expect(onTextChange).toHaveBeenCalledWith('Hello eve');
  });

  it('handles permission denial, no-speech, and network errors cleanly', () => {
    const onTextChange = vi.fn();
    const { result } = renderHook(() =>
      useSpeechRecognition({ value: '', onTextChange }),
    );

    act(() => result.current.start());
    act(() => MockSpeechRecognition.instances[0].onerror?.({ error: 'not-allowed' }));
    expect(result.current.status).toBe('permission_denied');
    expect(result.current.errorCode).toBe('permission_denied');

    act(() => result.current.start());
    act(() => MockSpeechRecognition.instances[1].onerror?.({ error: 'no-speech' }));
    expect(result.current.status).toBe('error');
    expect(result.current.errorCode).toBe('no_speech');

    act(() => result.current.start());
    act(() => MockSpeechRecognition.instances[2].onerror?.({ error: 'network' }));
    expect(result.current.status).toBe('error');
    expect(result.current.errorCode).toBe('network');

    expect(onTextChange).not.toHaveBeenCalled();
  });

  it('aborts active recognition on unmount', () => {
    const { result, unmount } = renderHook(() =>
      useSpeechRecognition({ value: '', onTextChange: vi.fn() }),
    );

    act(() => result.current.start());
    const instance = MockSpeechRecognition.instances[0];

    unmount();
    expect(instance.abort).toHaveBeenCalledTimes(1);
  });
});
