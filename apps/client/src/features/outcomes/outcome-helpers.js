/**
 * Pure Career Outcomes Honesty & Funnel Helpers (DOM-free for `node --test`).
 */

export const OUTCOME_FUNNEL_STAGES = Object.freeze([
  'saved',
  'applied',
  'phone_screen',
  'technical',
  'offer',
  'rejected',
  'withdrawn',
]);

export const OUTCOME_STAGE_META = Object.freeze({
  saved: {
    label: 'Saved',
    badgeStatus: 'upcoming',
    badgeClass: 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-color)]',
    barClass: 'bg-[var(--text-muted)]',
  },
  interested: {
    label: 'Saved',
    badgeStatus: 'upcoming',
    badgeClass: 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-color)]',
    barClass: 'bg-[var(--text-muted)]',
  },
  applied: {
    label: 'Applied',
    badgeStatus: 'active',
    badgeClass: 'bg-[var(--info)]/10 text-[var(--info)] border-[var(--info)]/35',
    barClass: 'bg-[var(--info)]',
  },
  phone_screen: {
    label: 'Phone Screen',
    badgeStatus: 'pending',
    badgeClass: 'bg-[var(--warning)]/10 text-[var(--warning)] border-[var(--warning)]/35',
    barClass: 'bg-[var(--warning)]',
  },
  assessment: {
    label: 'Phone Screen',
    badgeStatus: 'pending',
    badgeClass: 'bg-[var(--warning)]/10 text-[var(--warning)] border-[var(--warning)]/35',
    barClass: 'bg-[var(--warning)]',
  },
  technical: {
    label: 'Technical',
    badgeStatus: 'active',
    badgeClass: 'bg-[var(--bg-active-nav)] text-[var(--color-primary)] border-[var(--color-soft-green)]',
    barClass: 'bg-[var(--color-primary)]',
  },
  interview: {
    label: 'Technical',
    badgeStatus: 'active',
    badgeClass: 'bg-[var(--bg-active-nav)] text-[var(--color-primary)] border-[var(--color-soft-green)]',
    barClass: 'bg-[var(--color-primary)]',
  },
  offer: {
    label: 'Offer',
    badgeStatus: 'verified',
    badgeClass: 'bg-[var(--success)]/10 text-[var(--success)] border-[var(--success)]/35',
    barClass: 'bg-[var(--success)]',
  },
  rejected: {
    label: 'Rejected',
    badgeStatus: 'needs_proof',
    badgeClass: 'bg-[var(--danger)]/10 text-[var(--danger)] border-[var(--danger)]/35',
    barClass: 'bg-[var(--danger)]',
  },
  withdrawn: {
    label: 'Withdrawn',
    badgeStatus: 'upcoming',
    badgeClass: 'bg-[var(--bg-elevated)] text-[var(--text-muted)] border-[var(--border-color)]',
    barClass: 'bg-[var(--text-muted)]',
  },
});

export const OUTCOME_SOURCE_CHANNELS = Object.freeze([
  'Direct',
  'Referral',
  'LinkedIn',
  'Recruiter Inbound',
  'Job Market',
]);

export const ACTIVE_INTERVIEW_PREP_STATUSES = new Set([
  'applied',
  'phone_screen',
  'assessment',
  'technical',
  'interview',
]);

export const CALLBACK_STATUSES = new Set([
  'phone_screen',
  'assessment',
  'technical',
  'interview',
  'offer',
]);

export const MIN_APPS_FOR_CORRELATION = 5;

export function normalizeStageKey(status) {
  switch (String(status || '').toLowerCase()) {
    case 'interested':
      return 'saved';
    case 'assessment':
      return 'phone_screen';
    case 'interview':
      return 'technical';
    default:
      return String(status || 'applied').toLowerCase();
  }
}

export function extractReadinessAtApply(item) {
  if (Number.isFinite(Number(item?.readinessAtApply)) && item.readinessAtApply !== null) {
    return Math.round(Number(item.readinessAtApply));
  }
  const snap = item?.readinessSnapshotAtLog || {};
  if (Number.isFinite(Number(snap.verifiedReadinessScore)) && snap.verifiedReadinessScore !== null) {
    return Math.round(Number(snap.verifiedReadinessScore));
  }
  if (Number.isFinite(Number(snap.skillReadinessScore)) && snap.skillReadinessScore !== null) {
    return Math.round(Number(snap.skillReadinessScore));
  }
  if (Number.isFinite(Number(snap.portfolioReadinessScore)) && snap.portfolioReadinessScore !== null) {
    return Math.round(Number(snap.portfolioReadinessScore));
  }
  return null;
}

/**
 * Honest Readiness Correlation metric:
 * - Strictly locked (`—`) whenever totalApplications < 5 (`X/5 apps to unlock`).
 * - At 5+ apps, computes the real average readinessAtApply across callback stages.
 */
export function computeReadinessCorrelationState(outcomes = [], calibration = null) {
  const list = Array.isArray(outcomes) ? outcomes : [];
  const totalCount = Math.max(list.length, Number(calibration?.totalApplications) || 0);

  if (totalCount < MIN_APPS_FOR_CORRELATION) {
    return {
      unlocked: false,
      displayValue: '—',
      sublabel: `${totalCount}/${MIN_APPS_FOR_CORRELATION} apps to unlock`,
      averageReadiness: null,
      callbackCount: 0,
    };
  }

  const callbacks = list.filter((item) => CALLBACK_STATUSES.has(item?.status));
  const scores = callbacks
    .map(extractReadinessAtApply)
    .filter((v) => v !== null && Number.isFinite(v));

  if (scores.length > 0) {
    const avg = Math.round(scores.reduce((acc, v) => acc + v, 0) / scores.length);
    return {
      unlocked: true,
      displayValue: `${avg}%`,
      sublabel: `Avg across ${scores.length} callback${scores.length === 1 ? '' : 's'}`,
      averageReadiness: avg,
      callbackCount: scores.length,
    };
  }

  if (
    calibration
    && Number.isFinite(Number(calibration.averageReadinessAdvancing))
    && calibration.averageReadinessAdvancing !== null
  ) {
    const avg = Math.round(Number(calibration.averageReadinessAdvancing));
    return {
      unlocked: true,
      displayValue: `${avg}%`,
      sublabel: 'Avg readiness on callbacks',
      averageReadiness: avg,
      callbackCount: Number(calibration.advancingCount) || 0,
    };
  }

  return {
    unlocked: true,
    displayValue: '—',
    sublabel: 'Awaiting first callback',
    averageReadiness: null,
    callbackCount: 0,
  };
}

/**
 * Returns true if an application in `applied` status is older than 7 days.
 */
export function isFollowUpDue(item, nowMs = Date.now()) {
  if (!item || item.status !== 'applied') return false;
  const rawDate = item.appliedAt || item.createdAt;
  if (!rawDate) return false;
  const parsedMs = new Date(rawDate).getTime();
  if (!Number.isFinite(parsedMs)) return false;
  const diffDays = (nowMs - parsedMs) / (1000 * 60 * 60 * 24);
  return diffDays > 7;
}

export function countApplicationsThisWeek(outcomes = [], nowMs = Date.now()) {
  const weekMs = 7 * 24 * 60 * 60 * 1000;
  return (Array.isArray(outcomes) ? outcomes : []).filter((item) => {
    const raw = item?.appliedAt || item?.createdAt;
    if (!raw) return false;
    const ms = new Date(raw).getTime();
    return Number.isFinite(ms) && nowMs - ms <= weekMs && nowMs - ms >= -86400000;
  }).length;
}

export function countActivePipelineStages(outcomes = []) {
  return (Array.isArray(outcomes) ? outcomes : []).filter((item) =>
    ACTIVE_INTERVIEW_PREP_STATUSES.has(item?.status),
  ).length;
}

export function buildEmptyOutcomesReadinessTip({ readinessScore, roleTitle, topGapName }) {
  const role = roleTitle || 'your target role';
  if (!Number.isFinite(Number(readinessScore)) || readinessScore === null) {
    return `Select a target role and run your first Skill Gap check so every application automatically snapshots your live readiness.`;
  }
  const score = Math.round(Number(readinessScore));
  if (score < 50) {
    return topGapName
      ? `Your current readiness for ${role} is ${score}%. Closing "${topGapName}" and verifying one GitHub proof before high-volume applying typically lifts response rates.`
      : `Your current readiness for ${role} is ${score}%. Pair selective applications with closing your top Skill Gaps to strengthen callback conversion.`;
  }
  if (score < 75) {
    return `You are at ${score}% readiness for ${role}. Log every application below — after 5 logged entries, Readiness Correlation unlocks to reveal your real callback sweet spot.`;
  }
  return `Strong ${score}% readiness signal for ${role}. Log each application with channel and resume version to track interview conversion against the 15%+ benchmark.`;
}

export function aggregateNormalizedFunnelCounts(funnelCounts = {}) {
  const totals = Object.fromEntries(OUTCOME_FUNNEL_STAGES.map((stage) => [stage, 0]));
  for (const [key, count] of Object.entries(funnelCounts || {})) {
    const normalized = normalizeStageKey(key);
    if (Object.prototype.hasOwnProperty.call(totals, normalized)) {
      totals[normalized] += Number(count) || 0;
    }
  }
  return totals;
}
