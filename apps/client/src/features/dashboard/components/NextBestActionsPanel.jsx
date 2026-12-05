import { useState } from 'react';
import { Link } from 'react-router-dom';

const PRIORITY_RULE_STYLES = {
  blocked_progress: {
    dotClass: 'bg-[var(--danger)]',
    textClass: 'text-[var(--danger)]',
  },
  critical_skill_gap: {
    dotClass: 'bg-[var(--warning)]',
    textClass: 'text-[var(--warning)]',
  },
  readiness_improvement: {
    dotClass: 'bg-[var(--color-primary)]',
    textClass: 'text-[var(--color-primary)]',
  },
  milestone_completion: {
    dotClass: 'bg-[var(--success)]',
    textClass: 'text-[var(--success)]',
  },
  setup_required: {
    dotClass: 'bg-[var(--color-primary)]',
    textClass: 'text-[var(--color-primary)]',
  },
  role_complete: {
    dotClass: 'bg-[var(--success)]',
    textClass: 'text-[var(--success)]',
  },
  evidence_verification: {
    dotClass: 'bg-[var(--color-primary)]',
    textClass: 'text-[var(--color-primary)]',
  },
  assessment_validation: {
    dotClass: 'bg-[var(--color-accent)]',
    textClass: 'text-[var(--color-accent)]',
  },
};

const WORK_KIND_LABELS = {
  skill: 'Skill',
  project: 'Project',
  milestone: 'Milestone',
  evidence: 'Evidence',
  assessment: 'Assessment',
  setup: 'Setup',
  complete: 'Complete',
};

export default function NextBestActionsPanel({
  nextBestAction = null,
  onDismiss = null,
}) {
  const [dismissing, setDismissing] = useState(false);
  const [dismissError, setDismissError] = useState('');

  const rec = nextBestAction?.recommendation || null;
  const recommendationStatus = nextBestAction?.recommendationStatus || 'active';

  if (!rec) {
    return (
      <section
        className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-6 py-6"
        aria-labelledby="next-best-action-heading"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 id="next-best-action-heading" className="text-base font-bold text-[var(--text-primary)]">
              Next Best Action
            </h2>
            <p className="mt-1 mb-0 text-sm text-[var(--text-secondary)]">
              Select a target role and initialize your roadmap to activate your deterministic guidance engine.
            </p>
          </div>
          <Link
            to="/career-selection"
            className="inline-flex h-9 items-center justify-center rounded-lg bg-[var(--color-primary)] px-4 text-sm font-medium text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] whitespace-nowrap shrink-0"
          >
            Choose target role →
          </Link>
        </div>
      </section>
    );
  }

  const ruleStyle = PRIORITY_RULE_STYLES[rec.priorityRule] || PRIORITY_RULE_STYLES.readiness_improvement;
  const workKindLabel = WORK_KIND_LABELS[rec.workKind] || 'Activity';
  const canDismiss = Boolean(
    onDismiss
    && ['roadmap_node', 'fast_track_proof', 'evidence_upgrade', 'assessment_check'].includes(rec.actionType)
    && recommendationStatus === 'active',
  );

  async function handleDismiss() {
    if (!canDismiss || dismissing) return;
    setDismissing(true);
    setDismissError('');
    try {
      await onDismiss(rec.actionId);
    } catch (err) {
      setDismissError(err?.message || 'Unable to dismiss this recommendation right now.');
    } finally {
      setDismissing(false);
    }
  }

  return (
    <section
      className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]"
      aria-labelledby="next-best-action-heading"
    >
      {/* Top Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] px-6 py-3.5">
        <div className="flex items-center gap-2.5">
          <h2 id="next-best-action-heading" className="text-xs font-semibold text-[var(--text-secondary)]">
            Next Best Action
          </h2>
          <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
            <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${ruleStyle.dotClass}`} aria-hidden="true" />
            <span className={ruleStyle.textClass}>{rec.priorityRuleLabel}</span>
          </span>
          <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
          <span className="text-xs font-medium text-[var(--text-secondary)]">{workKindLabel}</span>
        </div>

        <span className="text-xs text-[var(--text-secondary)]">
          {recommendationStatus === 'dismissed'
            ? 'All eligible actions dismissed — showing top priority'
            : rec.nodeState === 'in_progress'
              ? 'In progress'
              : 'Single primary focus'}
        </span>
      </div>

      {/* Primary Action & Reason Body */}
      <div className="flex flex-col gap-5 px-6 py-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-1.5">
          <h3 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
            {rec.action}
          </h3>
          <p className="mb-0 max-w-2xl text-sm text-[var(--text-secondary)]">
            <span className="font-medium text-[var(--text-primary)]">Reason:</span> {rec.reason}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {canDismiss ? (
            <button
              type="button"
              onClick={handleDismiss}
              disabled={dismissing}
              className="inline-flex h-10 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-60 whitespace-nowrap"
            >
              {dismissing ? 'Updating…' : 'Dismiss'}
            </button>
          ) : null}

          <Link
            to={rec.cta?.to || '/roadmap'}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 text-sm font-medium text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] whitespace-nowrap"
          >
            <span>{rec.cta?.label || 'Open in Roadmap'}</span>
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>

      {dismissError ? (
        <div
          className="border-t border-[var(--danger)]/30 bg-[var(--danger)]/10 px-6 py-2.5 text-xs text-[var(--danger)]"
          role="alert"
        >
          {dismissError}
        </div>
      ) : null}

      {/* Mandatory 3-Column Metric Strip: Readiness Impact | Estimated Effort | Dependency */}
      <div className="grid grid-cols-1 divide-y divide-[var(--border-color)] border-t border-[var(--border-color)] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="px-6 py-3.5">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Readiness impact</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-base font-semibold tabular-nums text-[var(--success)]">
              {rec.readinessImpact?.label || '+0%'}
            </span>
            {rec.readinessImpact?.percentagePoints > 0 ? (
              <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                {rec.readinessImpact.currentReadiness}% → {rec.readinessImpact.projectedReadiness}%
              </span>
            ) : null}
          </div>
        </div>

        <div className="px-6 py-3.5">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Estimated effort</div>
          <div className="mt-1 font-mono text-base font-semibold tabular-nums text-[var(--text-primary)]">
            {rec.estimatedEffort?.label || 'Estimate pending'}
          </div>
        </div>

        <div className="px-6 py-3.5">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Dependency</div>
          <div className="mt-1 truncate text-sm font-semibold text-[var(--text-primary)]" title={rec.dependency?.summary || ''}>
            {rec.dependency?.summary || 'All prerequisites satisfied'}
          </div>
        </div>
      </div>

      {/* Why This Matters */}
      <div className="border-t border-[var(--border-color)] bg-[var(--bg-elevated)] px-6 py-3.5">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-2">
          <span className="text-xs font-semibold text-[var(--text-secondary)] whitespace-nowrap shrink-0">
            Why this matters
          </span>
          <p className="mb-0 text-xs leading-relaxed text-[var(--text-primary)]">
            {rec.whyThisMatters}
          </p>
        </div>
      </div>
    </section>
  );
}
