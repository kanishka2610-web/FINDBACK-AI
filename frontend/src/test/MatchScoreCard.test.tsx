import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { MatchScoreCard } from '@/components/matches/MatchScoreCard';
import { DEMO_MATCHES } from '@/data/demoPreviewData';

describe('MatchScoreCard', () => {
  it('renders overall score percentage, breakdown metrics, and review link', () => {
    render(
      <MemoryRouter>
        <MatchScoreCard match={DEMO_MATCHES[0]} />
      </MemoryRouter>
    );

    expect(screen.getByText('91%')).toBeInTheDocument();
    expect(screen.getByText('CLIP Visual')).toBeInTheDocument();
    expect(screen.getByText('Gemini Semantic')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Review Match/i })).toHaveAttribute(
      'href',
      `/matches/${DEMO_MATCHES[0].id}`
    );
  });
});
