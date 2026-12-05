import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, RefreshCw, X } from 'lucide-react';
import InfoTooltip from '../../../components/InfoTooltip.jsx';

function ReadinessRing({ score = 0, label = 'Evidenced' }) {
  const clamped = Math.min(100, Math.max(0, Math.round(Number(score) || 0)));
  const size = 76;
  const strokeWidth = 6;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative flex h-[76px] w-[76px] shrink-0 items-center justify-center">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        role="img"
        aria-label={`${clamped}% ${label.toLowerCase()} readiness`}
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          className="stroke-[var(--border-color)]"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="stroke-[var(--color-primary)] transition-[stroke-dashoffset] duration-300"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-mono text-base font-bold leading-none tabular-nums text-[var(--text-primary)]">
          {clamped}%
        </span>
        <span className="mt-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
          {label}
        </span>
      </div>
    </div>
  );
}

export default function ControlCenterTopStrip({
  displayName,
  dateLabel,
  greeting,
  viewModel,
  onRefreshNextBestAction,
  onDismissNextBestAction,
}) {
  const [refreshingNba, setRefreshingNba] = useState(false);
  const [dismissingNba, setDismissingNba] = useState(false);
  const [nbaError, setNbaError] = useState('');

  const { primaryCta, controlStrip } = viewModel;
  const { whereYouAre, currentGoal, missingProof, nextBestAction } = controlStrip;

  async function handleRefreshNba() {
    if (!onRefreshNextBestAction || refreshingNba) return;
    setRefreshingNba(true);
    setNbaError('');
    try {
      await onRefreshNextBestAction();
    } catch (err) {
      setNbaError(err?.message || 'Unable to refresh recommendation.');
    } finally {
      setRefreshingNba(false);
    }
  }

  async function handleDismissNba() {
    if (!onDismissNextBestAction || !nextBestAction.canDismiss || dismissingNba) return;
    setDismissingNba(true);
    setNbaError('');
    try {
      await onDismissNextBestAction(nextBestAction.actionId);
    } catch (err) {
      setNbaError(err?.message || 'Unable to dismiss recommendation.');
    } finally {
      setDismissingNba(false);
    }
  }

  return (
    <section className="space-y-5" aria-label="Overview summary">
      {/* Header Row — Single Primary Filled CTA */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="mb-1 text-xs font-medium text-[var(--text-secondary)]">
            {dateLabel}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            {greeting}, {displayName}
          </h1>
          <p className="mt-1 mb-0 max-w-2xl text-sm text-[var(--text-secondary)]">
            Overview — live readiness, role-tree progression, proof gaps, and your single highest-leverage next move.
          </p>
        </div>

        <Link
          to={primaryCta.to}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[var(--color-primary)] px-4 text-sm font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)]"
        >
          <span>{primaryCta.label}</span>
          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </Link>
      </div>

      {/* 4-Question Control Strip */}
      <div className="grid grid-cols-1 divide-y divide-[var(--border-color)] rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] sm:grid-cols-2 sm:divide-y-0 xl:grid-cols-4 xl:divide-x">
        {/* 1. Where You Are */}
        <div className="flex flex-col justify-between gap-3 p-5 sm:border-b sm:border-r sm:border-[var(--border-color)] xl:border-b-0 xl:border-r-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Where you are
            </span>
            <InfoTooltip
              label="Explain readiness metrics"
              content="Verified skill score measures role skills backed by completed or verified roadmap proof. Verified readiness isolates skills with System Verified or external proof."
            />
          </div>

          <div className="flex items-center gap-4">
            <ReadinessRing
              score={whereYouAre.score}
              label={whereYouAre.ringMode}
            />
            <div className="min-w-0 space-y-1">
              <div className="text-xs text-[var(--text-secondary)]">
                {whereYouAre.hasSkillGaps ? (
                  <>
                    <strong className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                      {whereYouAre.evidencedSkillCount}/{whereYouAre.totalSkillCount}
                    </strong>{' '}
                    skills proven
                  </>
                ) : whereYouAre.isRoadmapReady ? (
                  <>
                    <strong className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                      {whereYouAre.completedActivities}/{whereYouAre.totalActivities}
                    </strong>{' '}
                    nodes done
                  </>
                ) : (
                  'Roadmap pending'
                )}
              </div>
              <div className="text-xs text-[var(--text-secondary)] tabular-nums">
                Verified{' '}
                <span className="font-mono font-semibold text-[var(--success)]">
                  {whereYouAre.verifiedReadinessScore}%
                </span>
                <span className="mx-1.5 text-[var(--border-color)]" aria-hidden="true">·</span>
                Tree{' '}
                <span className="font-mono font-medium text-[var(--text-primary)]">
                  {whereYouAre.completionPercent}%
                </span>
              </div>
              {whereYouAre.claimedCoverageScore !== null ? (
                <div className="text-xs text-[var(--text-secondary)] tabular-nums">
                  Claimed{' '}
                  <span className="font-mono font-medium text-[var(--text-primary)]">
                    {whereYouAre.claimedCoverageScore}%
                  </span>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {/* 2. Current Goal */}
        <div className="flex flex-col justify-between gap-3 p-5 sm:border-b sm:border-[var(--border-color)] xl:border-b-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Current goal
            </span>
            <Link
              to={currentGoal.hasCanonicalGoal ? '/roles' : '/career-selection'}
              className="text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
            >
              {currentGoal.hasCanonicalGoal ? 'Switch' : 'Select'}
            </Link>
          </div>

          <div className="min-w-0 space-y-1.5">
            <h2 className="truncate font-display text-lg font-bold tracking-tight text-[var(--text-primary)]">
              {currentGoal.roleTitle}
            </h2>
            <p className="mb-0 text-xs text-[var(--text-secondary)]">
              {currentGoal.hasCanonicalGoal ? (
                <>
                  <span>{currentGoal.goalTypeLabel}</span>
                  {currentGoal.targetTimeline ? (
                    <>
                      <span className="mx-1.5 text-[var(--border-color)]" aria-hidden="true">·</span>
                      <span>{currentGoal.targetTimeline}</span>
                    </>
                  ) : null}
                </>
              ) : currentGoal.preferredFocus ? (
                <span>Focus: {currentGoal.preferredFocus} · Track pending</span>
              ) : (
                <span>Choose one of 11 published role tracks</span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] pt-2.5 text-xs text-[var(--text-secondary)]">
            <span className="truncate">
              <strong className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                Stage {currentGoal.activeStageNumber}/{currentGoal.totalStages}
              </strong>
              <span className="mx-1.5 text-[var(--border-color)]" aria-hidden="true">·</span>
              <span>{currentGoal.activeStageTitle}</span>
            </span>
            {currentGoal.weeklyAvailabilityHours ? (
              <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                {currentGoal.weeklyAvailabilityHours}h/wk
              </span>
            ) : null}
          </div>
        </div>

        {/* 3. Missing Proof */}
        <div className="flex flex-col justify-between gap-3 p-5 sm:border-r sm:border-[var(--border-color)] xl:border-r-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Missing proof
            </span>
            <Link
              to="/evidence?fastTrack=1"
              className="text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
            >
              Verify proof →
            </Link>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                {whereYouAre.hasSkillGaps || whereYouAre.isRoadmapReady
                  ? missingProof.remainingSkillCount
                  : '—'}
              </span>
              <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                {whereYouAre.hasSkillGaps || whereYouAre.isRoadmapReady
                  ? `of ${missingProof.totalSkillCount} role skills`
                  : 'select a role first'}
              </span>
            </div>

            {missingProof.topGapNames.length > 0 ? (
              <p className="mb-0 truncate text-xs text-[var(--text-secondary)]" title={missingProof.topGapNames.join(', ')}>
                Priority: {missingProof.topGapNames.join(' · ')}
              </p>
            ) : (
              <p className="mb-0 text-xs text-[var(--text-secondary)]">
                {whereYouAre.hasSkillGaps
                  ? 'All required role skills are evidenced.'
                  : 'Skill gaps appear once a role is active.'}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-[var(--border-color)] pt-2.5 text-xs text-[var(--text-secondary)] tabular-nums">
            <span>
              <strong className="font-mono font-semibold text-[var(--warning)]">
                {missingProof.claimedUnverifiedCount}
              </strong>{' '}
              claimed only
            </span>
            <span className="text-[var(--border-color)]" aria-hidden="true">·</span>
            <span>
              <strong className="font-mono font-semibold text-[var(--text-primary)]">
                {missingProof.unblockedGapCount}
              </strong>{' '}
              unblocked
            </span>
          </div>
        </div>

        {/* 4. Next Best Action */}
        <div className="flex flex-col justify-between gap-3 p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Next best action
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleRefreshNba}
                disabled={refreshingNba}
                aria-label="Refresh next best action"
                title="Recalculate next best action"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshingNba ? 'animate-spin' : ''}`} aria-hidden="true" />
              </button>
              {nextBestAction.canDismiss ? (
                <button
                  type="button"
                  onClick={handleDismissNba}
                  disabled={dismissingNba}
                  aria-label="Dismiss next best action"
                  title="Dismiss current recommendation"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-50"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>

          <div className="min-w-0 space-y-1">
            <p className="mb-0 line-clamp-2 text-sm font-semibold leading-snug text-[var(--text-primary)]">
              {nextBestAction.title}
            </p>
            <p className="mb-0 line-clamp-2 text-xs text-[var(--text-secondary)]">
              {nextBestAction.reason}
            </p>
            {nbaError ? (
              <p className="mb-0 text-xs text-[var(--danger)]" role="alert">
                {nbaError}
              </p>
            ) : null}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-[var(--border-color)] pt-2.5">
            <span className="truncate text-xs text-[var(--text-secondary)] tabular-nums">
              <strong className="font-mono font-semibold text-[var(--success)]">
                {nextBestAction.impactLabel}
              </strong>
              <span className="mx-1.5 text-[var(--border-color)]" aria-hidden="true">·</span>
              <span>{nextBestAction.effortLabel}</span>
            </span>
            <Link
              to={nextBestAction.ctaTo}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold text-[var(--color-primary)] transition-colors hover:text-[var(--color-primary-hover)]"
            >
              <span>Start</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
