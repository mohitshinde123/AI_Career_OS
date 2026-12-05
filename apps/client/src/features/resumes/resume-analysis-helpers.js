/**
 * Pure presentation helpers for Resume Analysis and AI Job Matcher UI.
 * DOM-free ES module compatible with `node --test`.
 */

export function clampPercent(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.min(100, Math.round(numeric)));
}

export function getScoreColorVar(score) {
  const val = clampPercent(score);
  if (val >= 75) return 'var(--success)';
  if (val >= 50) return 'var(--warning)';
  return 'var(--danger)';
}

export function getScoreRingMetrics(score, radius = 42) {
  const normalized = clampPercent(score);
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (normalized / 100) * circumference;
  return {
    score: normalized,
    radius,
    circumference,
    dashOffset,
    strokeColor: getScoreColorVar(normalized),
  };
}

export function getReadinessBadgeMeta(readinessLevel = '') {
  if (readinessLevel === 'Ready to Apply') {
    return {
      label: 'Ready to Apply',
      badgeClass: 'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--success)]',
      dotColor: 'var(--success)',
    };
  }
  if (readinessLevel === 'Strong with Minor Tweaks') {
    return {
      label: 'Strong with Minor Tweaks',
      badgeClass: 'border-[var(--warning)]/40 bg-[var(--color-secondary-soft)] text-[var(--warning)]',
      dotColor: 'var(--warning)',
    };
  }
  return {
    label: 'Upskill First',
    badgeClass: 'border-[var(--danger)]/40 bg-[var(--bg-elevated)] text-[var(--danger)]',
    dotColor: 'var(--danger)',
  };
}

export function getSectionStatusMeta(status = '') {
  if (status === 'strong') {
    return {
      label: 'Strong',
      badgeClass: 'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--success)]',
    };
  }
  if (status === 'needs_work') {
    return {
      label: 'Needs Work',
      badgeClass: 'border-[var(--warning)]/45 bg-[var(--color-secondary-soft)] text-[var(--warning)]',
    };
  }
  return {
    label: 'Missing',
    badgeClass: 'border-[var(--danger)]/45 bg-[var(--bg-elevated)] text-[var(--danger)]',
  };
}

export function buildCoachGapPrompt({
  jobTitle = '',
  companyName = '',
  missingMustHave = [],
  overallMatchScore = null,
} = {}) {
  const roleLabel = [jobTitle, companyName].filter(Boolean).join(' at ') || 'my target role';
  const gaps = Array.isArray(missingMustHave) ? missingMustHave.filter(Boolean).slice(0, 5) : [];
  const scoreNote = overallMatchScore !== null && overallMatchScore !== undefined
    ? ` (currently ${clampPercent(overallMatchScore)}% match)`
    : '';
  if (gaps.length > 0) {
    return `I am targeting ${roleLabel}${scoreNote}. My resume is missing these must-have skills: ${gaps.join(', ')}. Give me a focused 7-day plan and 2 resume bullet ideas to close these gaps.`;
  }
  return `I am targeting ${roleLabel}${scoreNote}. How can I tailor my resume and project bullets to maximize interview conversion?`;
}
