import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../services/api';
import { SmartReplyPage } from '../SmartReplyPage';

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
  beforeEach(() => {
    vi.clearAllMocks();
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
});
