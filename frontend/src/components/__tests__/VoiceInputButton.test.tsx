import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { VoiceInputButton } from '../VoiceInputButton';
import { VoiceStatusBanner } from '../VoiceStatusBanner';

describe('VoiceInputButton and VoiceStatusBanner', () => {
  it('renders Speak button in idle state and calls onStart when clicked', async () => {
    const user = userEvent.setup();
    const onStart = vi.fn();
    const onStop = vi.fn();

    render(
      <VoiceInputButton
        status="idle"
        isSupported={true}
        fieldLabel="original text"
        onStart={onStart}
        onStop={onStop}
      />,
    );

    const button = screen.getByRole('button', {
      name: 'Start voice input for original text',
    });
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(button).toHaveTextContent('Speak');

    await user.click(button);
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onStop).not.toHaveBeenCalled();
  });

  it('renders Stop button with active state while listening and calls onStop', async () => {
    const user = userEvent.setup();
    const onStart = vi.fn();
    const onStop = vi.fn();

    render(
      <VoiceInputButton
        status="listening"
        isSupported={true}
        fieldLabel="original text"
        onStart={onStart}
        onStop={onStop}
      />,
    );

    const button = screen.getByRole('button', {
      name: 'Stop voice input for original text',
    });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(button).toHaveTextContent('Stop');

    await user.click(button);
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(onStart).not.toHaveBeenCalled();
  });

  it('disables button when browser is unsupported', () => {
    render(
      <VoiceInputButton
        status="unsupported"
        isSupported={false}
        onStart={vi.fn()}
        onStop={vi.fn()}
      />,
    );

    const button = screen.getByRole('button', {
      name: 'Voice input is not supported in this browser',
    });
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Unavailable');
  });

  it('renders accessible status and alert messages in VoiceStatusBanner', () => {
    const { rerender } = render(
      <VoiceStatusBanner
        status="transcribing"
        errorCode={null}
        interimTranscript="testing dictation"
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Listening…');
    expect(screen.getByText(/testing dictation/)).toBeInTheDocument();

    rerender(
      <VoiceStatusBanner status="permission_denied" errorCode="permission_denied" />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      /Microphone access was denied/i,
    );
  });
});
