/**
 * Phase 11 Growth Layer — Pure DOM-free Client Helpers.
 *
 * Kept strictly decoupled from `window`/`document` so `node --test` can execute
 * `growth-helpers.test.js` directly in Node.js without a browser shim.
 */

export const PUBLIC_HANDLE_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])?$/;

export const RESERVED_HANDLES = new Set([
  'admin',
  'api',
  'assessments',
  'auth',
  'career-selection',
  'coach',
  'dashboard',
  'evidence',
  'health',
  'help',
  'industries',
  'interviews',
  'login',
  'logout',
  'onboarding',
  'outcomes',
  'privacy',
  'profile',
  'profiles',
  'public',
  'resumes',
  'roadmap',
  'roles',
  'settings',
  'sign-in',
  'sign-up',
  'support',
  'talentbridge',
  'terms',
  'user',
  'users',
]);

export function sanitizePublicHandleInput(rawValue) {
  return String(rawValue || '')
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 30);
}

export function validatePublicHandle(rawValue) {
  const handle = String(rawValue || '').trim().toLowerCase().replace(/^@+/, '');
  if (!handle) {
    return { valid: true, handle: '', error: '' };
  }
  if (handle.length < 3 || handle.length > 30) {
    return { valid: false, handle, error: 'Handle must be between 3 and 30 characters.' };
  }
  if (!PUBLIC_HANDLE_PATTERN.test(handle)) {
    return {
      valid: false,
      handle,
      error: 'Use lowercase letters, numbers, and hyphens only (start and end with a letter or number).',
    };
  }
  if (RESERVED_HANDLES.has(handle)) {
    return { valid: false, handle, error: 'That handle is reserved. Please pick another slug.' };
  }
  return { valid: true, handle, error: '' };
}

export function buildPublicProfilePath(handle) {
  const cleaned = String(handle || '').trim().toLowerCase().replace(/^@+/, '');
  return cleaned ? `/u/${encodeURIComponent(cleaned)}` : '';
}

export const COACH_MEMORY_CATEGORY_OPTIONS = Object.freeze([
  { value: 'goal', label: 'Career Goal' },
  { value: 'constraint', label: 'Schedule / Constraint' },
  { value: 'preference', label: 'Preference' },
  { value: 'strength', label: 'Strength' },
  { value: 'learning_style', label: 'Learning Style' },
  { value: 'milestone', label: 'Milestone' },
  { value: 'note', label: 'General Note' },
]);

export const COACH_MEMORY_CATEGORY_LABELS = Object.freeze(
  Object.fromEntries(COACH_MEMORY_CATEGORY_OPTIONS.map((opt) => [opt.value, opt.label])),
);

export const GROUNDED_SOURCE_LABELS = Object.freeze({
  career_goal: 'Active Role Goal',
  skill_gaps: 'Skill Gaps',
  portfolio_readiness: 'Portfolio Readiness',
  next_best_action: 'Next Best Action',
  interview_readiness: 'Interview Rubric',
  application_outcomes: 'Outcome Funnel',
  coach_memory: 'Active Memory',
  career_profile: 'Profile Context',
});

export const OUTCOME_STATUS_ORDER = Object.freeze([
  'interested',
  'applied',
  'assessment',
  'interview',
  'offer',
  'rejected',
  'withdrawn',
]);

export const OUTCOME_STATUS_META = Object.freeze({
  interested: {
    label: 'Interested',
    badgeClass: 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-color)]',
    barClass: 'bg-[var(--text-muted)]',
  },
  applied: {
    label: 'Applied',
    badgeClass: 'bg-[var(--info)]/10 text-[var(--info)] border-[var(--info)]/35',
    barClass: 'bg-[var(--info)]',
  },
  assessment: {
    label: 'Assessment',
    badgeClass: 'bg-[var(--warning)]/10 text-[var(--warning)] border-[var(--warning)]/35',
    barClass: 'bg-[var(--warning)]',
  },
  interview: {
    label: 'Interview',
    badgeClass: 'bg-[var(--bg-active-nav)] text-[var(--color-primary)] border-[var(--color-soft-green)]',
    barClass: 'bg-[var(--color-primary)]',
  },
  offer: {
    label: 'Offer',
    badgeClass: 'bg-[var(--success)]/10 text-[var(--success)] border-[var(--success)]/35',
    barClass: 'bg-[var(--success)]',
  },
  rejected: {
    label: 'Rejected',
    badgeClass: 'bg-[var(--danger)]/10 text-[var(--danger)] border-[var(--danger)]/35',
    barClass: 'bg-[var(--danger)]',
  },
  withdrawn: {
    label: 'Withdrawn',
    badgeClass: 'bg-[var(--bg-elevated)] text-[var(--text-muted)] border-[var(--border-color)]',
    barClass: 'bg-[var(--text-muted)]',
  },
});

export const VERIFICATION_TIER_PUBLIC_META = Object.freeze({
  externally_validated: {
    label: 'Tier 4 · Externally Validated',
    shortLabel: 'Tier 4 Validated',
    badgeClass: 'bg-[var(--success)]/10 text-[var(--success)] border-[var(--success)]/35',
  },
  system_verified: {
    label: 'Tier 3 · System Verified',
    shortLabel: 'Tier 3 Verified',
    badgeClass: 'bg-[var(--bg-active-nav)] text-[var(--color-primary)] border-[var(--color-soft-green)]',
  },
});

export function formatShortDate(value) {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(parsed);
}

export function formatScorePercent(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return '—';
  }
  return `${Math.round(Number(value))}%`;
}

export function formatInterviewBand(band) {
  switch (band) {
    case 'interview_ready':
      return 'Interview Ready';
    case 'strong_foundation':
      return 'Strong Foundation';
    case 'developing':
      return 'Developing';
    case 'early_practice':
      return 'Early Practice';
    default:
      return 'In Progress';
  }
}
