import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ModelSelector } from '../ModelSelector';

const SAMPLE_MODELS = [
  {
    id: 'm1',
    model_id: 'meta/muse-ember-1.1:free',
    display_name: 'Muse Ember 1.1 (Free)',
    provider: 'Meta',
    description: 'Default',
    is_default: true,
    sort_order: 0,
  },
  {
    id: 'm2',
    model_id: 'openai/gpt-4o-mini',
    display_name: 'GPT-4o Mini',
    provider: 'OpenAI',
    description: 'Fast',
    is_default: false,
    sort_order: 1,
  },
];

describe('ModelSelector', () => {
  it('renders enabled models, identifies default, and triggers selection change', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();

    render(
      <ModelSelector
        models={SAMPLE_MODELS}
        selectedModelId="meta/muse-ember-1.1:free"
        onSelectModel={onSelect}
      />,
    );

    const select = screen.getByLabelText(/select ai model/i) as HTMLSelectElement;
    expect(select.value).toBe('meta/muse-ember-1.1:free');
    expect(screen.getByText(/Muse Ember 1.1 \(Free\) \(Meta\) • Default/)).toBeInTheDocument();
    expect(screen.getByText(/GPT-4o Mini \(OpenAI\)/)).toBeInTheDocument();

    await user.selectOptions(select, 'openai/gpt-4o-mini');
    expect(onSelect).toHaveBeenCalledWith('openai/gpt-4o-mini');
  });

  it('displays loading and error states cleanly', () => {
    const { rerender } = render(
      <ModelSelector
        models={SAMPLE_MODELS}
        selectedModelId="meta/muse-ember-1.1:free"
        isLoading={true}
        onSelectModel={vi.fn()}
      />,
    );
    expect(screen.getByLabelText(/loading ai models/i)).toBeInTheDocument();

    rerender(
      <ModelSelector
        models={SAMPLE_MODELS}
        selectedModelId="meta/muse-ember-1.1:free"
        error="Unable to update AI model."
        onSelectModel={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Unable to update AI model.',
    );
  });
});
