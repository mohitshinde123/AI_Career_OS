import { Link } from 'react-router-dom';
import InfoTooltip from '../../../components/InfoTooltip.jsx';

export default function DashboardControlHero({
  displayName,
  dateLabel,
  greeting,
  controlCenter,
  roadmapState,
}) {
  const { whereYouAre, currentGoal, whatIsMissing } = controlCenter;
  const isReady = roadmapState?.status === 'ready';

  return (
    <section className="space-y-6">
      {/* Header row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="mb-1 text-xs font-medium text-[var(--text-secondary)]">{dateLabel}</p>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            {greeting}, {displayName}
          </h1>
          <p className="mt-1 mb-0 max-w-2xl text-sm text-[var(--text-secondary)]">
            Your Overview — track where you stand, what is missing, and the highest-value step next.
          </p>
        </div>

        {isReady ? (
          <Link
            to="/roadmap"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 text-sm font-medium text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] whitespace-nowrap shrink-0"
          >
            <span>Open career roadmap</span>
            <span aria-hidden="true">→</span>
          </Link>
        ) : null}
      </div>

      {/* 4-column Career Operating System Status Strip */}
      <div className="grid grid-cols-1 divide-y divide-[var(--border-color)] rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        <div className="p-5 sm:border-b sm:border-r sm:border-[var(--border-color)] lg:border-b-0 lg:border-r-0">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            {currentGoal.hasCanonicalGoal ? 'Active role track' : 'Role track'}
          </div>
          <div className="mt-1.5 truncate font-display text-base font-bold text-[var(--text-primary)]">
            {currentGoal.roleTitle}
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            {currentGoal.hasCanonicalGoal ? (
              <>
                <span>{currentGoal.goalTypeLabel}</span>
                {currentGoal.targetTimeline ? (
                  <>
                    <span className="mx-1.5 text-[var(--text-muted)]" aria-hidden="true">·</span>
                    <span>{currentGoal.targetTimeline}</span>
                  </>
                ) : null}
              </>
            ) : currentGoal.preferredFocus ? (
              <span>Saved focus: {currentGoal.preferredFocus} · Track pending</span>
            ) : (
              <span>Select a published role track below</span>
            )}
          </div>
        </div>

        <div className="p-5 sm:border-b sm:border-[var(--border-color)] lg:border-b-0">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
            <span>{controlCenter.skillGaps?.status === 'ready' ? 'Verified skill score' : 'Roadmap completion'}</span>
            <InfoTooltip
              label="Explain verified skill score, verified readiness, and roadmap completion"
              content="Verified skill score is the weighted share of role skills backed by completed or verified roadmap proof. Verified readiness isolates skills with System Verified or higher proof. Roadmap completion tracks finished nodes across all stages."
            />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
              {controlCenter.skillGaps?.status === 'ready'
                ? `${whereYouAre.readinessScore}%`
                : isReady
                  ? `${whereYouAre.completionPercent}%`
                  : 'Setup'}
            </span>
            <span className="text-xs text-[var(--text-secondary)]">
              {controlCenter.skillGaps?.status === 'ready'
                ? `${whatIsMissing.evidencedSkillCount}/${whatIsMissing.totalSkillCount} role skills proven`
                : isReady
                  ? `${whereYouAre.completedActivities}/${whereYouAre.totalActivities} nodes`
                  : 'roadmap pending'}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
            <div
              className="h-full rounded-full bg-[var(--color-primary)] transition-all duration-200"
              style={{
                width: `${Math.min(
                  100,
                  Math.max(
                    0,
                    controlCenter.skillGaps?.status === 'ready'
                      ? whereYouAre.readinessScore
                      : whereYouAre.completionPercent,
                  ),
                )}%`,
              }}
            />
          </div>
          {isReady && controlCenter.skillGaps?.status === 'ready' ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--text-secondary)]">
              <span>
                Verified:{' '}
                <strong className="font-mono font-semibold tabular-nums text-[var(--success)]">
                  {whereYouAre.verifiedReadinessScore ?? 0}%
                </strong>
              </span>
              <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
              <span>
                Roadmap:{' '}
                <strong className="font-mono font-medium tabular-nums text-[var(--text-primary)]">
                  {whereYouAre.completionPercent}%
                </strong>
              </span>
            </div>
          ) : null}
        </div>

        <div className="p-5 sm:border-r sm:border-[var(--border-color)] lg:border-r-0">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Skill gaps</div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
              {controlCenter.skillGaps?.status === 'ready' || isReady
                ? whatIsMissing.remainingSkillCount
                : '—'}
            </span>
            <span className="text-xs text-[var(--text-secondary)]">
              {controlCenter.skillGaps?.status === 'ready' || isReady
                ? `of ${whatIsMissing.totalSkillCount} role skills`
                : 'select a role first'}
            </span>
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            {controlCenter.skillGaps?.status === 'ready' ? (
              <>
                <span className="font-mono tabular-nums font-medium text-[var(--success)]">
                  {whatIsMissing.evidencedSkillCount}
                </span>{' '}
                evidenced
                <span className="mx-1.5 text-[var(--text-muted)]" aria-hidden="true">·</span>
                <span className="font-mono tabular-nums font-medium text-[var(--color-accent)]">
                  {whatIsMissing.claimedUnverifiedCount}
                </span>{' '}
                claimed only
              </>
            ) : isReady ? (
              <>
                <span className="font-mono tabular-nums font-medium text-[var(--success)]">
                  {whatIsMissing.completedSkillCount}
                </span>{' '}
                completed
                <span className="mx-1.5 text-[var(--text-muted)]" aria-hidden="true">·</span>
                <span className="font-mono tabular-nums font-medium text-[var(--text-primary)]">
                  {whereYouAre.inProgressActivities}
                </span>{' '}
                in progress
              </>
            ) : (
              'Evaluated once target role is saved'
            )}
          </div>
        </div>

        <div className="p-5">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--text-secondary)]">
            <span>Workspace &amp; resume</span>
            <Link
              to="/resumes"
              className="font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] whitespace-nowrap"
            >
              {whereYouAre.activeResumeCount === 0 ? 'Import resume →' : 'Resume Studio →'}
            </Link>
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
              {whereYouAre.activeResumeCount}
            </span>
            <span className="text-xs text-[var(--text-secondary)]">
              {whereYouAre.activeResumeCount === 1 ? 'active resume' : 'active resumes'}
            </span>
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            Profile{' '}
            <span className="font-mono tabular-nums font-medium text-[var(--text-primary)]">
              {whereYouAre.profileCompleteness.percentage}%
            </span>
            {currentGoal.weeklyAvailabilityHours ? (
              <>
                <span className="mx-1.5 text-[var(--text-muted)]" aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{currentGoal.weeklyAvailabilityHours}h/wk</span>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
