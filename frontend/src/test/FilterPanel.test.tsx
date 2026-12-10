import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FilterPanel } from '@/components/common/FilterPanel';

describe('FilterPanel', () => {
  it('invokes onChange when category changes and onReset when reset is clicked', () => {
    const onChange = vi.fn();
    const onReset = vi.fn();

    render(
      <FilterPanel
        filters={{ type: 'all', category: 'all', status: 'all' }}
        onChange={onChange}
        onReset={onReset}
      />
    );

    fireEvent.change(screen.getByLabelText('Category'), {
      target: { value: 'electronics' },
    });
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'electronics' })
    );

    fireEvent.change(screen.getByLabelText('To Date'), {
      target: { value: '2026-12-10' },
    });
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ dateTo: '2026-12-10' })
    );

    fireEvent.click(screen.getByRole('button', { name: /Reset/i }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});
