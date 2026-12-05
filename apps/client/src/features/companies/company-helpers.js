export const COMPANY_SIZE_OPTIONS = Object.freeze([
  'Startup (1-200)',
  'Mid-size (201-1,000)',
  'Growth (1,001-10,000)',
  'Enterprise (10,000+)',
]);

export const COMPANY_SORT_OPTIONS = Object.freeze([
  Object.freeze({ value: 'top_rated', label: 'Top Rated' }),
  Object.freeze({ value: 'best_match', label: 'Best Match for Me' }),
  Object.freeze({ value: 'most_roles', label: 'Most Open Roles' }),
  Object.freeze({ value: 'most_reviewed', label: 'Most Reviewed' }),
  Object.freeze({ value: 'name_asc', label: 'Name A–Z' }),
]);

export const COMPANY_DETAIL_TABS = Object.freeze([
  Object.freeze({ id: 'overview', label: 'Overview' }),
  Object.freeze({ id: 'roles', label: 'Open Roles' }),
  Object.freeze({ id: 'reviews', label: 'Culture & Reviews' }),
  Object.freeze({ id: 'salaries', label: 'Salary Insights' }),
  Object.freeze({ id: 'prep', label: 'Prep Plan' }),
]);

export const EXPERIENCE_BAND_OPTIONS = Object.freeze([
  Object.freeze({ value: '', label: 'All Experience Levels' }),
  Object.freeze({ value: '0-1', label: '0–1 yrs (Fresher)' }),
  Object.freeze({ value: '1-3', label: '1–3 yrs' }),
  Object.freeze({ value: '3-5', label: '3–5 yrs' }),
  Object.freeze({ value: '5+', label: '5+ yrs' }),
]);

export const CAREER_TRACK_OPTIONS = Object.freeze([
  Object.freeze({ value: 'fresher', label: 'Fresher / First Job' }),
  Object.freeze({ value: 'switcher', label: 'Experienced / Job Switch' }),
]);

export const PREP_DURATION_OPTIONS = Object.freeze([2, 4, 6]);

export const WORK_MODE_FILTER_OPTIONS = Object.freeze([
  'All',
  'Remote',
  'Hybrid',
  'On-site',
]);

const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

export function sanitizeHexAccent(color, fallback = '#547C35') {
  const value = String(color || '').trim();
  return HEX_COLOR_PATTERN.test(value) ? value : fallback;
}

export function formatReviewCount(count) {
  const safe = Math.max(0, Number(count) || 0);
  return safe.toLocaleString('en-US');
}

export function formatCompactNumber(count) {
  const safe = Math.max(0, Number(count) || 0);
  if (safe >= 1000) {
    const k = safe / 1000;
    return `${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return String(safe);
}

export function formatSalaryValue(amount, currency = 'INR') {
  const safe = Number(amount);
  if (!Number.isFinite(safe) || safe <= 0) return '—';

  const normalizedCurrency = String(currency || 'INR').toUpperCase();
  if (normalizedCurrency === 'INR') {
    if (safe >= 10000000) {
      const cr = safe / 10000000;
      return `₹${Number.isInteger(cr) ? cr : cr.toFixed(2).replace(/0$/, '')}Cr`;
    }
    if (safe >= 100000) {
      const lakhs = safe / 100000;
      return `₹${Number.isInteger(lakhs) ? lakhs : lakhs.toFixed(1)}L`;
    }
    return `₹${safe.toLocaleString('en-IN')}`;
  }

  if (normalizedCurrency === 'USD') {
    if (safe >= 1000000) {
      const millions = safe / 1000000;
      return `$${millions.toFixed(2).replace(/\.?0+$/, '')}M`;
    }
    if (safe >= 1000) {
      return `$${Math.round(safe / 1000)}k`;
    }
    return `$${safe.toLocaleString('en-US')}`;
  }

  return `${normalizedCurrency} ${safe.toLocaleString('en-US')}`;
}

export function formatSalaryRange(minSalary, maxSalary, currency = 'INR') {
  return `${formatSalaryValue(minSalary, currency)} – ${formatSalaryValue(maxSalary, currency)}`;
}

export function computeSalaryBarRange(row, globalMin = 0, globalMax = 1) {
  const minVal = Math.max(0, Number(row?.minSalary) || 0);
  const medianVal = Math.max(minVal, Number(row?.medianSalary) || minVal);
  const maxVal = Math.max(medianVal, Number(row?.maxSalary) || medianVal);

  const floor = Math.max(0, Number(globalMin) || 0);
  const ceiling = Math.max(floor + 1, Number(globalMax) || maxVal || 1);
  const span = ceiling - floor;

  const leftPct = Math.min(100, Math.max(0, ((minVal - floor) / span) * 100));
  const rightPct = Math.min(100, Math.max(leftPct + 4, ((maxVal - floor) / span) * 100));
  const medianPct = Math.min(rightPct, Math.max(leftPct, ((medianVal - floor) / span) * 100));

  return {
    leftPercent: Number(leftPct.toFixed(1)),
    widthPercent: Number(Math.max(4, rightPct - leftPct).toFixed(1)),
    medianPercent: Number(medianPct.toFixed(1)),
  };
}

export function getWorkModeBadgeClasses(workMode) {
  const normalized = String(workMode || '').trim().toLowerCase();
  if (normalized === 'remote') {
    return 'border-[var(--color-soft-green)]/50 bg-[var(--bg-active-nav)] text-[var(--success)]';
  }
  if (normalized === 'hybrid') {
    return 'border-[var(--info)]/35 bg-[var(--info)]/10 text-[var(--info)]';
  }
  return 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]';
}

export function filterOpenRolesByWorkMode(roles = [], workModeFilter = 'All') {
  if (!Array.isArray(roles)) return [];
  const normalizedFilter = String(workModeFilter || 'All').trim().toLowerCase();
  if (!normalizedFilter || normalizedFilter === 'all') {
    return roles;
  }
  return roles.filter(
    (role) => String(role?.workMode || '').trim().toLowerCase() === normalizedFilter,
  );
}

export function getCultureRatingEntries(cultureRatings = {}) {
  const entries = [
    { key: 'workLifeBalance', label: 'Work-Life Balance' },
    { key: 'compensation', label: 'Compensation & Benefits' },
    { key: 'careerGrowth', label: 'Career Growth' },
    { key: 'diversityInclusion', label: 'Diversity & Inclusion' },
    { key: 'management', label: 'Engineering & Management' },
  ];

  return entries.map((entry) => {
    const raw = Number(cultureRatings?.[entry.key]);
    const score = Number.isFinite(raw) ? Math.min(5, Math.max(0, raw)) : 0;
    return {
      ...entry,
      score,
      scoreLabel: score.toFixed(1),
      percent: Math.round((score / 5) * 100),
    };
  });
}

export function formatReviewDate(isoDate) {
  if (!isoDate) return 'Recently';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return 'Recently';
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function getExperienceBandLabel(band) {
  const found = EXPERIENCE_BAND_OPTIONS.find((opt) => opt.value === band && opt.value !== '');
  return found ? found.label : (band ? `${band} yrs` : 'All Levels');
}

export function getExperienceFitBadgeMeta(experienceFit) {
  const status = String(experienceFit?.status || '').toLowerCase();
  if (status === 'perfect') {
    return {
      label: experienceFit?.label || 'Perfect Experience Fit',
      badgeClass: 'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--success)]',
    };
  }
  if (status === 'stretch') {
    return {
      label: experienceFit?.label || 'Stretch Opportunity',
      badgeClass: 'border-[var(--warning)]/45 bg-[var(--warning)]/10 text-[var(--warning)]',
    };
  }
  if (status === 'overqualified') {
    return {
      label: experienceFit?.label || 'Overqualified / Junior Role',
      badgeClass: 'border-[var(--info)]/45 bg-[var(--info)]/10 text-[var(--info)]',
    };
  }
  return null;
}

export function computePrepProgress(plan) {
  const weeks = Array.isArray(plan?.weeklyPlan) ? plan.weeklyPlan : [];
  let totalTasks = 0;
  let completedTasks = 0;
  for (const week of weeks) {
    const tasks = Array.isArray(week?.tasks) ? week.tasks : [];
    totalTasks += tasks.length;
    completedTasks += tasks.filter((t) => Boolean(t?.completed)).length;
  }
  return {
    completedTasks,
    totalTasks,
    percent: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
  };
}

export function findMatchingCompanySlug(companyName, companies = []) {
  const query = String(companyName || '').trim().toLowerCase();
  if (!query || !Array.isArray(companies) || companies.length === 0) return '';
  const exact = companies.find(
    (c) => String(c?.slug || '').toLowerCase() === query || String(c?.name || '').toLowerCase() === query,
  );
  if (exact?.slug) return exact.slug;
  const partial = companies.find((c) => {
    const name = String(c?.name || '').toLowerCase();
    return name && (query.includes(name) || name.includes(query));
  });
  return partial?.slug || '';
}
