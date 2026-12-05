import { TIER_RANK, VERIFICATION_LADDER_STEPS } from './evidence-helpers.js';

export default function VerificationLadder({
  currentTier = 'none',
  compact = false,
  showDescriptions = false,
  className = '',
}) {
  const currentRank = TIER_RANK[currentTier] ?? 0;

  if (compact) {
    return (
      <div className={`space-y-2 ${className}`} aria-label="Verification ladder">
        <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-secondary)]">
          <span>Verification ladder</span>
          <span className="font-mono tabular-nums text-[var(--text-primary)]">
            Step {currentRank}/4
          </span>
        </div>
        <ol className="grid grid-cols-4 gap-1.5">
          {VERIFICATION_LADDER_STEPS.map((step) => {
            const achieved = currentRank >= step.stepNumber;
            const isCurrent = currentRank === step.stepNumber;
            const isFuturePhase = step.available === false;
            return (
              <li key={step.tier} className="min-w-0">
                <div
                  className={`h-1.5 rounded-full transition-colors ${
                    achieved
                      ? step.stepNumber >= 3
                        ? 'bg-[var(--success)]'
                        : 'bg-[var(--color-primary)]'
                      : 'bg-[var(--border-color)]'
                  }`}
                />
                <div
                  className={`mt-1.5 text-[10.5px] leading-[1.25] ${
                    isCurrent
                      ? 'font-semibold text-[var(--text-primary)]'
                      : achieved
                        ? 'font-medium text-[var(--text-primary)]'
                        : isFuturePhase
                          ? 'text-[var(--text-muted)]'
                          : 'text-[var(--text-secondary)]'
                  }`}
                  title={step.description}
                >
                  {step.shortLabel}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    );
  }

  return (
    <section
      className={`rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-6 py-4 ${className}`}
      aria-label="Verification ladder"
    >
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xs font-semibold text-[var(--text-secondary)]">
            Verification Ladder
          </h2>
          <p className="mb-0 mt-0.5 text-xs text-[var(--text-secondary)]">
            Every skill and project proof climbs four transparent trust tiers — no black-box scoring.
          </p>
        </div>
        {currentRank > 0 ? (
          <span className="font-mono text-xs font-medium tabular-nums text-[var(--text-primary)] whitespace-nowrap">
            Highest tier reached: Step {currentRank}/4
          </span>
        ) : null}
      </div>

      <ol className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {VERIFICATION_LADDER_STEPS.map((step, index) => {
          const achieved = currentRank >= step.stepNumber;
          const isCurrent = currentRank === step.stepNumber;
          const isFuture = step.available === false;
          return (
            <li
              key={step.tier}
              className={`relative rounded-lg border px-3.5 py-3 transition-colors ${
                isCurrent
                  ? 'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)]'
                  : achieved
                    ? 'border-[var(--success)]/35 bg-[var(--success)]/10'
                    : 'border-[var(--border-color)] bg-[var(--bg-elevated)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-full font-mono text-[11px] font-semibold tabular-nums ${
                      achieved
                        ? step.stepNumber >= 3
                          ? 'bg-[var(--success)] text-[var(--color-primary-fg)]'
                          : 'bg-[var(--color-primary)] text-[var(--color-primary-fg)]'
                        : 'border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
                    }`}
                    aria-hidden="true"
                  >
                    {achieved ? '✓' : index + 1}
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      isFuture && !achieved
                        ? 'text-[var(--text-secondary)]'
                        : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {step.label}
                  </span>
                </div>
                {isFuture ? (
                  <span className="font-mono text-[11px] font-medium tabular-nums text-[var(--text-secondary)]">
                    Phase 9+
                  </span>
                ) : null}
              </div>
              {showDescriptions ? (
                <p className="mb-0 mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  {step.description}
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
