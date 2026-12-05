import { Link } from 'react-router-dom';
import InfoTooltip from '../../../components/InfoTooltip.jsx';

const BAND_STYLES = {
  interview_ready: {
    dot: 'bg-[var(--success)]',
    text: 'text-[var(--success)]',
  },
  portfolio_emerging: {
    dot: 'bg-[var(--color-primary)]',
    text: 'text-[var(--color-primary)]',
  },
  building_proof: {
    dot: 'bg-[var(--warning)]',
    text: 'text-[var(--warning)]',
  },
  not_started: {
    dot: 'bg-[var(--text-muted)]',
    text: 'text-[var(--text-secondary)]',
  },
};

const SEVERITY_DOT = {
  high: 'bg-[var(--danger)]',
  medium: 'bg-[var(--warning)]',
  low: 'bg-[var(--text-muted)]',
};

export default function PortfolioReadinessCard({
  portfolioReadiness = null,
  onOpenFastTrack = null,
  compact = false,
}) {
  if (!portfolioReadiness) {
    return (
      <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">Portfolio Readiness</h2>
            <p className="mb-0 mt-1 text-sm text-[var(--text-secondary)]">
              Select a target role to calculate your deterministic portfolio readiness score and see exactly what proof is missing.
            </p>
          </div>
          <Link
            to="/career-selection"
            className="inline-flex h-9 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] whitespace-nowrap shrink-0"
          >
            Select target role →
          </Link>
        </div>
      </section>
    );
  }

  const bandStyle = BAND_STYLES[portfolioReadiness.band] || BAND_STYLES.not_started;
  const pillars = portfolioReadiness.pillars || [];
  const missingRequirements = portfolioReadiness.missingRequirements || [];
  const metrics = portfolioReadiness.metrics || {};

  function renderMissingAction(item) {
    if (onOpenFastTrack && item.ctaTo === '/evidence?fastTrack=1') {
      return (
        <button
          type="button"
          onClick={onOpenFastTrack}
          className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-3 text-xs font-semibold text-[var(--color-primary)] transition-colors hover:border-[var(--color-primary)] whitespace-nowrap shrink-0"
        >
          <span>{item.ctaLabel}</span>
          <span aria-hidden="true">→</span>
        </button>
      );
    }
    return (
      <Link
        to={item.ctaTo || '/roadmap'}
        className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)] whitespace-nowrap shrink-0"
      >
        <span>{item.ctaLabel}</span>
        <span aria-hidden="true">→</span>
      </Link>
    );
  }

  return (
    <section
      className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]"
      aria-labelledby="portfolio-readiness-heading"
    >
      {/* Top Score & Band Summary */}
      <div className="flex flex-col gap-4 border-b border-[var(--border-color)] p-4 sm:px-5 sm:py-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="portfolio-readiness-heading" className="text-base font-bold text-[var(--text-primary)]">
              Portfolio Readiness
            </h2>
            <InfoTooltip
              label="Explain Portfolio Readiness formula"
              content="Portfolio Readiness combines four deterministic pillars: Core Skill Proof Coverage (35%), Applied Project Depth (30%), Verification Strength (25%), and Artifact Completeness (10%)."
            />
            <span className="text-[var(--border-color)]" aria-hidden="true">·</span>
            <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${bandStyle.text}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${bandStyle.dot}`} aria-hidden="true" />
              <span>{portfolioReadiness.bandLabel}</span>
            </span>
          </div>
          <p className="mb-0 max-w-2xl text-sm text-[var(--text-secondary)]">
            {portfolioReadiness.summaryExplanation}
          </p>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <div className="text-left lg:text-right">
            <div className="font-mono text-3xl font-bold tabular-nums tracking-tight text-[var(--text-primary)]">
              {portfolioReadiness.overallScore}%
            </div>
            <div className="text-xs text-[var(--text-secondary)]">
              <span className="font-mono tabular-nums font-medium text-[var(--success)]">
                {metrics.verifiedProjectCount ?? 0}
              </span>{' '}
              verified project{(metrics.verifiedProjectCount ?? 0) === 1 ? '' : 's'}
              <span className="mx-1.5 text-[var(--border-color)]" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums font-medium text-[var(--text-primary)]">
                {metrics.systemVerifiedCount ?? 0}
              </span>{' '}
              system verified
              {(metrics.assessmentVerifiedCount ?? 0) > 0 ? (
                <>
                  <span className="mx-1.5 text-[var(--border-color)]" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums font-medium text-[var(--success)]">
                    {metrics.assessmentVerifiedCount}
                  </span>{' '}
                  assessment verified
                </>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {/* 4 Deterministic Pillars */}
      {!compact && pillars.length > 0 ? (
        <div className="grid grid-cols-1 divide-y divide-[var(--border-color)] border-b border-[var(--border-color)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
          {pillars.map((pillar, idx) => (
            <div
              key={pillar.key}
              className={`px-4 py-3.5 ${
                idx < 2 ? 'sm:border-b sm:border-[var(--border-color)] lg:border-b-0' : ''
              } ${idx % 2 === 0 ? 'sm:border-r sm:border-[var(--border-color)] lg:border-r-0' : ''}`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[var(--text-secondary)]">{pillar.label}</span>
                <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                  {pillar.weight}%
                </span>
              </div>
              <div className="mt-1.5 flex items-baseline justify-between gap-2">
                <span className="font-mono text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                  {pillar.score}%
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                  +{pillar.weightedContribution} pts
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                <div
                  className={`h-full rounded-full transition-transform duration-300 origin-left ${
                    pillar.score >= 75
                      ? 'bg-[var(--success)]'
                      : pillar.score > 0
                        ? 'bg-[var(--color-primary)]'
                        : 'bg-[var(--border-color)]'
                  }`}
                  style={{ transform: `scaleX(${Math.min(100, Math.max(0, pillar.score)) / 100})` }}
                />
              </div>
              <p className="mb-0 mt-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                {pillar.detail}
              </p>
            </div>
          ))}
        </div>
      ) : null}

      {/* Mandatory Founder Requirement 2: Explicit "What's Missing" Breakdown */}
      <div className="bg-[var(--bg-elevated)] px-4 py-3.5 sm:px-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-[var(--text-secondary)]">
            {missingRequirements.length > 0
              ? `What is missing to raise your score (${missingRequirements.length})`
              : 'All portfolio readiness criteria met'}
          </h3>
          {missingRequirements.length > 0 ? (
            <span className="text-[11px] text-[var(--text-secondary)]">
              Ranked by readiness impact
            </span>
          ) : null}
        </div>

        {missingRequirements.length > 0 ? (
          <ul className="mt-3 divide-y divide-[var(--border-color)] rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)]">
            {missingRequirements.map((item) => (
              <li
                key={item.code}
                className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-start gap-2">
                    <span
                      className={`mt-1.5 h-1.5 w-1.5 rounded-full shrink-0 ${SEVERITY_DOT[item.severity] || SEVERITY_DOT.low}`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {item.title}
                      </span>
                      <span className="font-mono text-xs font-semibold tabular-nums text-[var(--success)] whitespace-nowrap">
                        +{item.impactPoints}% impact
                      </span>
                    </div>
                  </div>
                  <p className="mb-0 pl-3.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {item.detail}
                  </p>
                </div>

                <div className="pl-3.5 sm:pl-0">
                  {renderMissingAction(item)}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mb-0 mt-2 text-xs text-[var(--success)]">
            Core skills, applied GitHub projects, verification strength, and live artifact links are all verified for {portfolioReadiness.roleTitle || 'your target role'}.
          </p>
        )}
      </div>
    </section>
  );
}
