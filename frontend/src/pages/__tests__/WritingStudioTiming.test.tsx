import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WritingStudio } from '../WritingStudio';

const mockApi = vi.hoisted(() => ({
  checkHealth: vi.fn(),
  getCurrentUser: vi.fn(),
  fetchPreferences: vi.fn(),
  fetchAvailableModels: vi.fn(),
  correctText: vi.fn(),
  transformText: vi.fn(),
  explainCorrections: vi.fn(),
}));

vi.mock('../../services/api', () => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status = 500) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
    }
  },
  checkHealth: mockApi.checkHealth,
  getCurrentUser: mockApi.getCurrentUser,
  fetchPreferences: mockApi.fetchPreferences,
  fetchAvailableModels: mockApi.fetchAvailableModels,
  correctText: mockApi.correctText,
  transformText: mockApi.transformText,
  explainCorrections: mockApi.explainCorrections,
  createSavedResult: vi.fn(),
  logoutUser: vi.fn(),
  updatePreferences: vi.fn(),
}));

describe('WritingStudio response time tracking', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApi.checkHealth.mockResolvedValue({
      status: 'ok',
      app_name: 'Akshara Spudatha',
      version: '0.1.0',
      mode: 'mock',
    });
    mockApi.getCurrentUser.mockResolvedValue({
      id: 'user-1',
      email: 'writer@example.com',
      full_name: 'Writer',
      role: 'user',
      auth_provider: 'google',
      is_active: true,
      created_at: '2026-12-11T00:00:00Z',
    });
    mockApi.fetchPreferences.mockResolvedValue({
      preferred_tones: ['natural'],
      default_mode: 'grammar',
      preferred_model: null,
      auto_explain: false,
      compact_view: false,
      updated_at: '2026-12-11T00:00:00Z',
    });
    mockApi.fetchAvailableModels.mockResolvedValue({
      items: [],
      effective_model_id: 'meta/muse-ember-1.1:free',
      preferred_model_id: null,
      default_model_id: 'meta/muse-ember-1.1:free',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('tracks independent timings for Grammar, Explanation, and Transformation, and hides timing on error', async () => {
    let clock = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);

    mockApi.correctText.mockImplementationOnce(async () => {
      clock += 840;
      return {
        original_text: 'I goes home.',
        grammar_only: 'I go home.',
        tone_results: [],
        model_used: 'meta/muse-ember-1.1:free',
        is_mock: true,
      };
    });
    mockApi.explainCorrections.mockImplementationOnce(async () => {
      clock += 1420;
      return {
        original_text: 'I goes home.',
        corrected_text: 'I go home.',
        explanations: [
          {
            original: 'goes',
            corrected: 'go',
            category: 'Grammar',
            explanation: 'Use base verb form with first-person singular.',
            rule: 'Subject-verb agreement',
          },
        ],
        model_used: 'meta/muse-ember-1.1:free',
        is_mock: true,
      };
    });
    mockApi.transformText.mockImplementationOnce(async () => {
      clock += 650;
      return {
        operation: 'rephrase',
        original_text: 'I goes home.',
        results: [{ id: '1', label: 'Alternative 1', text: 'I am heading home.' }],
        model_used: 'meta/muse-ember-1.1:free',
        is_mock: true,
      };
    });

    const user = userEvent.setup();
    render(<WritingStudio />);

    await user.click(await screen.findByRole('button', { name: 'Try Example' }));
    await user.click(screen.getByRole('button', { name: /Correct & Rewrite/i }));

    expect(await screen.findByText('Generated in 840 ms')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Explain Corrections/i }));
    expect(await screen.findByText('Generated in 1.42 sec')).toBeInTheDocument();

    // Switch to Rephrase mode: Grammar timing should not appear on Rephrase empty/result state
    await user.click(screen.getByRole('tab', { name: /Rephrase/i }));
    expect(screen.queryByText('Generated in 840 ms')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Rephrase Text/i }));
    expect(await screen.findByText('Generated in 650 ms')).toBeInTheDocument();

    // Failed request must not display a duration
    mockApi.transformText.mockRejectedValueOnce(new Error('Request failed'));
    await user.click(screen.getByRole('button', { name: /Rephrase Text/i }));
    await waitFor(() => {
      expect(screen.queryByText('Generated in 650 ms')).not.toBeInTheDocument();
    });
  });
});
