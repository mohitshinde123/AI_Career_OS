/**
 * Pure JavaScript Proof Dossier helpers (DOM-free for node:test unit verification).
 * Mirrors server-side link safety checks so client anchors never render unsafe schemes or private hosts.
 */

export { isSafeExternalUrl } from '../../lib/url-safety.js';

export const DEFAULT_DEFENSE_PROMPTS = Object.freeze([
  {
    questionId: 'architecture-tradeoff',
    category: 'Architecture',
    question: 'What was the hardest architectural trade-off in your flagship repository, and what would break first at 10x traffic?',
    answer: '',
  },
  {
    questionId: 'production-debugging',
    category: 'Reliability',
    question: 'Walk through a real bug, security flaw, or performance bottleneck you diagnosed from evidence and fixed permanently.',
    answer: '',
  },
  {
    questionId: 'ownership-verification',
    category: 'Ownership',
    question: 'Which core module did you design and ship end-to-end without boilerplate, and how do your tests prove it works?',
    answer: '',
  },
]);

export function sanitizeHandleInput(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export function formatCtcLpa(value) {
  if (value === null || value === undefined || value === '' || !Number.isFinite(Number(value))) {
    return 'Not specified';
  }
  const num = Number(value);
  return `${Number.isInteger(num) ? num : num.toFixed(1)} LPA`;
}

export function formatNoticeDays(days) {
  if (days === null || days === undefined || days === '' || !Number.isFinite(Number(days))) {
    return 'Not specified';
  }
  const n = Math.max(0, Math.round(Number(days)));
  if (n === 0) return 'Immediate';
  return `${n} days`;
}

export function formatFitMeta(fit) {
  const status = fit?.status || 'unspecified';
  const label = fit?.label || 'Not specified';

  switch (status) {
    case 'aligned':
      return {
        status,
        label,
        shortTag: 'Aligned',
        textClass: 'text-[var(--success)]',
        dotClass: 'bg-[var(--success)]',
      };
    case 'stretch':
      return {
        status,
        label,
        shortTag: 'Stretch',
        textClass: 'text-[var(--warning)]',
        dotClass: 'bg-[var(--warning)]',
      };
    case 'negotiable':
      return {
        status,
        label,
        shortTag: 'Negotiable',
        textClass: 'text-[var(--warning)]',
        dotClass: 'bg-[var(--warning)]',
      };
    case 'above_budget':
      return {
        status,
        label,
        shortTag: 'Above budget',
        textClass: 'text-[var(--danger)]',
        dotClass: 'bg-[var(--danger)]',
      };
    default:
      return {
        status: 'unspecified',
        label,
        shortTag: 'Unspecified',
        textClass: 'text-[var(--text-secondary)]',
        dotClass: 'bg-[var(--text-muted)]',
      };
  }
}

export function formatShortDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export const APPLICATION_STATUS_LABELS = Object.freeze({
  submitted: 'Submitted',
  reviewing: 'In Review',
  shortlisted: 'Shortlisted',
  interviewing: 'Interviewing',
  offer: 'Offer',
  rejected: 'Not Selected',
  withdrawn: 'Withdrawn',
});
