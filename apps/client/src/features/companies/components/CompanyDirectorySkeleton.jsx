import { ShimmerBlock } from '../../../components/Skeletons.jsx';

export function CompanyGridSkeleton() {
  return (
    <div
      className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
      role="status"
      aria-live="polite"
      aria-label="Loading companies"
    >
      {Array.from({ length: 6 }).map((_, index) => (
        <div
          key={index}
          className="flex flex-col justify-between rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5"
        >
          <div>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <ShimmerBlock className="h-12 w-12 shrink-0 rounded-xl" />
                <div className="space-y-2">
                  <ShimmerBlock className="h-4 w-32" />
                  <ShimmerBlock className="h-3 w-24" />
                </div>
              </div>
              <ShimmerBlock className="h-6 w-16 rounded-md" />
            </div>
            <div className="mt-4 space-y-2">
              <ShimmerBlock className="h-3.5 w-full" />
              <ShimmerBlock className="h-3.5 w-4/5" />
            </div>
            <div className="mt-4 flex gap-2">
              <ShimmerBlock className="h-6 w-16 rounded-md" />
              <ShimmerBlock className="h-6 w-20 rounded-md" />
              <ShimmerBlock className="h-6 w-14 rounded-md" />
            </div>
          </div>
          <div className="mt-5 flex items-center justify-between border-t border-[var(--border-color)] pt-3.5">
            <ShimmerBlock className="h-3.5 w-24" />
            <ShimmerBlock className="h-3.5 w-20" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function CompanyDetailSkeleton() {
  return (
    <div
      className="space-y-5"
      role="status"
      aria-live="polite"
      aria-label="Loading company profile"
    >
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <ShimmerBlock className="h-16 w-16 shrink-0 rounded-2xl" />
            <div className="space-y-2.5">
              <ShimmerBlock className="h-6 w-48" />
              <ShimmerBlock className="h-4 w-64 max-w-full" />
              <ShimmerBlock className="h-4 w-80 max-w-full" />
            </div>
          </div>
          <div className="flex gap-2.5">
            <ShimmerBlock className="h-10 w-28 rounded-lg" />
            <ShimmerBlock className="h-10 w-28 rounded-lg" />
          </div>
        </div>
        <div className="mt-6 flex gap-3 border-t border-[var(--border-color)] pt-4">
          <ShimmerBlock className="h-9 w-24 rounded-lg" />
          <ShimmerBlock className="h-9 w-28 rounded-lg" />
          <ShimmerBlock className="h-9 w-36 rounded-lg" />
          <ShimmerBlock className="h-9 w-32 rounded-lg" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5">
        <div className="space-y-4 lg:col-span-8">
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
            <ShimmerBlock className="h-5 w-36" />
            <ShimmerBlock className="h-4 w-full" />
            <ShimmerBlock className="h-4 w-full" />
            <ShimmerBlock className="h-4 w-3/4" />
          </div>
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
            <ShimmerBlock className="h-5 w-40" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <ShimmerBlock className="h-9 w-full rounded-lg" />
              <ShimmerBlock className="h-9 w-full rounded-lg" />
              <ShimmerBlock className="h-9 w-full rounded-lg" />
              <ShimmerBlock className="h-9 w-full rounded-lg" />
            </div>
          </div>
        </div>
        <div className="space-y-4 lg:col-span-4">
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
            <ShimmerBlock className="h-5 w-32" />
            <ShimmerBlock className="h-4 w-full" />
            <ShimmerBlock className="h-2.5 w-full rounded-full" />
            <ShimmerBlock className="h-4 w-full" />
            <ShimmerBlock className="h-2.5 w-full rounded-full" />
            <ShimmerBlock className="h-4 w-full" />
            <ShimmerBlock className="h-2.5 w-full rounded-full" />
          </div>
        </div>
      </div>
    </div>
  );
}
