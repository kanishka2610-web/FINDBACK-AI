import { Filter, RotateCcw } from 'lucide-react';
import { ITEM_CATEGORIES } from '@/config/constants';
import type { ItemCategory, ItemFilterQuery, ItemStatus } from '@/types/item';

interface FilterPanelProps {
  filters: ItemFilterQuery;
  onChange: (next: ItemFilterQuery) => void;
  onReset: () => void;
}

export function FilterPanel({ filters, onChange, onReset }: FilterPanelProps) {
  return (
    <section
      aria-label="Filter reports"
      className="surface-card rounded-2xl p-4 sm:p-5"
    >
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Filters</h2>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Reset
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <label
            htmlFor="filter-category"
            className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Category
          </label>
          <select
            id="filter-category"
            value={filters.category ?? 'all'}
            onChange={(e) =>
              onChange({ ...filters, category: e.target.value as ItemCategory | 'all' })
            }
            className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="all">All Categories</option>
            {ITEM_CATEGORIES.map((cat) => (
              <option key={cat.value} value={cat.value}>
                {cat.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-location"
            className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Location / Area
          </label>
          <input
            id="filter-location"
            type="text"
            value={filters.locationQuery ?? ''}
            onChange={(e) => onChange({ ...filters, locationQuery: e.target.value })}
            placeholder="e.g. Main Library, Civic Center"
            className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>

        <div>
          <label
            htmlFor="filter-date-from"
            className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            From Date
          </label>
          <input
            id="filter-date-from"
            type="date"
            value={filters.dateFrom ?? ''}
            onChange={(e) => onChange({ ...filters, dateFrom: e.target.value })}
            className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>

        <div>
          <label
            htmlFor="filter-date-to"
            className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            To Date
          </label>
          <input
            id="filter-date-to"
            type="date"
            value={filters.dateTo ?? ''}
            onChange={(e) => onChange({ ...filters, dateTo: e.target.value })}
            className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>

        <div>
          <label
            htmlFor="filter-status"
            className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Status
          </label>
          <select
            id="filter-status"
            value={filters.status ?? 'all'}
            onChange={(e) =>
              onChange({ ...filters, status: e.target.value as ItemStatus | 'all' })
            }
            className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="all">All Statuses</option>
            <option value="open">Open</option>
            <option value="matching">AI Matching</option>
            <option value="verification_pending">Verification Pending</option>
            <option value="recovered">Recovered</option>
          </select>
        </div>
      </div>
    </section>
  );
}
