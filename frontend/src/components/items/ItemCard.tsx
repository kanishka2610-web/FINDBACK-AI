import { Calendar, MapPin, ShieldCheck, Tag } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ItemReport } from '@/types/item';
import { StatusBadge } from '@/components/common/StatusBadge';

interface ItemCardProps {
  item: ItemReport;
  actionSlot?: React.ReactNode;
}

export function ItemCard({ item, actionSlot }: ItemCardProps) {
  const formattedDate = new Date(item.eventTimestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <article className="surface-card group flex flex-col overflow-hidden rounded-2xl transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
        {item.imageUrls[0] ? (
          <img
            src={item.imageUrls[0]}
            alt={item.title}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-slate-400">
            No photo provided
          </div>
        )}
        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
          <StatusBadge status={item.type} />
          {item.isDemo && <StatusBadge status="demo" />}
        </div>
        <div className="absolute top-3 right-3">
          <StatusBadge status={item.status} />
        </div>
      </div>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1 capitalize">
            <Tag className="h-3.5 w-3.5" aria-hidden="true" />
            {item.category}
          </span>
          {item.hasPrivateClues && (
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Clues Protected
            </span>
          )}
        </div>

        <h3 className="mt-2 line-clamp-1 text-base font-semibold text-slate-900 dark:text-slate-100">
          {item.title}
        </h3>

        <p className="mt-1.5 line-clamp-2 text-sm text-slate-600 dark:text-slate-300">
          {item.publicDescription}
        </p>

        <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
          <p className="flex items-center gap-1.5 truncate">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <span className="truncate">{item.location.addressLabel}</span>
          </p>
          <p className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            <span>{formattedDate}</span>
          </p>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2">
          {actionSlot ?? (
            <Link
              to={`/browse?highlight=${item.id}`}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              Inspect Public Details
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
