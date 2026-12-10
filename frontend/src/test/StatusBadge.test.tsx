import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StatusBadge } from '@/components/common/StatusBadge';

describe('StatusBadge', () => {
  it('renders semantic label and custom overrides', () => {
    render(
      <div>
        <StatusBadge status="lost" />
        <StatusBadge status="recovered" />
        <StatusBadge status="demo" label="Demo Preview Content" />
      </div>
    );

    expect(screen.getByText('Lost Item')).toBeInTheDocument();
    expect(screen.getByText('Recovered')).toBeInTheDocument();
    expect(screen.getByText('Demo Preview Content')).toBeInTheDocument();
  });
});
