import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AboutPage } from '../AboutPage';

describe('AboutPage', () => {
  it('renders the collaboration heading, three contributor cards, and story', () => {
    render(<AboutPage />);

    expect(
      screen.getByText('Built Together. Powered by Collaboration.'),
    ).toBeInTheDocument();

    expect(screen.getByText('Akshay')).toBeInTheDocument();
    expect(screen.getByText('Human Product Creator')).toBeInTheDocument();

    expect(screen.getByText('ChatGPT')).toBeInTheDocument();
    expect(screen.getByText('AI Engineering Collaborator')).toBeInTheDocument();

    expect(screen.getByText('Google Antigravity')).toBeInTheDocument();
    expect(screen.getByText('AI Development Environment')).toBeInTheDocument();

    expect(
      screen.getByText(/how human creativity and AI-assisted development/i),
    ).toBeInTheDocument();
  });
});
