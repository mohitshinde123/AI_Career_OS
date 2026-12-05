import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildCoachGapPrompt,
  clampPercent,
  getReadinessBadgeMeta,
  getScoreColorVar,
  getScoreRingMetrics,
  getSectionStatusMeta,
} from './resume-analysis-helpers.js';

test('clampPercent and getScoreColorVar normalize scores across thresholds', () => {
  assert.equal(clampPercent(-10), 0);
  assert.equal(clampPercent(120), 100);
  assert.equal(clampPercent('74.6'), 75);
  assert.equal(getScoreColorVar(82), 'var(--success)');
  assert.equal(getScoreColorVar(60), 'var(--warning)');
  assert.equal(getScoreColorVar(35), 'var(--danger)');
});

test('getScoreRingMetrics computes SVG circumference and dashOffset', () => {
  const full = getScoreRingMetrics(100, 40);
  assert.equal(full.score, 100);
  assert.equal(Math.round(full.dashOffset), 0);

  const half = getScoreRingMetrics(50, 40);
  assert.equal(Math.round(half.dashOffset), Math.round(half.circumference / 2));
});

test('getReadinessBadgeMeta and getSectionStatusMeta map all states cleanly', () => {
  assert.equal(getReadinessBadgeMeta('Ready to Apply').label, 'Ready to Apply');
  assert.equal(getReadinessBadgeMeta('Strong with Minor Tweaks').label, 'Strong with Minor Tweaks');
  assert.equal(getReadinessBadgeMeta('Upskill First').label, 'Upskill First');

  assert.equal(getSectionStatusMeta('strong').label, 'Strong');
  assert.equal(getSectionStatusMeta('needs_work').label, 'Needs Work');
  assert.equal(getSectionStatusMeta('missing').label, 'Missing');
});

test('buildCoachGapPrompt creates contextual gap-closing prompt for Career Coach', () => {
  const prompt = buildCoachGapPrompt({
    jobTitle: 'Backend Engineer',
    companyName: 'Stripe',
    missingMustHave: ['Kubernetes', 'Kafka'],
    overallMatchScore: 68,
  });
  assert.match(prompt, /Backend Engineer at Stripe/);
  assert.match(prompt, /68% match/);
  assert.match(prompt, /Kubernetes, Kafka/);
});
