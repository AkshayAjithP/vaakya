import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../services/api';
import { TranslatePage } from '../TranslatePage';

describe('TranslatePage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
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
});
