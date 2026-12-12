import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ResultsSection } from '../../components/ResultsSection';
import { ThemeProvider } from '../../context/ThemeContext';
import * as api from '../../services/api';
import type {
  ToneAnalysisResponse,
  TransformationOperation,
} from '../../types/writing';
import { WritingStudio } from '../WritingStudio';

vi.mock('../../services/api', async () => {
  const actual = await vi.importActual<typeof import('../../services/api')>(
    '../../services/api',
  );
  return {
    ...actual,
    correctText: vi.fn(),
    transformText: vi.fn(),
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

function makeToneAnalysisResponse(originalText: string): ToneAnalysisResponse {
  return {
    original_text: originalText,
    summary: 'Clear and professional communication.',
    primary_tone: { tone: 'professional', confidence: 'high' },
    secondary_tones: [],
    emotional_signals: [
      {
        emotion: 'confidence',
        intensity: 'subtle',
        confidence: 'medium',
        evidence: originalText,
      },
    ],
    communication_quality: {
      politeness: { level: 'high', note: 'Courteous wording.' },
      professionalism: { level: 'high', note: 'Workplace ready.' },
      assertiveness: { level: 'balanced', note: 'Balanced and clear.' },
      clarity: { level: 'clear', note: 'Easy to follow.' },
      conciseness: { level: 'concise', note: 'To the point.' },
    },
    recipient_perception: {
      likely_interpretation: 'Recipient will find this clear and respectful.',
      potential_risks: [],
      context_sufficiency: 'sufficient',
      uncertainty_note: null,
    },
    evidence_phrases: [],
    improvement_suggestions: ['No changes needed.'],
    suggested_alternative: null,
    model_used: 'mock',
    is_mock: true,
    usage: null,
  };
}

describe('Writing Studio -> Tone Analyzer handoff', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('omits Analyze Tone on empty/whitespace results and passes generated text for Grammar, Tone Rewrite, and all transformations', () => {
    const onAnalyzeTone = vi.fn();

    const { rerender } = render(
      <ResultsSection
        mode="grammar"
        result={{
          original_text: 'raw input',
          grammar_only: '   ',
          tone_results: [
            {
              tone: 'polite',
              label: 'Polite',
              description: 'Polite tone',
              corrected_text: 'Polite generated output.',
            },
          ],
          model_used: 'mock',
          is_mock: true,
        }}
        transformResult={null}
        isLoading={false}
        error={null}
        onRetry={vi.fn()}
        explanationResult={null}
        isExplaining={false}
        explanationError={null}
        isExplanationOpen={false}
        onExplain={vi.fn()}
        onToggleExplanation={vi.fn()}
        onAnalyzeTone={onAnalyzeTone}
      />,
    );

    // Only the non-empty Tone Rewrite card has Analyze Tone (empty Grammar Only does not)
    const buttons = screen.getAllByRole('button', { name: /analyze tone/i });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);
    expect(onAnalyzeTone).toHaveBeenCalledWith('Polite generated output.');
    expect(onAnalyzeTone).not.toHaveBeenCalledWith('raw input');

    // All 5 transformation operations pass their generated output, never original_text
    const ops: TransformationOperation[] = [
      'rephrase',
      'shorten',
      'expand',
      'improve_clarity',
      'custom',
    ];
    for (const op of ops) {
      onAnalyzeTone.mockClear();
      rerender(
        <ResultsSection
          mode={op}
          result={null}
          transformResult={{
            original_text: 'raw input',
            operation: op,
            results: [
              { id: '1', text: `Generated ${op} output.` },
              { id: '2', text: '   ' },
            ],
            model_used: 'mock',
            is_mock: true,
          }}
          isLoading={false}
          error={null}
          onRetry={vi.fn()}
          explanationResult={null}
          isExplaining={false}
          explanationError={null}
          isExplanationOpen={false}
          onExplain={vi.fn()}
          onToggleExplanation={vi.fn()}
          onAnalyzeTone={onAnalyzeTone}
        />,
      );

      const opButtons = screen.getAllByRole('button', { name: /analyze tone/i });
      expect(opButtons).toHaveLength(1);
      fireEvent.click(opButtons[0]);
      expect(onAnalyzeTone).toHaveBeenCalledWith(`Generated ${op} output.`);
      expect(onAnalyzeTone).not.toHaveBeenCalledWith('raw input');
    }
  });

  it('hands off Grammar Only and Tone Rewrite outputs without auto-submitting, allows editing & manual analysis, preserves studio results, and clears stale handoffs', async () => {
    vi.mocked(api.correctText).mockResolvedValue({
      original_text: 'me no happy with delay',
      grammar_only: 'I am not happy with the delay.',
      tone_results: [
        {
          tone: 'polite',
          label: 'Polite',
          description: 'Courteous tone',
          corrected_text: 'Could we please check on the current delay?',
        },
      ],
      model_used: 'mock',
      is_mock: true,
    });
    vi.mocked(api.analyzeTone).mockImplementation(async ({ text }) =>
      makeToneAnalysisResponse(text),
    );

    render(
      <ThemeProvider>
        <WritingStudio />
      </ThemeProvider>,
    );

    const studioTextarea = await screen.findByPlaceholderText(
      /paste or type a sentence or paragraph here/i,
    );
    fireEvent.change(studioTextarea, { target: { value: 'me no happy with delay' } });
    fireEvent.click(screen.getByRole('button', { name: /correct & rewrite/i }));

    await screen.findByText('I am not happy with the delay.');

    // Click Analyze Tone on Grammar Only (first Analyze Tone button)
    const analyzeButtons = screen.getAllByRole('button', { name: /analyze tone/i });
    expect(analyzeButtons).toHaveLength(2);
    fireEvent.click(analyzeButtons[0]);

    // Tone Analyzer opens prefilled with Grammar Only output, and does NOT auto-submit
    const toneTextarea = (await screen.findByRole('textbox', {
      name: /message to analyze/i,
    })) as HTMLTextAreaElement;
    expect(toneTextarea.value).toBe('I am not happy with the delay.');
    expect(api.analyzeTone).not.toHaveBeenCalled();

    // User can edit the prefilled text and manually trigger analysis
    fireEvent.change(toneTextarea, {
      target: { value: 'I am concerned about the delay. Could you share an update?' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^analyze tone$/i }));

    await waitFor(() => {
      expect(api.analyzeTone).toHaveBeenCalledWith({
        text: 'I am concerned about the delay. Could you share an update?',
        context: undefined,
      });
    });
    expect(
      await screen.findByText('Clear and professional communication.'),
    ).toBeInTheDocument();

    // Returning to Writing Studio preserves original input and generated results
    fireEvent.click(screen.getByRole('button', { name: /writing studio/i }));
    const restoredStudioTextarea = (await screen.findByPlaceholderText(
      /paste or type a sentence or paragraph here/i,
    )) as HTMLTextAreaElement;
    expect(restoredStudioTextarea.value).toBe('me no happy with delay');
    expect(screen.getByText('I am not happy with the delay.')).toBeInTheDocument();

    // Repeated handoff from Tone Rewrite replaces previous handoff text
    const secondAnalyzeButtons = screen.getAllByRole('button', {
      name: /analyze tone/i,
    });
    fireEvent.click(secondAnalyzeButtons[1]);
    const rePrefilledToneTextarea = (await screen.findByRole('textbox', {
      name: /message to analyze/i,
    })) as HTMLTextAreaElement;
    expect(rePrefilledToneTextarea.value).toBe(
      'Could we please check on the current delay?',
    );

    // Navigating away and reopening Tone Analyzer independently via Sidebar does not show stale text
    fireEvent.click(screen.getByRole('button', { name: /writing studio/i }));
    await screen.findByPlaceholderText(/paste or type a sentence or paragraph here/i);
    fireEvent.click(screen.getByRole('button', { name: /tone analyzer/i }));
    const freshToneTextarea = (await screen.findByRole('textbox', {
      name: /message to analyze/i,
    })) as HTMLTextAreaElement;
    expect(freshToneTextarea.value).toBe('');
  });
});
