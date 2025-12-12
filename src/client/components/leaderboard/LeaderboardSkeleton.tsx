
export function LeaderboardSkeleton() {
  return (
    <div className="relative">
      {/* Header Section Skeleton */}
      <div className="bg-base-100 border-b border-base-300 px-6 py-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 bg-border-medium rounded-full animate-pulse" />
              <div className="h-4 bg-border-medium rounded animate-pulse w-12" />
            </div>
            <div className="w-px h-4 bg-border-light" />
            <div className="flex items-center gap-2">
              <div className="h-6 bg-border-medium rounded animate-pulse w-16" />
              <div className="h-4 bg-border-medium rounded animate-pulse w-20" />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="w-4 h-4 bg-border-medium rounded animate-pulse" />
            <div className="h-4 bg-border-medium rounded animate-pulse w-32" />
          </div>
        </div>
      </div>

      {/* Table Header Skeleton */}
      <div className=" border-b border-base-300 px-6 py-3">
        <div className="grid grid-cols-12 gap-4 items-center">
          <div className="col-span-1 text-center">
            <div className="h-3 bg-border-medium rounded animate-pulse w-8 mx-auto" />
          </div>
          <div className="col-span-6 sm:col-span-5">
            <div className="h-3 bg-border-medium rounded animate-pulse w-16" />
          </div>
          <div className="col-span-3 text-right">
            <div className="h-3 bg-border-medium rounded animate-pulse w-12 ml-auto" />
          </div>
          <div className="col-span-2 text-right hidden sm:block">
            <div className="h-3 bg-border-medium rounded animate-pulse w-10 ml-auto" />
          </div>
        </div>
      </div>

      {/* Skeleton Items */}
      <div className="divide-y divide-border-light">
        {Array.from({ length: 10 }).map((_, index) => (
          <div
            key={index}
            className="grid grid-cols-12 gap-4 px-6 py-4 items-center"
          >
            {/* Rank Skeleton */}
            <div className="col-span-1 flex justify-center">
              <div className="w-8 h-8 bg-border-medium rounded-full animate-pulse" />
            </div>

            {/* User Info Skeleton */}
            <div className="col-span-6 sm:col-span-5 flex items-center gap-3">
              <div className="w-10 h-10 bg-border-medium rounded-full animate-pulse" />
              <div className="flex flex-col gap-2 flex-1">
                <div className="h-4 bg-border-medium rounded animate-pulse w-24" />
                <div className="h-3 bg-border-medium rounded animate-pulse w-20" />
              </div>
            </div>

            {/* Score Skeleton */}
            <div className="col-span-3 text-right">
              <div className="h-5 bg-border-medium rounded animate-pulse w-16 ml-auto mb-1" />
              <div className="h-3 bg-border-medium rounded animate-pulse w-10 ml-auto" />
            </div>

            {/* Grade Skeleton (Hidden on mobile) */}
            <div className="col-span-2 text-right hidden sm:block">
              <div className="h-6 bg-border-medium rounded-md animate-pulse w-8 ml-auto" />
            </div>
          </div>
        ))}
      </div>

      {/* Loading overlay with subtle animation */}
      <div className="absolute inset-0 bg-gradient-to-r from-transparent via-bg-primary/20 to-transparent animate-pulse pointer-events-none" />
    </div>
  );
}
