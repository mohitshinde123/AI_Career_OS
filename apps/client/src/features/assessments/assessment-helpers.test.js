import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRecommendedRoleDiagnostics,
  computeDomainBreakdown,
  countPromptWords,
  formatAssessmentDomainLabel,
  formatCooldownRemaining,
  formatElapsedClock,
  getAssessmentScoreBand,
  getAttemptStatusMeta,
  getAttemptTypeLabel,
  makeAssessmentIdempotencyKey,
  tokenizeCodeLine,
} from './assessment-helpers.js';

test('countPromptWords counts substantive tokens accurately', () => {
  assert.equal(countPromptWords(''), 0);
  assert.equal(countPromptWords('a I'), 0);
  assert.equal(countPromptWords('React form posts JSON to Express API route'), 8);
});

test('formatCooldownRemaining formats countdown cleanly from seconds or ISO date', () => {
  assert.equal(formatCooldownRemaining(0), '');
  assert.equal(formatCooldownRemaining(45), '45s');
  assert.equal(formatCooldownRemaining(120), '2m');
  assert.equal(formatCooldownRemaining(185), '3m 05s');

  const now = new Date('2026-12-01T12:00:00Z').getTime();
  assert.equal(formatCooldownRemaining('2026-12-01T12:14:30Z', now), '14m 30s');
  assert.equal(formatCooldownRemaining('2026-12-01T11:59:00Z', now), '');
});

test('getAttemptStatusMeta and getAttemptTypeLabel return clear formative labels', () => {
  assert.equal(getAttemptStatusMeta('in_progress', null).label, 'In Progress');
  assert.equal(getAttemptStatusMeta('graded', true).label, 'Assessment Verified');
  assert.equal(getAttemptStatusMeta('graded', false).label, 'Needs Review');
  assert.equal(getAttemptTypeLabel('project_explanation'), 'Project-Explanation Check');
  assert.equal(getAttemptTypeLabel('skill_self_check'), 'Skill Self-Check');
});

test('makeAssessmentIdempotencyKey generates unique prefixed keys', () => {
  const k1 = makeAssessmentIdempotencyKey('att');
  const k2 = makeAssessmentIdempotencyKey('att');
  assert.ok(k1.startsWith('att:'));
  assert.notEqual(k1, k2);
});

test('formatAssessmentDomainLabel eliminates raw slugs like full-stack and produces specific Title Case labels', () => {
  assert.equal(formatAssessmentDomainLabel('full-stack'), 'System Design');
  assert.equal(formatAssessmentDomainLabel({ conceptTag: 'sql_indexes', prompt: 'PostgreSQL index' }), 'PostgreSQL');
  assert.equal(formatAssessmentDomainLabel({ conceptTag: 'react_hooks', conceptLabel: 'useEffect cleanup' }), 'React');
  assert.equal(formatAssessmentDomainLabel({ conceptTag: 'incident_triage', prompt: 'Rollback timeout' }), 'Incident Response');
});

test('getAssessmentScoreBand maps <50 rose, 50-74 amber, and 75+ emerald bands accurately', () => {
  const low = getAssessmentScoreBand(40);
  assert.equal(low.tone, 'rose');
  assert.equal(low.label, 'Priority Gaps Found');

  const mid = getAssessmentScoreBand(50);
  assert.equal(mid.tone, 'amber');
  assert.equal(mid.label, 'Needs Reinforcement');

  const high = getAssessmentScoreBand(80);
  assert.equal(high.tone, 'emerald');
  assert.equal(high.label, 'Role-Ready');
});

test('computeDomainBreakdown aggregates per-domain Strong/Gap status accurately', () => {
  const served = [
    { itemId: 'q1', conceptTag: 'system_design_caching', conceptLabel: 'Cache Invalidation' },
    { itemId: 'q2', conceptTag: 'postgres_acid', conceptLabel: 'PostgreSQL Isolation' },
  ];
  const rubric = [
    { key: 'q1', label: 'Cache Invalidation', passed: true, earnedPoints: 50, maxPoints: 50 },
    { key: 'q2', label: 'PostgreSQL Isolation', passed: false, earnedPoints: 0, maxPoints: 50 },
  ];
  const breakdown = computeDomainBreakdown(served, rubric);
  assert.equal(breakdown.length, 2);
  assert.equal(breakdown[0].domain, 'System Design');
  assert.equal(breakdown[0].statusLabel, 'Strong');
  assert.equal(breakdown[1].domain, 'PostgreSQL');
  assert.equal(breakdown[1].statusLabel, 'Gap');
});

test('formatElapsedClock, buildRecommendedRoleDiagnostics, and tokenizeCodeLine work deterministically', () => {
  assert.equal(formatElapsedClock(134), '02:14');
  const diagnostics = buildRecommendedRoleDiagnostics('Full-Stack Developer', []);
  assert.equal(diagnostics.length, 4);
  const tokens = tokenizeCodeLine('const rows = await db.query("SELECT * FROM users");');
  assert.ok(tokens.some((t) => t.type === 'keyword' && t.text === 'const'));
  assert.ok(tokens.some((t) => t.type === 'string'));
});
