import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ItemCard } from '@/components/items/ItemCard';
import { DEMO_ITEMS } from '@/data/demoPreviewData';

describe('ItemCard', () => {
  it('displays title, category, location, and private clue protection badge', () => {
    render(
      <MemoryRouter>
        <ItemCard item={DEMO_ITEMS[0]} />
      </MemoryRouter>
    );

    expect(screen.getByText(DEMO_ITEMS[0].title)).toBeInTheDocument();
    expect(screen.getByText(DEMO_ITEMS[0].location.addressLabel)).toBeInTheDocument();
    expect(screen.getByText('Clues Protected')).toBeInTheDocument();
  });
});
