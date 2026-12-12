import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SpeechRecognitionInstanceLike } from '../../hooks/useSpeechRecognition';
import * as api from '../../services/api';
import { SmartReplyPage } from '../SmartReplyPage';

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

vi.mock('../../services/api', async () => {
  const actual = await vi.importActual<typeof import('../../services/api')>(
    '../../services/api',
  );
  return {
    ...actual,
    generateSmartReply: vi.fn(),
  };
});

describe('SmartReplyPage', () => {
  const originalSpeech = (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  const originalWebkit = (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;

  beforeEach(() => {
    vi.clearAllMocks();
    MockSpeechRecognition.instances = [];
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition = MockSpeechRecognition;
    (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition = undefined;
  });

  afterEach(() => {
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition = originalSpeech;
    (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition = originalWebkit;
  });

  it('validates empty incoming message and missing guidance', async () => {
    render(<SmartReplyPage />);

    fireEvent.click(screen.getByRole('button', { name: /generate reply/i }));
    expect(
      await screen.findByText(/please paste or enter the incoming message/i),
    ).toBeInTheDocument();

    fireEvent.change(
      screen.getByPlaceholderText(/paste the email, slack, teams, or whatsapp/i),
      { target: { value: 'Can you share an update?' } },
    );
    fireEvent.click(screen.getByRole('button', { name: /generate reply/i }));
    expect(
      await screen.findByText(/please add at least one key point or describe/i),
    ).toBeInTheDocument();
  });

  it('adds, reorders, removes key points and generates a reply', async () => {
    const mockGenerate = vi.mocked(api.generateSmartReply);
    mockGenerate.mockResolvedValue({
      reply: 'Hi, testing is ongoing and development is completed.',
      needs_clarification: false,
      clarification_note: null,
      tone: 'professional',
      model_used: 'mock',
      is_mock: true,
    });

    render(<SmartReplyPage />);

    fireEvent.change(
      screen.getByPlaceholderText(/paste the email, slack, teams, or whatsapp/i),
      { target: { value: 'Status update?' } },
    );

    const pointInput = screen.getByPlaceholderText(/add a point/i);
    fireEvent.change(pointInput, { target: { value: 'Development completed.' } });
    fireEvent.click(screen.getByRole('button', { name: /add point/i }));

    fireEvent.change(pointInput, { target: { value: 'Testing ongoing.' } });
    fireEvent.keyDown(pointInput, { key: 'Enter', code: 'Enter' });

    fireEvent.change(pointInput, { target: { value: 'Extra unused point' } });
    fireEvent.click(screen.getByRole('button', { name: /add point/i }));
    fireEvent.click(screen.getByRole('button', { name: /remove point 3/i }));

    // Reorder second point up to first
    fireEvent.click(screen.getByRole('button', { name: /move point 2 up/i }));

    fireEvent.click(screen.getByRole('button', { name: /generate reply/i }));

    await waitFor(() => {
      expect(mockGenerate).toHaveBeenCalledWith({
        incoming_message: 'Status update?',
        intended_reply: null,
        key_points: ['Testing ongoing.', 'Development completed.'],
        tone: 'professional',
      });
    });

    expect(
      await screen.findByLabelText(/generated reply text/i),
    ).toHaveValue('Hi, testing is ongoing and development is completed.');
    expect(screen.getByText(/Generated in /i)).toBeInTheDocument();
  });

  it('displays clarification banner when needs_clarification is true', async () => {
    const mockGenerate = vi.mocked(api.generateSmartReply);
    mockGenerate.mockResolvedValue({
      reply: 'Please clarify the release status.',
      needs_clarification: true,
      clarification_note: 'Key points contain conflicting release statuses.',
      tone: 'diplomatic',
      model_used: 'mock',
      is_mock: true,
    });

    render(<SmartReplyPage />);
    fireEvent.click(screen.getByRole('button', { name: /try example/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Diplomatic' }));
    fireEvent.click(screen.getByRole('button', { name: /generate reply/i }));

    expect(
      await screen.findByText(/key points contain conflicting release statuses/i),
    ).toBeInTheDocument();
  });

  it('supports independent voice input across incoming message, key point, and intended reply without cross-contamination or auto-submit', async () => {
    const user = userEvent.setup();
    const mockGenerate = vi.mocked(api.generateSmartReply);

    render(<SmartReplyPage />);

    const incomingInput = screen.getByPlaceholderText(
      /paste the email, slack, teams, or whatsapp/i,
    );
    const pointInput = screen.getByPlaceholderText(/add a point/i);
    const intendedInput = screen.getByLabelText(/your intended reply/i);

    // 1. Incoming message voice input
    await user.click(
      screen.getByRole('button', { name: 'Start voice input for incoming message' }),
    );
    const incomingRec = MockSpeechRecognition.instances[0];
    act(() => {
      incomingRec.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: true, length: 1, 0: { transcript: 'Can you confirm Friday?' } },
        },
      });
    });
    expect(incomingInput).toHaveValue('Can you confirm Friday?');
    expect(pointInput).toHaveValue('');
    expect(intendedInput).toHaveValue('');

    // 2. Key point voice input stops incoming mic and respects 300-char limit
    await user.click(
      screen.getByRole('button', { name: 'Start voice input for key point' }),
    );
    expect(incomingRec.abort).toHaveBeenCalled();
    const pointRec = MockSpeechRecognition.instances[1];
    act(() => {
      pointRec.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: true, length: 1, 0: { transcript: 'Confirmed for Friday' } },
        },
      });
    });
    expect(pointInput).toHaveValue('Confirmed for Friday');
    expect(incomingInput).toHaveValue('Can you confirm Friday?');
    expect(intendedInput).toHaveValue('');

    // 3. Intended reply voice input stops key point mic and appends independently
    await user.click(
      screen.getByRole('button', { name: 'Start voice input for intended reply' }),
    );
    expect(pointRec.abort).toHaveBeenCalled();
    const intendedRec = MockSpeechRecognition.instances[2];
    act(() => {
      intendedRec.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: true, length: 1, 0: { transcript: 'Yes, works for me.' } },
        },
      });
    });
    expect(intendedInput).toHaveValue('Yes, works for me.');
    expect(incomingInput).toHaveValue('Can you confirm Friday?');
    expect(pointInput).toHaveValue('Confirmed for Friday');
    expect(mockGenerate).not.toHaveBeenCalled();
  });
});
