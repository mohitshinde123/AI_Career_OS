import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateNormalizedFunnelCounts,
  buildEmptyOutcomesReadinessTip,
  computeReadinessCorrelationState,
  countActivePipelineStages,
  countApplicationsThisWeek,
  isFollowUpDue,
  normalizeStageKey,
} from './outcome-helpers.js';

test('computeReadinessCorrelationState stays locked below 5 applications and shows X/5 apps to unlock', () => {
  const zero = computeReadinessCorrelationState([], { totalApplications: 0, averageReadinessAdvancing: 22 });
  assert.equal(zero.unlocked, false);
  assert.equal(zero.displayValue, '—');
  assert.equal(zero.sublabel, '0/5 apps to unlock');

  const three = computeReadinessCorrelationState(
    [
      { status: 'applied', readinessAtApply: 22 },
      { status: 'phone_screen', readinessAtApply: 54 },
      { status: 'rejected', readinessAtApply: 30 },
    ],
    { totalApplications: 3 },
  );
  assert.equal(three.unlocked, false);
  assert.equal(three.displayValue, '—');
  assert.equal(three.sublabel, '3/5 apps to unlock');
});

test('computeReadinessCorrelationState computes true average readiness on callbacks once 5+ apps are logged', () => {
  const apps = [
    { status: 'applied', readinessAtApply: 30 },
    { status: 'rejected', readinessAtApply: 40 },
    { status: 'phone_screen', readinessAtApply: 68 },
    { status: 'technical', readinessAtApply: 74 },
    { status: 'offer', readinessAtApply: 86 },
  ];
  const result = computeReadinessCorrelationState(apps, { totalApplications: 5 });
  assert.equal(result.unlocked, true);
  assert.equal(result.displayValue, '76%'); // (68+74+86)/3 = 76
  assert.equal(result.callbackCount, 3);
});

test('isFollowUpDue flags Applied entries older than 7 days and ignores recent or non-Applied entries', () => {
  const now = new Date('2026-12-15T12:00:00Z').getTime();
  assert.equal(isFollowUpDue({ status: 'applied', appliedAt: '2026-12-05T12:00:00Z' }, now), true);
  assert.equal(isFollowUpDue({ status: 'applied', appliedAt: '2026-12-12T12:00:00Z' }, now), false);
  assert.equal(isFollowUpDue({ status: 'technical', appliedAt: '2026-11-01T12:00:00Z' }, now), false);
});

test('funnel normalization and KPI helpers count weekly apps, active stages, and legacy aliases cleanly', () => {
  assert.equal(normalizeStageKey('interested'), 'saved');
  assert.equal(normalizeStageKey('assessment'), 'phone_screen');
  assert.equal(normalizeStageKey('interview'), 'technical');

  const counts = aggregateNormalizedFunnelCounts({
    interested: 1,
    saved: 2,
    applied: 4,
    assessment: 1,
    phone_screen: 2,
    interview: 1,
    technical: 1,
    offer: 1,
  });
  assert.equal(counts.saved, 3);
  assert.equal(counts.phone_screen, 3);
  assert.equal(counts.technical, 2);
  assert.equal(counts.offer, 1);

  const now = new Date('2026-12-15T12:00:00Z').getTime();
  assert.equal(
    countApplicationsThisWeek([
      { appliedAt: '2026-12-14T10:00:00Z' },
      { appliedAt: '2026-11-20T10:00:00Z' },
    ], now),
    1,
  );
  assert.equal(
    countActivePipelineStages([
      { status: 'saved' },
      { status: 'applied' },
      { status: 'technical' },
      { status: 'rejected' },
    ]),
    2,
  );

  const tip = buildEmptyOutcomesReadinessTip({
    readinessScore: 22,
    roleTitle: 'Full-Stack Developer',
    topGapName: 'TypeScript',
  });
  assert.ok(tip.includes('22%'));
  assert.ok(tip.includes('TypeScript'));
});
