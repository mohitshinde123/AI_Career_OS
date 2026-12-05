/**
 * Layout-matched zero-CLS shimmer skeleton loaders.
 * Uses GPU-composited transform animation via `.tb-shimmer` in global.css.
 */

export function ShimmerBlock({ className = '' }) {
  return (
    <div
      aria-hidden="true"
      className={`tb-shimmer relative overflow-hidden rounded-lg bg-[var(--bg-elevated)] ${className}`}
    />
  );
}

export function WorkspaceShellSkeleton({ label = 'Loading your workspace' }) {
  return (
    <div
      className="min-h-screen flex bg-[var(--bg-main)] text-[var(--text-primary)]"
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      {/* Desktop Sidebar Skeleton */}
      <aside className="hidden lg:flex w-60 shrink-0 flex-col border-r border-[var(--border-color)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center gap-2.5 px-2 pb-6">
          <ShimmerBlock className="h-7 w-7 rounded-lg" />
          <ShimmerBlock className="h-4 w-28" />
        </div>
        <div className="space-y-2.5">
          {Array.from({ length: 7 }).map((_, index) => (
            <ShimmerBlock key={index} className="h-9 w-full rounded-lg" />
          ))}
        </div>
        <div className="mt-auto pt-4 border-t border-[var(--border-color)] flex items-center gap-2.5">
          <ShimmerBlock className="h-8 w-8 rounded-full shrink-0" />
          <div className="flex-1 space-y-1.5">
            <ShimmerBlock className="h-3 w-24" />
            <ShimmerBlock className="h-2.5 w-16" />
          </div>
        </div>
      </aside>

      {/* Main Content Skeleton */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 border-b border-[var(--border-color)] bg-[var(--bg-surface)] px-4 sm:px-6 flex items-center justify-between">
          <ShimmerBlock className="h-4 w-44" />
          <div className="flex items-center gap-3">
            <ShimmerBlock className="h-9 w-28 rounded-lg hidden sm:block" />
            <ShimmerBlock className="h-9 w-9 rounded-lg" />
            <ShimmerBlock className="h-8 w-8 rounded-full" />
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1440px] px-4 py-4 sm:px-6 sm:py-5">
          <DashboardSkeleton />
        </main>
      </div>
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5" role="status" aria-live="polite" aria-label="Loading dashboard">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <ShimmerBlock className="h-3 w-36" />
          <ShimmerBlock className="h-7 w-64" />
          <ShimmerBlock className="h-4 w-80 max-w-full" />
        </div>
        <ShimmerBlock className="h-9 w-36 rounded-lg" />
      </div>

      {/* Top Hero + Metric Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5">
          <div className="flex items-center gap-4">
            <ShimmerBlock className="h-20 w-20 rounded-full shrink-0" />
            <div className="flex-1 space-y-2">
              <ShimmerBlock className="h-3 w-32" />
              <ShimmerBlock className="h-6 w-52 max-w-full" />
              <ShimmerBlock className="h-4 w-full" />
              <ShimmerBlock className="h-4 w-2/3" />
            </div>
          </div>
        </div>
        <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4 space-y-2.5">
            <ShimmerBlock className="h-3 w-24" />
            <ShimmerBlock className="h-8 w-16" />
            <ShimmerBlock className="h-3 w-32" />
          </div>
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4 space-y-2.5">
            <ShimmerBlock className="h-3 w-24" />
            <ShimmerBlock className="h-8 w-16" />
            <ShimmerBlock className="h-3 w-32" />
          </div>
        </div>
      </div>

      {/* Main Split Columns */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-4">
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3.5">
            <ShimmerBlock className="h-4 w-48" />
            <ShimmerBlock className="h-24 w-full rounded-lg" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <ShimmerBlock className="h-20 w-full rounded-lg" />
              <ShimmerBlock className="h-20 w-full rounded-lg" />
            </div>
          </div>
        </div>
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
            <ShimmerBlock className="h-4 w-36" />
            <ShimmerBlock className="h-3 w-full" />
            <ShimmerBlock className="h-2 w-full rounded-full" />
            <ShimmerBlock className="h-28 w-full rounded-lg" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function EvidenceSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5" role="status" aria-live="polite" aria-label="Loading evidence ledger">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <ShimmerBlock className="h-3 w-28" />
          <ShimmerBlock className="h-7 w-56" />
          <ShimmerBlock className="h-4 w-96 max-w-full" />
        </div>
        <div className="flex gap-2">
          <ShimmerBlock className="h-10 w-36 rounded-lg" />
          <ShimmerBlock className="h-10 w-32 rounded-lg" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
          <ShimmerBlock className="h-4 w-44" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <ShimmerBlock key={i} className="h-20 rounded-lg" />
            ))}
          </div>
        </div>
        <div className="lg:col-span-5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
          <ShimmerBlock className="h-4 w-40" />
          <ShimmerBlock className="h-10 w-24" />
          <ShimmerBlock className="h-2 w-full rounded-full" />
          <ShimmerBlock className="h-14 w-full rounded-lg" />
        </div>
      </div>

      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap justify-between gap-3">
          <ShimmerBlock className="h-9 w-52 rounded-lg" />
          <ShimmerBlock className="h-9 w-64 rounded-lg" />
        </div>
        {Array.from({ length: 3 }).map((_, i) => (
          <ShimmerBlock key={i} className="h-24 w-full rounded-lg" />
        ))}
      </div>
    </div>
  );
}

export function AssessmentsSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5" role="status" aria-live="polite" aria-label="Loading assessments">
      <div className="space-y-2">
        <ShimmerBlock className="h-3 w-36" />
        <ShimmerBlock className="h-7 w-72 max-w-full" />
        <ShimmerBlock className="h-4 w-96 max-w-full" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4 space-y-2.5">
            <ShimmerBlock className="h-3 w-28" />
            <ShimmerBlock className="h-8 w-16" />
            <ShimmerBlock className="h-3 w-40" />
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <ShimmerBlock key={i} className="h-8 w-24 rounded-lg" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <ShimmerBlock key={i} className="h-40 w-full rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function ProfileSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5" role="status" aria-live="polite" aria-label="Loading profile">
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 flex items-center gap-4">
        <ShimmerBlock className="h-14 w-14 rounded-full shrink-0" />
        <div className="space-y-2 flex-1">
          <ShimmerBlock className="h-5 w-48" />
          <ShimmerBlock className="h-3.5 w-64 max-w-full" />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3.5">
              <ShimmerBlock className="h-5 w-44" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <ShimmerBlock className="h-10 w-full rounded-lg" />
                <ShimmerBlock className="h-10 w-full rounded-lg" />
              </div>
              <ShimmerBlock className="h-24 w-full rounded-lg" />
            </div>
          ))}
        </div>
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
            <ShimmerBlock className="h-5 w-36" />
            <ShimmerBlock className="h-24 w-full rounded-lg" />
            <ShimmerBlock className="h-10 w-full rounded-lg" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function InterviewsSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5" role="status" aria-live="polite" aria-label="Loading AI Interview Studio">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <ShimmerBlock className="h-3 w-36" />
          <ShimmerBlock className="h-7 w-64 max-w-full" />
          <ShimmerBlock className="h-4 w-96 max-w-full" />
        </div>
        <ShimmerBlock className="h-10 w-36 rounded-lg" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4 space-y-2">
            <ShimmerBlock className="h-3 w-28" />
            <ShimmerBlock className="h-8 w-20" />
            <ShimmerBlock className="h-3 w-40" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-8 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
          <ShimmerBlock className="h-5 w-48" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <ShimmerBlock key={i} className="h-20 w-full rounded-xl" />
            ))}
          </div>
          <ShimmerBlock className="h-12 w-full rounded-lg" />
          <ShimmerBlock className="h-11 w-48 rounded-lg" />
        </div>
        <div className="lg:col-span-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3.5">
          <ShimmerBlock className="h-5 w-40" />
          {Array.from({ length: 4 }).map((_, i) => (
            <ShimmerBlock key={i} className="h-12 w-full rounded-lg" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function CoachSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5" role="status" aria-live="polite" aria-label="Loading Career Coach">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <ShimmerBlock className="h-3 w-32" />
          <ShimmerBlock className="h-7 w-56" />
          <ShimmerBlock className="h-4 w-88 max-w-full" />
        </div>
        <div className="flex gap-2">
          <ShimmerBlock className="h-10 w-36 rounded-lg" />
          <ShimmerBlock className="h-10 w-36 rounded-lg" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-8 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3.5">
          <ShimmerBlock className="h-12 w-full rounded-lg" />
          <ShimmerBlock className="h-28 w-4/5 rounded-xl" />
          <ShimmerBlock className="h-24 w-3/4 ml-auto rounded-xl" />
          <ShimmerBlock className="h-24 w-full rounded-xl" />
        </div>
        <div className="lg:col-span-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
          <ShimmerBlock className="h-5 w-40" />
          {Array.from({ length: 4 }).map((_, i) => (
            <ShimmerBlock key={i} className="h-16 w-full rounded-lg" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function OutcomesSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5" role="status" aria-live="polite" aria-label="Loading Outcomes Tracker">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <ShimmerBlock className="h-3 w-32" />
          <ShimmerBlock className="h-7 w-64" />
          <ShimmerBlock className="h-4 w-96 max-w-full" />
        </div>
        <ShimmerBlock className="h-10 w-40 rounded-lg" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4 space-y-2">
            <ShimmerBlock className="h-3 w-28" />
            <ShimmerBlock className="h-8 w-20" />
            <ShimmerBlock className="h-3 w-36" />
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3.5">
        <ShimmerBlock className="h-5 w-48" />
        {Array.from({ length: 3 }).map((_, i) => (
          <ShimmerBlock key={i} className="h-24 w-full rounded-xl" />
        ))}
      </div>
    </div>
  );
}

export function PublicProfileSkeleton() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8 space-y-5" role="status" aria-live="polite" aria-label="Loading verified profile">
      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <ShimmerBlock className="h-3 w-40" />
            <ShimmerBlock className="h-8 w-64" />
            <ShimmerBlock className="h-4 w-88 max-w-full" />
          </div>
          <ShimmerBlock className="h-20 w-36 rounded-xl" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
            <ShimmerBlock className="h-5 w-44" />
            {Array.from({ length: 3 }).map((_, i) => (
              <ShimmerBlock key={i} className="h-24 w-full rounded-xl" />
            ))}
          </div>
        </div>
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
            <ShimmerBlock className="h-5 w-40" />
            <ShimmerBlock className="h-28 w-full rounded-xl" />
            <ShimmerBlock className="h-28 w-full rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function PortalWorkspaceSkeleton({ label = 'Loading workspace portal' }) {
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5" role="status" aria-live="polite" aria-label={label}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <ShimmerBlock className="h-3 w-36" />
          <ShimmerBlock className="h-7 w-72 max-w-full" />
          <ShimmerBlock className="h-4 w-96 max-w-full" />
        </div>
        <div className="flex gap-2">
          <ShimmerBlock className="h-10 w-36 rounded-lg" />
          <ShimmerBlock className="h-10 w-32 rounded-lg" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4 space-y-2">
            <ShimmerBlock className="h-3 w-28" />
            <ShimmerBlock className="h-8 w-20" />
            <ShimmerBlock className="h-3 w-36" />
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <ShimmerBlock key={i} className="h-9 w-28 rounded-lg" />
          ))}
        </div>
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <ShimmerBlock key={i} className="h-24 w-full rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  );
}



