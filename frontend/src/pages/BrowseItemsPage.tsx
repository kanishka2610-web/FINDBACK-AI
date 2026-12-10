import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, LayoutGrid, Map as MapIcon, PlusCircle, SlidersHorizontal } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { SearchBar } from '@/components/common/SearchBar';
import { FilterPanel } from '@/components/common/FilterPanel';
import { ItemCard } from '@/components/items/ItemCard';
import { ItemDetailModal } from '@/components/items/ItemDetailModal';
import { LocationPicker } from '@/components/items/LocationPicker';
import { LoadingSkeleton } from '@/components/common/LoadingSkeleton';
import { EmptyState } from '@/components/common/EmptyState';
import { useAuthPrompt } from '@/context/AuthPromptContext';
import { useDebounce } from '@/hooks/useDebounce';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { itemsService } from '@/services/itemsService';
import type { ItemFilterQuery, ItemReport, ItemType } from '@/types/item';

const INITIAL_FILTERS: ItemFilterQuery = {
  type: 'all',
  category: 'all',
  search: '',
  locationQuery: '',
  dateFrom: '',
  dateTo: '',
  status: 'all',
  page: 1,
  limit: 9,
};

export function BrowseItemsPage() {
  useDocumentTitle('Browse Items');
  const { requireAuth } = useAuthPrompt();
  const [searchParams, setSearchParams] = useSearchParams();
  const [filters, setFilters] = useState<ItemFilterQuery>(INITIAL_FILTERS);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [items, setItems] = useState<ItemReport[]>([]);
  const [selectedItem, setSelectedItem] = useState<ItemReport | null>(null);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const highlightId = searchParams.get('highlight');

  const debouncedSearch = useDebounce(filters.search ?? '', 200);
  const debouncedLocation = useDebounce(filters.locationQuery ?? '', 200);

  useEffect(() => {
    if (!highlightId) {
      setSelectedItem(null);
      return;
    }
    const existing = items.find((i) => i.id === highlightId);
    if (existing) {
      setSelectedItem(existing);
      return;
    }
    let active = true;
    void itemsService
      .getReportById(highlightId)
      .then((res) => {
        if (active) setSelectedItem(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [highlightId, items]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void itemsService
      .listReportsPaginated({
        ...filters,
        search: debouncedSearch,
        locationQuery: debouncedLocation,
      })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setTotal(res.total);
        setTotalPages(res.totalPages);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load reports.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    filters.type,
    filters.category,
    filters.dateFrom,
    filters.dateTo,
    filters.status,
    filters.page,
    filters.limit,
    debouncedSearch,
    debouncedLocation,
  ]);

  const updateFilters = (next: ItemFilterQuery) => {
    setFilters({ ...next, page: 1 });
  };

  const activeFilterCount = [
    filters.category && filters.category !== 'all',
    Boolean(filters.locationQuery),
    Boolean(filters.dateFrom),
    Boolean(filters.dateTo),
    filters.status && filters.status !== 'all',
  ].filter(Boolean).length;

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-5 px-3.5 py-6 sm:space-y-6 sm:px-6 sm:py-8 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl dark:text-white">
              Browse Lost &amp; Found Reports
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Public summaries with approximate locations only—private ownership clues remain isolated.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => requireAuth({ redirectTo: '/report/lost', actionTitle: 'Report Lost Item' })}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white shadow-xs hover:bg-blue-700"
            >
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              Report Lost
            </button>
            <button
              type="button"
              onClick={() => requireAuth({ redirectTo: '/report/found', actionTitle: 'Report Found Item' })}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              Report Found
            </button>

            <div
              role="group"
              aria-label="View mode"
              className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900"
            >
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-pressed={viewMode === 'list'}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
                viewMode === 'list'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              List
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              aria-pressed={viewMode === 'map'}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
                viewMode === 'map'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
              Map
            </button>
          </div>
          </div>
        </div>

        {/* Tabs + Search + Mobile Filter Trigger */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div
            role="tablist"
            aria-label="Report type tabs"
            className="inline-flex w-full rounded-xl border border-slate-200 bg-white p-1 sm:w-auto dark:border-slate-700 dark:bg-slate-900"
          >
            {(
              [
                ['all', 'All Items'],
                ['lost', 'Lost'],
                ['found', 'Found'],
              ] as Array<[ItemType | 'all', string]>
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                role="tab"
                aria-selected={(filters.type ?? 'all') === val}
                onClick={() => updateFilters({ ...filters, type: val })}
                className={`min-h-10 flex-1 rounded-lg px-3 text-xs font-semibold transition-colors sm:flex-none sm:px-3.5 ${
                  (filters.type ?? 'all') === val
                    ? 'bg-slate-900 text-white dark:bg-blue-600'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-1 items-center gap-2">
            <SearchBar
              value={filters.search ?? ''}
              onChange={(search) => updateFilters({ ...filters, search })}
            />
            <button
              type="button"
              onClick={() => setMobileFiltersOpen(true)}
              aria-expanded={mobileFiltersOpen}
              aria-label="Open filters"
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 shadow-xs hover:bg-slate-50 md:hidden dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <SlidersHorizontal className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
            </button>
          </div>
        </div>

        {mobileFiltersOpen && (
          <div
            onClick={() => setMobileFiltersOpen(false)}
            aria-hidden="true"
            className="fixed inset-0 z-40 bg-slate-950/55 backdrop-blur-xs md:hidden"
          />
        )}
        <div
          className={
            mobileFiltersOpen
              ? 'safe-bottom fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto rounded-t-3xl bg-white p-4 shadow-2xl md:static md:z-auto md:max-h-none md:overflow-visible md:rounded-none md:bg-transparent md:p-0 md:shadow-none dark:bg-slate-950'
              : 'hidden md:block'
          }
        >
          {mobileFiltersOpen && (
            <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-3 md:hidden dark:border-slate-800">
              <span className="text-sm font-semibold text-slate-900 dark:text-white">
                Filter Reports
              </span>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                className="inline-flex min-h-11 items-center rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white"
              >
                Done
              </button>
            </div>
          )}
          <FilterPanel
            filters={filters}
            onChange={updateFilters}
            onReset={() => setFilters(INITIAL_FILTERS)}
          />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
          >
            {error}
          </div>
        )}

        {loading ? (
          <LoadingSkeleton variant="card" count={6} />
        ) : items.length === 0 ? (
          <EmptyState
            title="No matching items found"
            description="Try broadening your search keywords, date range, or category filter."
            action={
              <button
                type="button"
                onClick={() => setFilters(INITIAL_FILTERS)}
                className="min-h-10 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white"
              >
                Clear All Filters
              </button>
            }
          />
        ) : viewMode === 'map' ? (
          <div className="space-y-4">
            <LocationPicker
              readonly
              heightClassName="h-[460px]"
              markers={items.map((item) => ({
                id: item.id,
                title: item.title,
                lat: item.location.lat,
                lng: item.location.lng,
                type: item.type,
                addressLabel: item.location.addressLabel,
                fuzzyRadiusMeters: item.location.fuzzyRadiusMeters ?? 150,
              }))}
            />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Showing {items.length} approximate public areas on OpenStreetMap. Red circles indicate Lost items; cyan circles indicate Found items.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  actionSlot={
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedItem(item);
                        setSearchParams({ highlight: item.id });
                      }}
                      className="inline-flex min-h-10 w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                    >
                      Inspect Public Details
                    </button>
                  }
                />
              ))}
            </div>

            {/* Pagination */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
              <span className="font-mono-tabular">
                Showing {items.length} of {total} reports &bull; Page {filters.page ?? 1} of{' '}
                {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={(filters.page ?? 1) <= 1}
                  onClick={() =>
                    setFilters((prev) => ({ ...prev, page: Math.max(1, (prev.page ?? 1) - 1) }))
                  }
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  Previous
                </button>
                <button
                  type="button"
                  disabled={(filters.page ?? 1) >= totalPages}
                  onClick={() =>
                    setFilters((prev) => ({
                      ...prev,
                      page: Math.min(totalPages, (prev.page ?? 1) + 1),
                    }))
                  }
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  Next
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      <ItemDetailModal
        item={selectedItem}
        onClose={() => {
          setSelectedItem(null);
          if (highlightId) setSearchParams({});
        }}
        onUpdated={(updated) => {
          setSelectedItem(updated);
          setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
        }}
        onDeleted={(deletedId) => {
          setSelectedItem(null);
          setItems((prev) => prev.filter((it) => it.id !== deletedId));
          setTotal((prev) => Math.max(0, prev - 1));
        }}
      />
    </AppShell>
  );
}
