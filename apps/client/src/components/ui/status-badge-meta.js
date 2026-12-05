import { formatEnumLabel } from '../../utils/formatters.js';

/**
 * Unified semantic status badge registry (pure JS, Node --test compatible).
 * Uses TalentBridge Nature Theme CSS variables for consistent Light & Dark contrast.
 */
export const STATUS_BADGE_CONFIG = Object.freeze({
  verified: Object.freeze({
    label: 'Verified',
    classes:
      'border-[var(--color-soft-green)]/70 bg-[var(--bg-active-nav)] text-[var(--success)]',
    dotClasses: 'bg-[var(--success)]',
  }),
  active: Object.freeze({
    label: 'Active',
    classes:
      'border-[var(--color-soft-green)]/70 bg-[var(--bg-active-nav)] text-[var(--color-primary)]',
    dotClasses: 'bg-[var(--color-primary)]',
  }),
  completed: Object.freeze({
    label: 'Completed',
    classes:
      'border-[var(--color-soft-green)]/70 bg-[var(--bg-active-nav)] text-[var(--success)]',
    dotClasses: 'bg-[var(--success)]',
  }),
  upcoming: Object.freeze({
    label: 'Upcoming',
    classes:
      'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]',
    dotClasses: 'bg-[var(--text-muted)]',
  }),
  in_review: Object.freeze({
    label: 'In Review',
    classes:
      'border-[var(--color-accent)]/45 bg-[var(--color-secondary-soft)] text-[var(--color-secondary)]',
    dotClasses: 'bg-[var(--color-accent)]',
  }),
  draft: Object.freeze({
    label: 'Draft',
    classes:
      'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]',
    dotClasses: 'bg-[var(--text-muted)]',
  }),
  recruiter_ready: Object.freeze({
    label: 'Recruiter-Ready',
    classes:
      'border-[var(--color-soft-green)]/75 bg-[var(--bg-active-nav)] text-[var(--color-primary)]',
    dotClasses: 'bg-[var(--color-primary)]',
  }),
  public: Object.freeze({
    label: 'Public',
    classes:
      'border-[var(--color-soft-green)]/70 bg-[var(--bg-active-nav)] text-[var(--color-primary)]',
    dotClasses: 'bg-[var(--color-primary)]',
  }),
});

const STATUS_ALIASES = Object.freeze({
  verified: 'verified',
  passed: 'verified',
  approved: 'verified',
  active: 'active',
  in_progress: 'active',
  open: 'active',
  live: 'active',
  completed: 'completed',
  complete: 'completed',
  done: 'completed',
  upcoming: 'upcoming',
  locked: 'upcoming',
  scheduled: 'upcoming',
  not_started: 'upcoming',
  in_review: 'in_review',
  pending: 'in_review',
  pending_review: 'in_review',
  under_review: 'in_review',
  submitted: 'in_review',
  draft: 'draft',
  private: 'draft',
  private_draft: 'draft',
  archived: 'draft',
  recruiter_ready: 'recruiter_ready',
  ready_to_share: 'recruiter_ready',
  public: 'public',
  public_live: 'public',
  published: 'public',
});

export function resolveStatusBadgeMeta(status, labelOverride) {
  const normalizedKey = String(status || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

  const canonicalKey = STATUS_ALIASES[normalizedKey];
  if (canonicalKey && STATUS_BADGE_CONFIG[canonicalKey]) {
    const config = STATUS_BADGE_CONFIG[canonicalKey];
    return {
      key: canonicalKey,
      label: labelOverride ? formatEnumLabel(labelOverride, config.label) : config.label,
      classes: config.classes,
      dotClasses: config.dotClasses,
    };
  }

  return {
    key: 'upcoming',
    label: formatEnumLabel(labelOverride || status, 'Upcoming'),
    classes: STATUS_BADGE_CONFIG.upcoming.classes,
    dotClasses: STATUS_BADGE_CONFIG.upcoming.dotClasses,
  };
}
