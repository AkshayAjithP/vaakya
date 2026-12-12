import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SpeechRecognitionInstanceLike } from '../../hooks/useSpeechRecognition';
import { WritingEditor } from '../WritingEditor';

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

function ControlledWritingEditor({
  initialValue = '',
  disabled = false,
  onSubmitSpy,
}: {
  initialValue?: string;
  disabled?: boolean;
  onSubmitSpy?: () => void;
}) {
  const [value, setValue] = useState(initialValue);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmitSpy?.();
      }}
    >
      <WritingEditor
        value={value}
        onChange={setValue}
        onClear={() => setValue('')}
        validationError={null}
        disabled={disabled}
      />
    </form>
  );
}

describe('WritingEditor', () => {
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

  it('displays character/word counts, validation error, and clear action', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onClear = vi.fn();

    render(
      <WritingEditor
        value="Hello world"
        onChange={onChange}
        onClear={onClear}
        validationError="Input required"
      />,
    );

    expect(screen.getByText('2 words')).toBeInTheDocument();
    expect(screen.getByText('11 / 5,000 characters')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Input required');

    await user.click(screen.getByRole('button', { name: /Clear Text/i }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('supports voice dictation: appends final speech, keeps interim separate, preserves on stop, and never auto-submits', async () => {
    const user = userEvent.setup();
    const onSubmitSpy = vi.fn();

    render(
      <ControlledWritingEditor
        initialValue="Existing sentence."
        onSubmitSpy={onSubmitSpy}
      />,
    );

    const micBtn = screen.getByRole('button', {
      name: 'Start voice input for original text',
    });
    await user.click(micBtn);

    const instance = MockSpeechRecognition.instances[0];
    expect(instance.lang).toBe('en-IN');
    expect(screen.getByRole('status')).toHaveTextContent(/Listening…/);

    // Interim speech shown in banner, not committed to textarea
    act(() => {
      instance.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: false, length: 1, 0: { transcript: 'speaking now' } },
        },
      });
    });
    expect(screen.getByText(/speaking now/)).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('Existing sentence.');

    // Final speech appended cleanly without overwriting existing text
    act(() => {
      instance.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: true, length: 1, 0: { transcript: 'New dictated sentence.' } },
        },
      });
    });
    expect(screen.getByRole('textbox')).toHaveValue(
      'Existing sentence. New dictated sentence.',
    );

    // Stop preserves text and does not trigger form/AI submission
    await user.click(
      screen.getByRole('button', { name: 'Stop voice input for original text' }),
    );
    expect(screen.getByRole('textbox')).toHaveValue(
      'Existing sentence. New dictated sentence.',
    );
    expect(onSubmitSpy).not.toHaveBeenCalled();
  });

  it('enforces MAX_INPUT_CHARS and disables microphone while AI loading', () => {
    const { rerender } = render(
      <ControlledWritingEditor initialValue={'a'.repeat(4996)} disabled={false} />,
    );

    const micBtn = screen.getByRole('button', {
      name: 'Start voice input for original text',
    });
    expect(micBtn).toBeEnabled();

    act(() => {
      micBtn.click();
    });
    const instance = MockSpeechRecognition.instances[0];
    act(() => {
      instance.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: true, length: 1, 0: { transcript: '123456789' } },
        },
      });
    });
    expect(screen.getByRole('textbox')).toHaveValue(`${'a'.repeat(4996)} 123`);

    // Loading state disables microphone
    rerender(<ControlledWritingEditor initialValue="test" disabled={true} />);
    expect(
      screen.getByRole('button', { name: /voice input for original text/i }),
    ).toBeDisabled();
  });
});
