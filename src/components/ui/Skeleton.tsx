export function SkeletonBlock({ className = "h-4 w-full" }: { className?: string }) {
  return <div className={`skeleton-shimmer rounded-lg ${className}`} aria-hidden="true" />;
}

export function SkeletonCards({ count = 3 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="surface-card space-y-3 rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <SkeletonBlock className="h-5 w-20 rounded-full" />
            <SkeletonBlock className="h-4 w-12" />
          </div>
          <SkeletonBlock className="h-5 w-3/4" />
          <SkeletonBlock className="h-3.5 w-full" />
          <SkeletonBlock className="h-3.5 w-2/3" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonList({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center justify-between gap-3 rounded-xl bg-[#FAF8F4] p-3.5"
        >
          <div className="flex flex-1 items-center gap-3">
            <SkeletonBlock className="h-8 w-8 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <SkeletonBlock className="h-4 w-2/5" />
              <SkeletonBlock className="h-3 w-3/5" />
            </div>
          </div>
          <SkeletonBlock className="h-5 w-14 rounded-full" />
        </div>
      ))}
    </div>
  );
}
