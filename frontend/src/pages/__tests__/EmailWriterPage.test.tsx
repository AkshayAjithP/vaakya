import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../../services/api';
import { EmailWriterPage } from '../EmailWriterPage';

describe('EmailWriterPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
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
});
