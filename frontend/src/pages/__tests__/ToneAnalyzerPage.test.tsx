import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../../context/ThemeContext';
import type { SpeechRecognitionInstanceLike } from '../../hooks/useSpeechRecognition';
import * as api from '../../services/api';
import type { ToneAnalysisResponse } from '../../types/writing';
import { ToneAnalyzerPage } from '../ToneAnalyzerPage';
import { WritingStudio } from '../WritingStudio';

class MockSpeechRecognition implements SpeechRecognitionInstanceLike {
  static instances: MockSpeechRecognition[] = [];
  lang = '';
  continuous = false;
  interimResults = false;
  onstart: (() => void) | null = null;
  onresult:
    | ((event: {
        resultIndex: number;
        results: ArrayLike<{
          isFinal: boolean;
          length: number;
          [i: number]: { transcript: string };
        }>;
      }) => void)
    | null = null;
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
    analyzeTone: vi.fn(),
    checkHealth: vi.fn().mockResolvedValue({
      status: 'ok',
      app_name: 'Vaakya',
      version: '0.1.0',
      mode: 'mock',
    }),
    getCurrentUser: vi.fn().mockResolvedValue({
      id: 'u1',
      email: 'user@example.com',
      full_name: 'Test User',
      role: 'user',
      auth_provider: 'google',
      is_active: true,
    }),
    fetchPreferences: vi.fn().mockResolvedValue({
      preferred_tones: ['natural', 'polite'],
      default_mode: 'grammar',
      preferred_model: null,
      auto_explain: false,
      compact_view: false,
    }),
    fetchAvailableModels: vi.fn().mockResolvedValue({
      items: [],
      effective_model_id: 'mock',
      preferred_model_id: null,
      default_model_id: 'mock',
    }),
  };
});

function makeAnalysisResponse(
  overrides: Partial<ToneAnalysisResponse> = {},
): ToneAnalysisResponse {
  return {
    original_text: 'Please send the report by Friday.',
    summary: 'The message is direct, professional, and clear.',
    primary_tone: { tone: 'direct', confidence: 'high' },
    secondary_tones: [{ tone: 'professional', confidence: 'medium' }],
    emotional_signals: [
      {
        emotion: 'confidence',
        intensity: 'moderate',
        confidence: 'medium',
        evidence: 'Please send the report by Friday.',
      },
    ],
    communication_quality: {
      politeness: { level: 'moderate', note: 'Respectful imperative phrasing.' },
      professionalism: { level: 'high', note: 'Well suited for workplace use.' },
      assertiveness: { level: 'assertive', note: 'Clear deadline without hostility.' },
      clarity: { level: 'clear', note: 'Action and timeline are explicit.' },
      conciseness: { level: 'concise', note: 'No unnecessary filler.' },
    },
    recipient_perception: {
      likely_interpretation: 'Recipient will view this as an efficient request.',
      potential_risks: ['Could feel abrupt without a brief greeting.'],
      context_sufficiency: 'limited',
      uncertainty_note: 'No prior thread context was provided.',
    },
    evidence_phrases: [
      {
        phrase: 'Please send the report by Friday.',
        signal: 'direct / polite',
        explanation: 'Combines a polite marker with a firm deadline.',
      },
    ],
    improvement_suggestions: ['Add a brief greeting if starting a new thread.'],
    suggested_alternative: 'Hi, could you please send the report by Friday?',
    model_used: 'openai/gpt-4o-mini',
    is_mock: false,
    usage: { total_tokens: 150 },
    ...overrides,
  };
}

describe('ToneAnalyzerPage', () => {
  const originalSpeech = (window as unknown as { SpeechRecognition?: unknown })
    .SpeechRecognition;
  const originalWebkit = (window as unknown as { webkitSpeechRecognition?: unknown })
    .webkitSpeechRecognition;

  beforeEach(() => {
    vi.clearAllMocks();
    MockSpeechRecognition.instances = [];
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition =
      MockSpeechRecognition;
    (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition =
      undefined;
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
    });
  });

  afterEach(() => {
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition =
      originalSpeech;
    (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition =
      originalWebkit;
  });

  it('renders page header, empty state, and validates empty/character limits', async () => {
    render(<ToneAnalyzerPage />);

    expect(screen.getByText('Tone & Emotion Analyzer')).toBeInTheDocument();
    expect(
      screen.getByText('Understand how your message sounds before you send it.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Ready to analyze your message')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /analyze tone/i }));
    expect(
      await screen.findByText(/please enter a message to analyze/i),
    ).toBeInTheDocument();

    const textarea = screen.getByRole('textbox', { name: /message to analyze/i });
    expect(textarea).toHaveAttribute('maxLength', '5000');
    const contextInput = screen.getByLabelText(/optional audience or channel context/i);
    expect(contextInput).toHaveAttribute('maxLength', '300');
  });

  it('shows loading state and renders all analysis sections on success', async () => {
    let resolveFn!: (val: ToneAnalysisResponse) => void;
    const mockAnalyze = vi.mocked(api.analyzeTone);
    mockAnalyze.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFn = resolve;
        }),
    );

    render(<ToneAnalyzerPage />);

    fireEvent.change(screen.getByRole('textbox', { name: /message to analyze/i }), {
      target: { value: 'Please send the report by Friday.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Message to manager' }));
    fireEvent.click(screen.getByRole('button', { name: /analyze tone/i }));

    expect(await screen.findByText(/analyzing tone…/i)).toBeInTheDocument();
    expect(mockAnalyze).toHaveBeenCalledWith({
      text: 'Please send the report by Friday.',
      context: 'Message to manager',
    });

    await act(async () => {
      resolveFn(makeAnalysisResponse());
    });

    expect(await screen.findByText('Overall Summary')).toBeInTheDocument();
    expect(
      screen.getByText('The message is direct, professional, and clear.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Primary Tone')).toBeInTheDocument();
    expect(screen.getByText('Secondary Tones')).toBeInTheDocument();
    expect(screen.getByText('Emotional Signals')).toBeInTheDocument();
    expect(screen.getByText('Confidence')).toBeInTheDocument();
    expect(screen.getByText('Communication Quality')).toBeInTheDocument();
    expect(screen.getByText('Politeness')).toBeInTheDocument();
    expect(screen.getByText('Professionalism')).toBeInTheDocument();
    expect(screen.getByText('Assertiveness')).toBeInTheDocument();
    expect(screen.getByText('Clarity')).toBeInTheDocument();
    expect(screen.getByText('Conciseness')).toBeInTheDocument();
    expect(screen.getByText('Recipient Perception')).toBeInTheDocument();
    expect(
      screen.getByText('No prior thread context was provided.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Evidence Phrases')).toBeInTheDocument();
    expect(screen.getByText('Improvement Suggestions')).toBeInTheDocument();
    expect(screen.getByText('Suggested Alternative Wording')).toBeInTheDocument();
    expect(screen.getByText(/generated in/i)).toBeInTheDocument();
  });

  it('omits suggested alternative section when suggested_alternative is null', async () => {
    vi.mocked(api.analyzeTone).mockResolvedValue(
      makeAnalysisResponse({ suggested_alternative: null }),
    );

    render(<ToneAnalyzerPage />);
    fireEvent.change(screen.getByRole('textbox', { name: /message to analyze/i }), {
      target: { value: 'Looks good to me.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /analyze tone/i }));

    expect(await screen.findByText('Overall Summary')).toBeInTheDocument();
    expect(
      screen.queryByText('Suggested Alternative Wording'),
    ).not.toBeInTheDocument();
  });

  it('supports copy, Rewrite in Studio handoff, and requires explicit confirmation before replacing editor text', async () => {
    const onProceed = vi.fn();
    vi.mocked(api.analyzeTone).mockResolvedValue(makeAnalysisResponse());

    render(<ToneAnalyzerPage onProceedToRewrite={onProceed} />);
    const textarea = screen.getByRole('textbox', { name: /message to analyze/i }) as HTMLTextAreaElement;
    fireEvent.change(textarea, {
      target: { value: 'Please send the report by Friday.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /analyze tone/i }));

    await screen.findByText('Suggested Alternative Wording');

    fireEvent.click(screen.getByRole('button', { name: /copy/i }));
    await waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        'Hi, could you please send the report by Friday?',
      );
    });

    // Clicking Replace Editor Text opens confirmation without overwriting original text yet
    fireEvent.click(screen.getByRole('button', { name: /replace editor text/i }));
    expect(
      screen.getByRole('alertdialog', { name: /confirm replacing editor text/i }),
    ).toBeInTheDocument();
    expect(textarea.value).toBe('Please send the report by Friday.');

    // Cancel keeps original text
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(textarea.value).toBe('Please send the report by Friday.');

    // Confirm Replace updates editor text
    fireEvent.click(screen.getByRole('button', { name: /replace editor text/i }));
    fireEvent.click(screen.getByRole('button', { name: /confirm replace/i }));
    expect(textarea.value).toBe('Hi, could you please send the report by Friday?');

    // Rewrite in Studio transfers the suggested alternative
    fireEvent.click(screen.getByRole('button', { name: /rewrite in studio/i }));
    expect(onProceed).toHaveBeenCalledWith(
      'Hi, could you please send the report by Friday?',
    );
  });

  it('handles 422 validation, 429 rate-limit, and 502 provider errors', async () => {
    const mockAnalyze = vi.mocked(api.analyzeTone);
    render(<ToneAnalyzerPage />);

    fireEvent.change(screen.getByRole('textbox', { name: /message to analyze/i }), {
      target: { value: 'Test message' },
    });

    mockAnalyze.mockRejectedValueOnce(new api.ApiError('Invalid input text.', 422));
    fireEvent.click(screen.getByRole('button', { name: /analyze tone/i }));
    expect(await screen.findByText('Invalid input text.')).toBeInTheDocument();

    mockAnalyze.mockRejectedValueOnce(new api.ApiError('Rate limit exceeded.', 429));
    fireEvent.click(screen.getByRole('button', { name: /analyze tone/i }));
    expect(await screen.findByText('Rate limit exceeded.')).toBeInTheDocument();

    mockAnalyze.mockRejectedValueOnce(
      new api.ApiError('OpenRouter bad gateway error.', 502),
    );
    fireEvent.click(screen.getByRole('button', { name: /analyze tone/i }));
    expect(
      await screen.findByText('OpenRouter bad gateway error.'),
    ).toBeInTheDocument();
  });

  it('appends voice input with en-IN default and does not auto-submit', async () => {
    const mockAnalyze = vi.mocked(api.analyzeTone);
    render(<ToneAnalyzerPage />);

    const textarea = screen.getByRole('textbox', { name: /message to analyze/i }) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'Existing draft.' } });

    fireEvent.click(
      screen.getByRole('button', { name: /start voice input for message to analyze/i }),
    );
    const recognition = MockSpeechRecognition.instances[0];
    expect(recognition).toBeDefined();
    expect(recognition.lang).toBe('en-IN');

    act(() => {
      recognition.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: {
            isFinal: true,
            length: 1,
            0: { transcript: 'Please review today' },
          },
        },
      });
    });

    expect(textarea.value).toBe('Existing draft. Please review today');
    expect(mockAnalyze).not.toHaveBeenCalled();
  });

  it('is accessible from WritingStudio sidebar navigation', async () => {
    render(
      <ThemeProvider>
        <WritingStudio />
      </ThemeProvider>,
    );

    const navButton = await screen.findByRole('button', { name: /tone analyzer/i });
    fireEvent.click(navButton);

    const matches = await screen.findAllByText(
      'Understand how your message sounds before you send it.',
    );
    expect(matches.length).toBeGreaterThanOrEqual(1);
  });
});
