import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SpeechRecognitionInstanceLike } from '../../hooks/useSpeechRecognition';
import * as api from '../../services/api';
import { TranslatePage } from '../TranslatePage';

class MockSpeechRecognition implements SpeechRecognitionInstanceLike {
  static instances: MockSpeechRecognition[] = [];
  lang = '';
  continuous = false;
  interimResults = false;
  onstart: (() => void) | null = null;
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; length: number; [i: number]: { transcript: string } }> }) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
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

describe('TranslatePage', () => {
  const originalSpeech = (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  const originalWebkit = (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;

  beforeEach(() => {
    vi.restoreAllMocks();
    MockSpeechRecognition.instances = [];
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition = MockSpeechRecognition;
    (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition = undefined;
  });

  afterEach(() => {
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition = originalSpeech;
    (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition = originalWebkit;
  });

  it('validates empty input, translates into Manglish, supports editing, copying, and re-translating', async () => {
    const user = userEvent.setup();
    const translateSpy = vi.spyOn(api, 'translateText').mockResolvedValue({
      original_text: 'ഞാൻ ഇന്ന് ഓഫീസിൽ വരില്ല. എനിക്ക് സുഖമില്ല.',
      detected_source_language: 'Malayalam',
      target_language: 'manglish',
      translated_text: 'Njan innu office-il varilla. Enikku sukhamilla.',
      model_used: 'mock',
      is_mock: true,
    });

    const writeTextSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextSpy },
      configurable: true,
    });

    render(<TranslatePage />);

    for (const label of ['English', 'Malayalam', 'Hindi', 'Marathi', 'Manglish']) {
      expect(screen.getByRole('button', { name: new RegExp(`^${label}\\b`, 'i') })).toBeInTheDocument();
    }

    // Empty submit shows validation error
    await user.click(screen.getByRole('button', { name: /^Translate$/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Please enter or paste text to translate.',
    );

    // Load example and translate
    await user.click(screen.getByRole('button', { name: /Try Example/i }));
    await user.click(screen.getByRole('button', { name: /^Translate$/i }));

    expect(translateSpy).toHaveBeenCalledWith({
      text: 'ഞാൻ ഇന്ന് ഓഫീസിൽ വരില്ല. എനിക്ക് സുഖമില്ല.',
      target_language: 'manglish',
    });

    expect(await screen.findByText('Detected: Malayalam')).toBeInTheDocument();
    expect(screen.getByText(/Generated in /i)).toBeInTheDocument();
    const output = screen.getByLabelText(/Translated text/i);
    expect(output).toHaveValue('Njan innu office-il varilla. Enikku sukhamilla.');

    // Edit & Copy
    await user.clear(output);
    await user.type(output, 'Njan innu office-il varilla.');
    await user.click(screen.getByRole('button', { name: /Copy Translation/i }));
    expect(writeTextSpy).toHaveBeenCalledWith('Njan innu office-il varilla.');

    // Switch target to Hindi and Translate Again
    await user.click(screen.getByRole('button', { name: /Hindi/i }));
    await user.click(screen.getByRole('button', { name: /Translate Again/i }));
    expect(translateSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ target_language: 'hindi' }),
    );
  });

  it('supports speech language selection without altering target language, appends speech, and enforces 5000-char limit', async () => {
    const user = userEvent.setup();
    const translateSpy = vi.spyOn(api, 'translateText');

    render(<TranslatePage />);

    const speechSelect = screen.getByLabelText('Speech Language') as HTMLSelectElement;
    expect(speechSelect.value).toBe('en-IN');

    // Target language defaults to manglish and stays manglish when speech language changes
    const manglishBtn = screen.getByRole('button', { name: /Manglish/i });
    expect(manglishBtn).toHaveAttribute('aria-pressed', 'true');

    await user.selectOptions(speechSelect, 'ml-IN');
    expect(speechSelect.value).toBe('ml-IN');
    expect(manglishBtn).toHaveAttribute('aria-pressed', 'true');

    await user.selectOptions(speechSelect, 'hi-IN');
    expect(speechSelect.value).toBe('hi-IN');
    await user.selectOptions(speechSelect, 'mr-IN');
    expect(speechSelect.value).toBe('mr-IN');

    const sourceInput = screen.getByLabelText(/Source text to translate/i);
    await user.type(sourceInput, 'Prefix');

    await user.click(
      screen.getByRole('button', { name: 'Start voice input for source text' }),
    );
    const inst = MockSpeechRecognition.instances[0];
    expect(inst.lang).toBe('mr-IN');

    act(() => {
      inst.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: true, length: 1, 0: { transcript: 'नमस्कार' } },
        },
      });
    });

    expect(sourceInput).toHaveValue('Prefix नमस्कार');
    expect(translateSpy).not.toHaveBeenCalled();

    // Enforce 5000-character limit
    await user.clear(sourceInput);
    await user.click(
      screen.getByRole('button', { name: 'Stop voice input for source text' }),
    );
    const longPrefix = 'x'.repeat(4997);
    await user.click(sourceInput);
    // Set via paste/change by typing short or fireEvent
    const { fireEvent } = await import('@testing-library/react');
    fireEvent.change(sourceInput, { target: { value: longPrefix } });

    await user.click(
      screen.getByRole('button', { name: 'Start voice input for source text' }),
    );
    const inst2 = MockSpeechRecognition.instances[1];
    act(() => {
      inst2.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: true, length: 1, 0: { transcript: '123456' } },
        },
      });
    });
    expect((sourceInput as HTMLTextAreaElement).value.length).toBe(5000);
  });
});
