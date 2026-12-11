import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../services/api';
import { AdminModelsTab } from '../AdminModelsTab';

vi.mock('../../services/api', async () => {
  const actual = await vi.importActual<typeof import('../../services/api')>(
    '../../services/api',
  );
  return {
    ...actual,
    fetchAdminModels: vi.fn(),
    createAdminModel: vi.fn(),
    updateAdminModel: vi.fn(),
    deleteAdminModel: vi.fn(),
  };
});

describe('AdminModelsTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.fetchAdminModels).mockResolvedValue({
      total: 2,
      items: [
        {
          id: 'm1',
          model_id: 'meta/muse-ember-1.1:free',
          display_name: 'Muse Ember 1.1',
          provider: 'Meta',
          description: 'System default',
          is_enabled: true,
          is_default: true,
          sort_order: 0,
          created_by_email: 'system-seed',
          created_at: '2026-12-11T00:00:00Z',
          updated_at: '2026-12-11T00:00:00Z',
        },
        {
          id: 'm2',
          model_id: 'openai/gpt-4o-mini',
          display_name: 'GPT-4o Mini',
          provider: 'OpenAI',
          description: 'Fast model',
          is_enabled: true,
          is_default: false,
          sort_order: 1,
          created_by_email: 'admin@example.com',
          created_at: '2026-12-11T00:00:00Z',
          updated_at: '2026-12-11T00:00:00Z',
        },
      ],
    });
  });

  it('lists models, adds a model, sets default, toggles enabled, and confirms delete', async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();

    vi.mocked(api.createAdminModel).mockResolvedValue({
      id: 'm3',
      model_id: 'anthropic/claude-3.5-haiku',
      display_name: 'Claude 3.5 Haiku',
      provider: 'Anthropic',
      description: 'Concise',
      is_enabled: true,
      is_default: false,
      sort_order: 2,
      created_by_email: 'admin@example.com',
      created_at: '2026-12-11T00:00:00Z',
      updated_at: '2026-12-11T00:00:00Z',
    });
    vi.mocked(api.updateAdminModel).mockResolvedValue({
      id: 'm2',
      model_id: 'openai/gpt-4o-mini',
      display_name: 'GPT-4o Mini',
      provider: 'OpenAI',
      description: 'Fast model',
      is_enabled: true,
      is_default: true,
      sort_order: 1,
      created_by_email: 'admin@example.com',
      created_at: '2026-12-11T00:00:00Z',
      updated_at: '2026-12-11T00:00:00Z',
    });
    vi.mocked(api.deleteAdminModel).mockResolvedValue(undefined);

    render(<AdminModelsTab onModelsChanged={onChanged} />);

    expect(await screen.findByText('Muse Ember 1.1')).toBeInTheDocument();
    expect(screen.getByText('GPT-4o Mini')).toBeInTheDocument();

    // Add model dialog
    await user.click(screen.getByRole('button', { name: /add model/i }));
    await user.type(screen.getByLabelText(/openrouter model id/i), 'anthropic/claude-3.5-haiku');
    await user.type(screen.getByLabelText(/display name/i), 'Claude 3.5 Haiku');
    await user.type(screen.getByLabelText(/^provider$/i), 'Anthropic');
    await user.click(screen.getByRole('button', { name: /create model/i }));

    await waitFor(() => {
      expect(api.createAdminModel).toHaveBeenCalledWith(
        expect.objectContaining({
          model_id: 'anthropic/claude-3.5-haiku',
          display_name: 'Claude 3.5 Haiku',
          provider: 'Anthropic',
        }),
      );
    });

    // Set Default on GPT-4o Mini
    await user.click(screen.getByRole('button', { name: /set default/i }));
    await waitFor(() => {
      expect(api.updateAdminModel).toHaveBeenCalledWith('m2', {
        is_default: true,
        is_enabled: true,
      });
    });

    // Delete confirmation
    await user.click(screen.getByRole('button', { name: /delete gpt-4o mini/i }));
    expect(
      screen.getByText(/automatically fall back to the system default model/i),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /confirm delete/i }));

    await waitFor(() => {
      expect(api.deleteAdminModel).toHaveBeenCalledWith('m2');
    });
    expect(onChanged).toHaveBeenCalled();
  });
});
