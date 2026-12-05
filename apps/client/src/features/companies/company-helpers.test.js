import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAREER_TRACK_OPTIONS,
  COMPANY_DETAIL_TABS,
  COMPANY_SIZE_OPTIONS,
  COMPANY_SORT_OPTIONS,
  EXPERIENCE_BAND_OPTIONS,
  PREP_DURATION_OPTIONS,
  computePrepProgress,
  computeSalaryBarRange,
  filterOpenRolesByWorkMode,
  findMatchingCompanySlug,
  formatCompactNumber,
  formatReviewCount,
  formatSalaryRange,
  formatSalaryValue,
  getCultureRatingEntries,
  getExperienceBandLabel,
  getExperienceFitBadgeMeta,
  getWorkModeBadgeClasses,
  sanitizeHexAccent,
} from './company-helpers.js';

test('company helper constants expose valid tabs, sizes, sorts, and experience/prep options', () => {
  assert.equal(COMPANY_SIZE_OPTIONS.length, 4);
  assert.deepEqual(
    COMPANY_DETAIL_TABS.map((t) => t.id),
    ['overview', 'roles', 'reviews', 'salaries', 'prep'],
  );
  assert.deepEqual(
    COMPANY_SORT_OPTIONS.map((s) => s.value),
    ['top_rated', 'best_match', 'most_roles', 'most_reviewed', 'name_asc'],
  );
  assert.deepEqual(
    EXPERIENCE_BAND_OPTIONS.map((o) => o.value),
    ['', '0-1', '1-3', '3-5', '5+'],
  );
  assert.deepEqual(
    CAREER_TRACK_OPTIONS.map((o) => o.value),
    ['fresher', 'switcher'],
  );
  assert.deepEqual(PREP_DURATION_OPTIONS, [2, 4, 6]);
});

test('salary formatters handle INR and USD ranges cleanly', () => {
  assert.equal(formatSalaryValue(2400000, 'INR'), '₹24L');
  assert.equal(formatSalaryValue(3150000, 'INR'), '₹31.5L');
  assert.equal(formatSalaryValue(12500000, 'INR'), '₹1.25Cr');
  assert.equal(formatSalaryValue(185000, 'USD'), '$185k');
  assert.equal(formatSalaryRange(2400000, 3800000, 'INR'), '₹24L – ₹38L');
});

test('computeSalaryBarRange produces clamped percentages inside 0-100 bounds', () => {
  const range = computeSalaryBarRange(
    { minSalary: 2000000, medianSalary: 3000000, maxSalary: 4000000 },
    1000000,
    5000000,
  );
  assert.equal(range.leftPercent, 25);
  assert.equal(range.widthPercent, 50);
  assert.equal(range.medianPercent, 50);
});

test('filterOpenRolesByWorkMode filters case-insensitively and preserves all on All', () => {
  const roles = [
    { id: '1', workMode: 'Remote' },
    { id: '2', workMode: 'Hybrid' },
    { id: '3', workMode: 'On-site' },
  ];
  assert.equal(filterOpenRolesByWorkMode(roles, 'All').length, 3);
  assert.deepEqual(filterOpenRolesByWorkMode(roles, 'Remote').map((r) => r.id), ['1']);
  assert.deepEqual(filterOpenRolesByWorkMode(roles, 'hybrid').map((r) => r.id), ['2']);
  assert.deepEqual(filterOpenRolesByWorkMode(roles, 'On-site').map((r) => r.id), ['3']);
});

test('getCultureRatingEntries maps all 5 culture dimensions with 0-100 percentages', () => {
  const entries = getCultureRatingEntries({
    workLifeBalance: 4.5,
    compensation: 4.8,
    careerGrowth: 4.2,
    diversityInclusion: 4.6,
    management: 4.0,
  });
  assert.equal(entries.length, 5);
  assert.equal(entries[0].scoreLabel, '4.5');
  assert.equal(entries[0].percent, 90);
});

test('formatting helpers and color sanitizer protect against malformed values', () => {
  assert.equal(formatReviewCount(21400), '21,400');
  assert.equal(formatCompactNumber(42800), '42.8k');
  assert.equal(formatCompactNumber(850), '850');
  assert.equal(sanitizeHexAccent('#3979C6'), '#3979C6');
  assert.equal(sanitizeHexAccent('javascript:alert(1)'), '#547C35');
  assert.match(getWorkModeBadgeClasses('Remote'), /text-\[var\(--success\)\]/);
});

test('experience band label, fit badge, prep progress, and company slug helpers work accurately', () => {
  assert.equal(getExperienceBandLabel('0-1'), '0–1 yrs (Fresher)');
  assert.equal(getExperienceBandLabel('3-5'), '3–5 yrs');
  assert.equal(getExperienceBandLabel(''), 'All Levels');

  const perfect = getExperienceFitBadgeMeta({ status: 'perfect' });
  assert.equal(perfect.label, 'Perfect Experience Fit');
  assert.match(perfect.badgeClass, /text-\[var\(--success\)\]/);

  const stretch = getExperienceFitBadgeMeta({ status: 'stretch' });
  assert.equal(stretch.label, 'Stretch Opportunity');
  assert.match(stretch.badgeClass, /text-\[var\(--warning\)\]/);

  const over = getExperienceFitBadgeMeta({ status: 'overqualified' });
  assert.equal(over.label, 'Overqualified / Junior Role');
  assert.equal(getExperienceFitBadgeMeta(null), null);

  const progress = computePrepProgress({
    weeklyPlan: [
      { tasks: [{ id: '1', completed: true }, { id: '2', completed: false }] },
      { tasks: [{ id: '3', completed: true }, { id: '4', completed: true }] },
    ],
  });
  assert.deepEqual(progress, { completedTasks: 3, totalTasks: 4, percent: 75 });
  assert.deepEqual(computePrepProgress(null), { completedTasks: 0, totalTasks: 0, percent: 0 });

  const sampleCompanies = [
    { slug: 'google', name: 'Google' },
    { slug: 'razorpay', name: 'Razorpay' },
  ];
  assert.equal(findMatchingCompanySlug('Google', sampleCompanies), 'google');
  assert.equal(findMatchingCompanySlug('Razorpay India Pvt Ltd', sampleCompanies), 'razorpay');
  assert.equal(findMatchingCompanySlug('Unknown Corp', sampleCompanies), '');
});
