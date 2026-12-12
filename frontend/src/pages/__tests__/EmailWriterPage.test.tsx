import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SpeechRecognitionInstanceLike } from '../../hooks/useSpeechRecognition';
import * as api from '../../services/api';
import { EmailWriterPage } from '../EmailWriterPage';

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

describe('EmailWriterPage', () => {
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

  it('validates empty inputs, generates email, supports editing, copying, and regeneration', async () => {
    const user = userEvent.setup();
    const generateSpy = vi.spyOn(api, 'generateEmail').mockResolvedValue({
      subject: 'Leave Request for Tomorrow and Friday',
      body: 'Hi [Recipient Name],\n\nI am unwell and requesting leave.\n\nBest regards,\n[Your Name]',
      tone: 'professional',
      model_used: 'mock',
      is_mock: true,
    });

    const writeTextSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextSpy },
      configurable: true,
    });

    render(<EmailWriterPage />);

    // Empty submit shows validation error
    await user.click(screen.getByRole('button', { name: /Generate Email/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Please enter an email topic or purpose.',
    );

    // Fill via Try Example and generate
    await user.click(screen.getByRole('button', { name: /Try Example/i }));
    await user.click(screen.getByRole('button', { name: /Generate Email/i }));

    expect(generateSpy).toHaveBeenCalledWith({
      topic: 'Requesting leave for two days',
      key_points: expect.stringContaining('Request leave tomorrow and Friday'),
      tone: 'professional',
    });

    const subjectInput = await screen.findByLabelText(/Suggested Subject/i);
    expect(subjectInput).toHaveValue('Leave Request for Tomorrow and Friday');
    expect(screen.getByText(/Generated in /i)).toBeInTheDocument();

    // Edit subject and copy
    await user.clear(subjectInput);
    await user.type(subjectInput, 'Updated Leave Subject');
    await user.click(screen.getByRole('button', { name: /Copy Subject/i }));
    expect(writeTextSpy).toHaveBeenCalledWith('Updated Leave Subject');

    // Copy full email
    await user.click(screen.getByRole('button', { name: /Copy Email/i }));
    expect(writeTextSpy).toHaveBeenLastCalledWith(
      expect.stringContaining('Subject: Updated Leave Subject'),
    );

    // Switch tone and regenerate
    await user.click(screen.getByRole('button', { name: 'Polite' }));
    await user.click(screen.getByRole('button', { name: /Regenerate/i }));
    expect(generateSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ tone: 'polite' }),
    );
  });

  it('supports independent voice input for topic and key points with character limits and no auto-submit', async () => {
    const user = userEvent.setup();
    const generateSpy = vi.spyOn(api, 'generateEmail');

    render(<EmailWriterPage />);

    const topicInput = screen.getByRole('textbox', { name: /Email topic \/ subject/i });
    const pointsInput = screen.getByRole('textbox', { name: /Key points/i });

    await user.click(
      screen.getByRole('button', { name: 'Start voice input for email topic' }),
    );
    const topicRec = MockSpeechRecognition.instances[0];
    expect(topicRec.lang).toBe('en-IN');

    act(() => {
      topicRec.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: true, length: 1, 0: { transcript: 'Leave request' } },
        },
      });
    });
    expect(topicInput).toHaveValue('Leave request');
    expect(pointsInput).toHaveValue('');

    // Switching to Key Points mic stops Topic mic and dictates independently
    await user.click(
      screen.getByRole('button', { name: 'Start voice input for key points' }),
    );
    expect(topicRec.abort).toHaveBeenCalled();
    const pointsRec = MockSpeechRecognition.instances[1];
    act(() => {
      pointsRec.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: true, length: 1, 0: { transcript: 'Need rest tomorrow' } },
        },
      });
    });
    expect(pointsInput).toHaveValue('Need rest tomorrow');
    expect(topicInput).toHaveValue('Leave request');

    // Enforce 300-char topic limit
    await user.click(
      screen.getByRole('button', { name: 'Stop voice input for key points' }),
    );
    fireEvent.change(topicInput, { target: { value: 't'.repeat(298) } });
    await user.click(
      screen.getByRole('button', { name: 'Start voice input for email topic' }),
    );
    const topicRec2 = MockSpeechRecognition.instances[2];
    act(() => {
      topicRec2.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: true, length: 1, 0: { transcript: '12345' } },
        },
      });
    });
    expect((topicInput as HTMLInputElement).value.length).toBe(300);
    expect(generateSpy).not.toHaveBeenCalled();
  });
});
