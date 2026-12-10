interface LoadingSkeletonProps {
  variant?: 'card' | 'list' | 'stats';
  count?: number;
}

export function LoadingSkeleton({ variant = 'card', count = 3 }: LoadingSkeletonProps) {
  const items = Array.from({ length: count });

  if (variant === 'stats') {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-busy="true">
        {items.map((_, idx) => (
          <div key={idx} className="surface-card animate-pulse rounded-xl p-5">
            <div className="h-4 w-24 rounded bg-slate-200 dark:bg-slate-700" />
            <div className="mt-3 h-8 w-16 rounded bg-slate-200 dark:bg-slate-700" />
          </div>
        ))}
      </div>
    );
  }

  if (variant === 'list') {
    return (
      <div className="space-y-3" aria-busy="true">
        {items.map((_, idx) => (
          <div key={idx} className="surface-card flex animate-pulse items-center gap-4 rounded-xl p-4">
            <div className="h-12 w-12 shrink-0 rounded-lg bg-slate-200 dark:bg-slate-700" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-1/3 rounded bg-slate-200 dark:bg-slate-700" />
              <div className="h-3 w-2/3 rounded bg-slate-200 dark:bg-slate-700" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
      {items.map((_, idx) => (
        <div key={idx} className="surface-card animate-pulse overflow-hidden rounded-xl">
          <div className="h-44 w-full bg-slate-200 dark:bg-slate-700" />
          <div className="space-y-3 p-5">
            <div className="h-4 w-20 rounded-full bg-slate-200 dark:bg-slate-700" />
            <div className="h-5 w-3/4 rounded bg-slate-200 dark:bg-slate-700" />
            <div className="h-3 w-full rounded bg-slate-200 dark:bg-slate-700" />
            <div className="h-3 w-1/2 rounded bg-slate-200 dark:bg-slate-700" />
          </div>
        </div>
      ))}
    </div>
  );
}
