import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import InfoTooltip from '../../../components/InfoTooltip.jsx';
import { SPRING_SNAPPY, m } from '../../../lib/motion.js';
import {
  resolveSkillGapAction,
  shouldShowResumeImportBanner,
} from './skill-gap-helpers.js';

const PRIORITY_STYLES = {
  critical: {
    label: 'Critical',
    textClass: 'text-[var(--danger)]',
    dotClass: 'bg-[var(--danger)]',
  },
  high: {
    label: 'High',
    textClass: 'text-[var(--warning)]',
    dotClass: 'bg-[var(--warning)]',
  },
  medium: {
    label: 'Medium',
    textClass: 'text-[var(--color-primary)]',
    dotClass: 'bg-[var(--color-primary)]',
  },
  low: {
    label: 'Low',
    textClass: 'text-[var(--text-secondary)]',
    dotClass: 'bg-[var(--text-muted)]',
  },
};

const GAP_STATUS_LABELS = {
  in_progress: 'In progress',
  claimed_unverified: 'Added by you · needs proof',
  missing: 'Missing',
};

const GAP_STATUS_TEXT_CLASS = {
  in_progress: 'text-[var(--color-primary)]',
  claimed_unverified: 'text-[var(--warning)]',
  missing: 'text-[var(--text-secondary)]',
};

const REQUIREMENT_TYPE_LABELS = {
  core: 'Core',
  important: 'Important',
  optional: 'Optional',
};

const VERIFICATION_TIER_LABELS = {
  externally_validated: 'Assessment Verified',
  system_verified: 'System Verified',
  artifact_submitted: 'Evidence Submitted',
  self_reported: 'Completed',
};

function formatSources(sources = []) {
  if (!Array.isArray(sources) || !sources.length) return '';
  const labels = [...new Set(sources.map((s) => (s.sourceType === 'profile' ? 'Profile' : 'Resume')))];
  return `Claimed in ${labels.join(' & ')}`;
}

export default function SkillGapOverviewPanel({
  skillGapState,
  activeResumeCount = 0,
  onRefresh,
  onRecalculate,
  refreshing = false,
}) {
  const [activeTab, setActiveTab] = useState('gaps');
  const [showUnmatched, setShowUnmatched] = useState(false);
  const [resumeBannerDismissed, setResumeBannerDismissed] = useState(false);

  const handleRefreshAction = onRefresh || onRecalculate || null;
  const status = skillGapState?.status || 'unavailable';
  const summary = skillGapState?.summary || null;
  const gaps = skillGapState?.gaps || [];
  const evidencedSkills = skillGapState?.evidencedSkills || [];
  const unmatchedClaims = skillGapState?.claimedSkills?.unmatched || [];
  const roleTitle = skillGapState?.role?.title || 'your target role';
  const roadmapInitialized = Boolean(skillGapState?.roadmap?.initialized);

  const filteredGaps = useMemo(() => {
    if (activeTab === 'unblocked') {
      return gaps.filter((gap) => gap.dependency?.status !== 'blocked');
    }
    if (activeTab === 'claimed_unverified') {
      return gaps.filter((gap) => gap.status === 'claimed_unverified');
    }
    if (activeTab === 'missing') {
      return gaps.filter((gap) => gap.status === 'missing');
    }
    return gaps;
  }, [gaps, activeTab]);

  if (!skillGapState || status === 'unavailable') {
    return null;
  }

  if (status === 'no_active_goal') {
    return (
      <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]">
        <div className="flex flex-col gap-4 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">Skill Gap Engine</h2>
            <p className="mt-1 mb-0 max-w-2xl text-sm text-[var(--text-secondary)]">
              Select a target role to compare your claimed skills (profile &amp; resume) and evidenced roadmap skills against skills employers look for.
            </p>
          </div>
          <Link
            to="/career-selection"
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] whitespace-nowrap shrink-0"
          >
            Select target role →
          </Link>
        </div>
      </section>
    );
  }

  if (status === 'no_role_requirements' || !summary) {
    return (
      <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-6 py-5">
        <h2 className="text-base font-bold text-[var(--text-primary)]">Skill Gap Engine</h2>
        <p className="mt-1 mb-0 text-sm text-[var(--text-secondary)]">
          {skillGapState.message || 'Published role skill requirements are not yet available for this career track.'}
        </p>
      </section>
    );
  }

  const tabs = [
    { id: 'gaps', label: `All gaps (${gaps.length})` },
    { id: 'unblocked', label: `Unblocked (${summary.unblockedGapCount})` },
    { id: 'claimed_unverified', label: `Claimed only (${summary.claimedUnverifiedCount})` },
    { id: 'missing', label: `Missing (${summary.missingCount})` },
    { id: 'evidenced', label: `Evidenced (${summary.evidencedCount})` },
  ];

  return (
    <section
      className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]"
      aria-labelledby="skill-gap-engine-heading"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-[var(--border-color)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="skill-gap-engine-heading" className="text-base font-bold tracking-tight text-[var(--text-primary)]">
              Skill Gap Engine
            </h2>
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              {roleTitle}
            </span>
          </div>
          <p className="mt-0.5 mb-0 text-xs text-[var(--text-secondary)]">
            Compares your proven work and self-added skills against skills employers look for.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {handleRefreshAction ? (
            <button
              type="button"
              onClick={handleRefreshAction}
              disabled={refreshing}
              className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-elevated)] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-60 whitespace-nowrap"
            >
              {refreshing ? 'Refreshing…' : 'Recalculate'}
            </button>
          ) : null}
          <Link
            to="/roadmap"
            className="inline-flex min-h-[40px] items-center justify-center rounded-lg bg-[var(--color-primary)] px-3.5 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors duration-150 hover:bg-[var(--color-primary-hover)] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] whitespace-nowrap"
          >
            {roadmapInitialized ? 'Open Roadmap →' : 'Start roadmap →'}
          </Link>
        </div>
      </div>

      {/* Verified vs Self-added Breakdown Strip */}
      <div className="grid grid-cols-2 border-b border-[var(--border-color)] sm:grid-cols-4 sm:divide-x sm:divide-[var(--border-color)]">
        <div className="border-b border-r border-[var(--border-color)] px-5 py-3.5 sm:border-b-0 sm:border-r-0 sm:px-6">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
            <span>Verified skill score</span>
            <InfoTooltip
              label="Explain Verified Skill Score"
              content="Share of skills employers look for that you have backed with completed or verified roadmap work. Core skills count more than optional ones."
            />
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-xl font-semibold tabular-nums whitespace-nowrap text-[var(--text-primary)]">
              {summary.readinessScore}%
            </span>
            <span className="text-xs text-[var(--text-secondary)]">
              proven
            </span>
          </div>
          <div className="mt-1 flex items-center gap-1 text-xs text-[var(--text-secondary)]">
            <span>
              Added by you:{' '}
              <span className="font-mono tabular-nums font-medium text-[var(--text-primary)]">
                {summary.claimedCoverageScore}%
              </span>
            </span>
            <InfoTooltip
              label="Explain Added Skills"
              content="Skills listed on your profile or resume. They raise your verified skill score once you back them with proof on your roadmap."
            />
          </div>
        </div>

        <div className="border-b border-[var(--border-color)] px-5 py-3.5 sm:border-b-0 sm:px-6">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Proven skills</div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="font-mono text-xl font-semibold tabular-nums text-[var(--success)]">
              {summary.evidencedCount}
            </span>
            <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
              / {summary.totalRequiredSkills}
            </span>
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            Completed or verified on roadmap
          </div>
        </div>

        <div className="border-r border-[var(--border-color)] px-5 py-3.5 sm:border-r-0 sm:px-6">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Added by you · needs proof</div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="font-mono text-xl font-semibold tabular-nums text-[var(--warning)]">
              {summary.claimedUnverifiedCount}
            </span>
            <span className="text-xs text-[var(--text-secondary)]">
              need proof
            </span>
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            {summary.claimedUnverifiedCount >= 2 ? (
              <Link
                to="/evidence?fastTrack=1"
                className="font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)]"
              >
                Verify with a GitHub repo →
              </Link>
            ) : (
              'Listed on profile or resume only'
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 sm:px-6">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Open skill gaps</div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="font-mono text-xl font-semibold tabular-nums text-[var(--text-primary)]">
              {summary.missingCount + summary.inProgressCount}
            </span>
            <span className="text-xs text-[var(--text-secondary)]">
              ({summary.inProgressCount} in progress)
            </span>
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            <span className="font-mono tabular-nums font-semibold text-[var(--color-primary)]">
              {summary.unblockedGapCount}
            </span>{' '}
            ready to start
          </div>
        </div>
      </div>

      {/* Filter Bar with layoutId Spring Active Tab */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] bg-[var(--bg-elevated)] px-5 py-2.5 sm:px-6">
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Skill gap views">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`relative min-h-[34px] rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'text-[var(--color-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isActive ? (
                  <m.span
                    layoutId="skill-gap-tab-active"
                    transition={SPRING_SNAPPY}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-md bg-[var(--bg-surface)] ring-1 ring-[var(--border-color)]"
                  />
                ) : null}
                <span className="relative z-10 font-medium tabular-nums">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {unmatchedClaims.length > 0 ? (
          <button
            type="button"
            onClick={() => setShowUnmatched((prev) => !prev)}
            className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap"
          >
            {showUnmatched
              ? 'Hide extra claimed skills'
              : `${unmatchedClaims.length} claimed skill${unmatchedClaims.length === 1 ? '' : 's'} outside role track`}
          </button>
        ) : null}
      </div>

      {/* Transparency drawer for claimed skills outside role requirements */}
      {showUnmatched && unmatchedClaims.length > 0 ? (
        <div className="border-b border-[var(--border-color)] bg-[var(--bg-elevated)] px-5 py-3 text-xs text-[var(--text-secondary)] sm:px-6">
          <div className="font-semibold text-[var(--text-primary)]">
            Claimed skills outside {roleTitle} requirements
          </div>
          <p className="mt-0.5 mb-2 text-[var(--text-secondary)]">
            These appear on your profile or active resume but are not required for your current target role, so they do not alter role readiness:
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[var(--text-secondary)]">
            {unmatchedClaims.map((claim) => (
              <span key={claim.skillName}>
                <strong className="font-medium text-[var(--text-primary)]">{claim.skillName}</strong>{' '}
                <span className="text-[var(--text-secondary)]">({formatSources(claim.sources)})</span>
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {/* Discoverable Resume Import Banner when 0 active resumes */}
      {shouldShowResumeImportBanner({
        activeResumeCount,
        dismissed: resumeBannerDismissed,
      }) ? (
        <div className="flex flex-col gap-2.5 border-b border-[var(--border-color)] bg-[var(--bg-active-nav)] px-5 py-3 text-xs text-[var(--text-primary)] sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>
            {summary.claimedUnverifiedCount > 0 || unmatchedClaims.length > 0
              ? `Want faster skill discovery? Import your PDF or DOCX resume to auto-extract additional claimed skills and benchmark them against ${roleTitle}.`
              : `Have an existing resume? Import a PDF or DOCX in Resume Studio to automatically extract claimed skills and benchmark them against ${roleTitle}.`}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/resumes"
              className="inline-flex min-h-[36px] items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] whitespace-nowrap"
            >
              Import resume →
            </Link>
            <button
              type="button"
              onClick={() => setResumeBannerDismissed(true)}
              aria-label="Dismiss resume import reminder"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              ×
            </button>
          </div>
        </div>
      ) : null}

      {/* Main Data Table */}
      {activeTab === 'evidenced' ? (
        evidencedSkills.length > 0 ? (
          <div className="divide-y divide-[var(--border-color)]/80">
            <div className="hidden grid-cols-[minmax(0,1.4fr)_120px_160px_140px] gap-4 bg-[var(--bg-surface)] px-6 py-2.5 text-xs font-medium text-[var(--text-secondary)] md:grid">
              <div>Skill</div>
              <div>Importance</div>
              <div>Proof status</div>
              <div className="text-right">Score share</div>
            </div>
            {evidencedSkills.map((skill) => (
              <div
                key={skill.skillId}
                className="grid grid-cols-1 gap-2 px-5 py-3.5 transition-colors hover:bg-[var(--bg-elevated)] sm:px-6 md:grid-cols-[minmax(0,1.4fr)_120px_160px_140px] md:items-center md:gap-4"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-[var(--text-primary)]">{skill.skillName}</div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    <span>{skill.category}</span>
                    {skill.isAlsoClaimed ? (
                      <>
                        <span className="mx-1.5 text-[var(--border-color)]" aria-hidden="true">·</span>
                        <span>Confirmed against claimed skill</span>
                      </>
                    ) : null}
                  </div>
                </div>
                <div className="text-xs font-medium text-[var(--text-secondary)]">
                  {REQUIREMENT_TYPE_LABELS[skill.requirementType] || skill.requirementType}
                </div>
                <div className="text-xs font-medium text-[var(--success)]">
                  {VERIFICATION_TIER_LABELS[skill.verificationTier]
                    || (skill.evidenceStatus === 'verified' ? 'System Verified' : 'Completed')}
                  {skill.acceptedEvidenceCount > 0 ? (
                    <span className="ml-1.5 font-mono text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                      ({skill.acceptedEvidenceCount} proof)
                    </span>
                  ) : null}
                </div>
                <div className="font-mono text-xs font-semibold tabular-nums whitespace-nowrap text-[var(--success)] md:text-right">
                  +{skill.readinessContribution}%
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="px-6 py-8 text-center text-sm text-[var(--text-secondary)]">
            No role skills have verified or completed roadmap evidence yet. Complete a skill node on your roadmap to build verified readiness.
          </div>
        )
      ) : filteredGaps.length > 0 ? (
        <div className="divide-y divide-[var(--border-color)]/80">
          {/* Desktop Column Headers — 148px Impact column prevents '+5.1% readiness' wrapping */}
          <div className="hidden grid-cols-[minmax(0,1.2fr)_88px_minmax(0,1.4fr)_minmax(0,1fr)_148px_136px] gap-4 bg-[var(--bg-surface)] px-6 py-2.5 text-xs font-medium text-[var(--text-secondary)] lg:grid">
            <div>Skill</div>
            <div>Priority</div>
            <div>Why it matters</div>
            <div>Availability</div>
            <div className="text-right">Impact</div>
            <div className="text-right">Action</div>
          </div>

          {filteredGaps.map((gap) => {
            const priorityStyle = PRIORITY_STYLES[gap.priority] || PRIORITY_STYLES.medium;
            const statusTextClass = GAP_STATUS_TEXT_CLASS[gap.status] || 'text-[var(--text-secondary)]';
            const sourceText = formatSources(gap.claimedSources);
            const rowAction = resolveSkillGapAction(gap, { roadmapInitialized });
            const impactText = gap.readinessImpact?.label || `+${gap.readinessImpact?.percentagePoints ?? 0}% readiness`;
            const rawDependency = gap.dependency?.summary || 'Ready to start';
            const dependencyLabel = rawDependency === 'No unmet prerequisites' ? 'Ready to start' : rawDependency;

            return (
              <div
                key={gap.skillId}
                className="grid grid-cols-1 gap-2.5 px-5 py-4 transition-colors hover:bg-[var(--bg-elevated)] sm:px-6 lg:grid-cols-[minmax(0,1.2fr)_88px_minmax(0,1.4fr)_minmax(0,1fr)_148px_136px] lg:items-center lg:gap-4"
              >
                {/* Skill Name + Category + Claimed vs Missing state */}
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                      #{gap.priorityRank}
                    </span>
                    <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {gap.skillName}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-[var(--text-secondary)]">
                    <span>{gap.category}</span>
                    <span className="text-[var(--border-color)]" aria-hidden="true">·</span>
                    <span>{REQUIREMENT_TYPE_LABELS[gap.requirementType] || gap.requirementType}</span>
                    <span className="text-[var(--border-color)]" aria-hidden="true">·</span>
                    <span className={`font-medium ${statusTextClass}`}>
                      {GAP_STATUS_LABELS[gap.status] || gap.status}
                    </span>
                  </div>
                  {gap.isClaimed && sourceText ? (
                    <div className="mt-0.5 text-[11px] text-[var(--warning)]">
                      {sourceText}
                    </div>
                  ) : null}
                </div>

                {/* Priority */}
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${priorityStyle.dotClass}`} aria-hidden="true" />
                  <span className={priorityStyle.textClass}>{priorityStyle.label}</span>
                </div>

                {/* Reason */}
                <p className="mb-0 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {gap.reason}
                </p>

                {/* Availability */}
                <div className="text-xs">
                  <span
                    className={
                      gap.dependency?.status === 'blocked'
                        ? 'font-medium text-[var(--warning)]'
                        : gap.dependency?.status === 'ready'
                          ? 'font-medium text-[var(--success)]'
                          : 'text-[var(--text-secondary)]'
                    }
                  >
                    {dependencyLabel}
                  </span>
                </div>

                {/* Readiness Impact — strictly single line via whitespace-nowrap */}
                <div className="flex items-center justify-between lg:block lg:text-right">
                  <span className="text-xs font-medium text-[var(--text-secondary)] lg:hidden">
                    Score impact
                  </span>
                  <span className="inline-block font-mono text-xs font-semibold tabular-nums whitespace-nowrap text-[var(--text-primary)]">
                    {impactText}
                  </span>
                </div>

                {/* Secondary Hairline Action */}
                <div className="flex lg:justify-end">
                  <Link
                    to={rowAction.to}
                    aria-label={`${rowAction.label} for ${gap.skillName}`}
                    className={`inline-flex min-h-[44px] w-full items-center justify-center gap-1 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap lg:min-h-[34px] lg:w-auto ${
                      rowAction.tone === 'primary'
                        ? 'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--color-primary)] hover:border-[var(--color-primary)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <span>{rowAction.label}</span>
                    <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="px-6 py-8 text-center text-sm text-[var(--text-secondary)]">
          {gaps.length === 0
            ? `All published skill requirements for ${roleTitle} have verified or completed roadmap evidence.`
            : 'No skill gaps match the selected filter.'}
        </div>
      )}

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] px-5 py-3 text-xs text-[var(--text-secondary)] sm:px-6">
        <span>
          Based on skills employers look for in <strong className="font-medium text-[var(--text-primary)]">{roleTitle}</strong>
          <span className="mx-1.5 text-[var(--border-color)]" aria-hidden="true">·</span>
          <strong className="font-mono tabular-nums text-[var(--text-primary)]">{summary.evidencedCount}</strong> proven,{' '}
          <strong className="font-mono tabular-nums text-[var(--text-primary)]">{summary.totalGapCount}</strong> gap{summary.totalGapCount === 1 ? '' : 's'} open
        </span>
        <div className="flex flex-wrap items-center gap-4">
          <Link to="/resumes" className="font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
            Import resume
          </Link>
          <Link to="/profile" className="font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
            Update skills
          </Link>
          <Link to="/roadmap" className="font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)]">
            Build skill proof →
          </Link>
        </div>
      </div>
    </section>
  );
}
